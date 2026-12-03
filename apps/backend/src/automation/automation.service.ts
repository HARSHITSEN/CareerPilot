import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { AutomationExecutionInfo, AutomationSettings, AutomationState, AutomationStatus, ReadinessCheck } from '@careerpilot/shared-types';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { AutomationCommand, nextState, REQUIRES_READINESS } from './automation-state-machine';
import { UpdateAutomationSettingsDto } from './dto/automation-settings.dto';

/**
 * Capabilities that later phases switch on. Readiness checks read these so the UI
 * can never start a pipeline that does not exist yet.
 */
export const PIPELINE_CAPABILITIES = {
  jobSourceAdapters: true, // Phase 4: public ATS feeds + Remotive; LinkedIn/Naukri are user-assisted
  applicationPipeline: true, // Phase 6: prepares applications for approval - never submits
} as const;

type ConfigRow = Awaited<ReturnType<PrismaService['automationConfig']['findUniqueOrThrow']>>;

@Injectable()
export class AutomationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
  ) {}

  private async config(userId: string): Promise<ConfigRow> {
    // upsert keeps users created before AutomationConfig existed working
    return this.prisma.automationConfig.upsert({ where: { userId }, create: { userId }, update: {} });
  }

  async status(userId: string): Promise<AutomationStatus> {
    const cfg = await this.config(userId);
    const [readiness, counters] = await Promise.all([this.readiness(userId, cfg), this.counters(userId)]);
    return {
      state: cfg.state,
      currentTask: cfg.currentTask,
      lastSuccessfulRunAt: cfg.lastSuccessfulRunAt?.toISOString() ?? null,
      nextScheduledRunAt: cfg.nextScheduledRunAt?.toISOString() ?? null,
      emergencyStoppedAt: cfg.emergencyStoppedAt?.toISOString() ?? null,
      canStart: readiness.every((r) => r.passed) && nextState(cfg.state, 'start') !== null,
      readiness,
      counters,
      settings: toSettings(cfg),
    };
  }

  async readiness(userId: string, cfg?: ConfigRow): Promise<ReadinessCheck[]> {
    cfg ??= await this.config(userId);
    const [profile, masterResume, feeds] = await Promise.all([
      this.prisma.userProfile.findUnique({ where: { userId }, select: { targetDesignation: true } }),
      this.prisma.resume.count({ where: { userId, isMaster: true, deletedAt: null, parseStatus: 'PARSED' } }),
      this.prisma.jobFeed.count({ where: { userId, enabled: true } }),
    ]);
    return [
      { key: 'emergency', label: 'Emergency stop cleared', passed: cfg.state !== 'EMERGENCY_STOPPED', detail: cfg.state === 'EMERGENCY_STOPPED' ? 'Clear the emergency stop to re-enable automation.' : 'No emergency stop active.' },
      { key: 'profile', label: 'Target role set', passed: !!profile?.targetDesignation, detail: profile?.targetDesignation ? `Targeting "${profile.targetDesignation}".` : 'Set a target designation in your Candidate Profile.' },
      { key: 'resume', label: 'Master resume parsed', passed: masterResume > 0, detail: masterResume > 0 ? 'Master resume available.' : 'Upload your resume on the Resumes page and make sure it parsed.' },
      {
        key: 'sources',
        label: 'Automatic job sources',
        passed: feeds > 0,
        detail: feeds > 0 ? `${feeds} automatic source(s) enabled.` : 'Add a company careers board or a remote-jobs search on the Job Discovery page. (LinkedIn/Naukri are searched manually in your browser.)',
      },
      { key: 'queue', label: 'Background task queue', passed: true, detail: 'Durable PostgreSQL task queue with retries (Redis is optional and not required).' },
      {
        key: 'pipeline',
        label: 'Application pipeline',
        passed: PIPELINE_CAPABILITIES.applicationPipeline,
        detail: 'Discovery → verification → matching → tailored resume and cover letter → your approval. CareerPilot never submits an application for you.',
      },
    ];
  }

  async command(userId: string, command: AutomationCommand): Promise<AutomationStatus> {
    const cfg = await this.config(userId);
    const target = nextState(cfg.state, command);
    if (!target) {
      await this.audit.record({ userId, action: `automation.${command}`, source: 'USER', result: 'BLOCKED', errorDetails: `Not allowed from state ${cfg.state}` });
      throw new ConflictException(`Cannot ${command.replace('_', ' ')} while automation is ${cfg.state.toLowerCase().replace('_', ' ')}`);
    }
    if (REQUIRES_READINESS.has(command)) {
      const failing = (await this.readiness(userId, cfg)).filter((r) => !r.passed);
      if (failing.length) {
        await this.audit.record({ userId, action: `automation.${command}`, source: 'USER', result: 'BLOCKED', errorDetails: failing.map((f) => f.key).join(','), metadata: { failing: failing.map((f) => f.label) } });
        throw new ConflictException({ statusCode: 409, error: 'Conflict', message: failing.map((f) => `${f.label}: ${f.detail}`) });
      }
    }

    // Optimistic concurrency: only transition if nobody else changed the state meanwhile.
    const updated = await this.prisma.automationConfig.updateMany({
      where: { userId, state: cfg.state },
      data: {
        state: target,
        currentTask: target === 'RUNNING' ? cfg.currentTask : null,
        ...(command === 'emergency_stop' ? { emergencyStoppedAt: new Date() } : {}),
        // start / resume: run the pipeline right away (the scheduler picks this up within seconds)
        ...(command === 'start' || command === 'resume' ? { nextScheduledRunAt: new Date() } : {}),
        ...(command === 'stop' || command === 'emergency_stop' ? { nextScheduledRunAt: null } : {}),
        ...(command === 'clear_emergency' ? { emergencyStoppedAt: null } : {}),
      },
    });
    if (updated.count === 0) throw new ConflictException('Automation state changed concurrently; refresh and retry');

    if (command === 'stop' || command === 'emergency_stop') {
      // Queued pipeline work is cancelled; tasks already running stop at their next state check.
      await this.prisma.automationTask.updateMany({ where: { userId, status: { in: ['PENDING', 'RETRYING'] } }, data: { status: 'CANCELLED', lastError: `Cancelled by ${command.replace('_', ' ')}`, finishedAt: new Date() } });
    }
    await this.audit.record({ userId, action: `automation.${command}`, source: 'USER', result: 'SUCCESS', metadata: { from: cfg.state, to: target } });
    if (command === 'emergency_stop') {
      await this.notifications.create({ userId, type: 'automation', severity: 'WARNING', title: 'Emergency stop activated', body: 'All automation is halted. No applications, emails or calendar events will be sent until you clear it.', link: '/automation' });
    }
    return this.status(userId);
  }

  async updateSettings(userId: string, dto: UpdateAutomationSettingsDto): Promise<AutomationStatus> {
    const cfg = await this.config(userId);
    const daily = dto.dailyApplicationLimit ?? cfg.dailyApplicationLimit;
    const weekly = dto.weeklyApplicationLimit ?? cfg.weeklyApplicationLimit;
    if (weekly < daily) throw new BadRequestException('Weekly application limit must be at least the daily limit');
    // A shorter search interval takes effect now: pull the next scheduled run in (never push it later).
    let nextScheduledRunAt: Date | undefined;
    if (dto.searchFrequencyHours && cfg.nextScheduledRunAt) {
      const sooner = new Date(Date.now() + dto.searchFrequencyHours * 3_600_000);
      if (sooner < cfg.nextScheduledRunAt) nextScheduledRunAt = sooner;
    }
    await this.prisma.automationConfig.update({ where: { userId }, data: { ...dto, ...(nextScheduledRunAt ? { nextScheduledRunAt } : {}) } });
    await this.audit.record({ userId, action: 'automation.settings_updated', source: 'USER', result: 'SUCCESS', metadata: { ...dto } });
    return this.status(userId);
  }

  async executions(userId: string, limit = 20): Promise<AutomationExecutionInfo[]> {
    const rows = await this.prisma.automationExecution.findMany({ where: { userId }, orderBy: { startedAt: 'desc' }, take: limit });
    return rows.map((r) => ({ id: r.id, trigger: r.trigger, status: r.status, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null, summary: r.summary }));
  }

  private async counters(userId: string): Promise<AutomationStatus['counters']> {
    const [jobsDiscovered, jobsVerified, jobsShortlisted, applicationsSubmitted, pendingApprovals, failedTasks, integrationErrors] = await this.prisma.$transaction([
      this.prisma.job.count({ where: { userId, isDemo: false, deletedAt: null } }),
      this.prisma.job.count({ where: { userId, isDemo: false, verifications: { some: { status: 'VERIFIED' } } } }),
      this.prisma.job.count({ where: { userId, isDemo: false, shortlisted: true } }),
      this.prisma.application.count({ where: { userId, isDemo: false, appliedAt: { not: null } } }),
      this.prisma.application.count({ where: { userId, isDemo: false, stage: 'AWAITING_APPROVAL' } }),
      this.prisma.automationTask.count({ where: { userId, status: 'FAILED' } }),
      this.prisma.platformConnection.count({ where: { userId, status: 'ERROR' } }),
    ]);
    return { jobsDiscovered, jobsVerified, jobsShortlisted, applicationsSubmitted, pendingApprovals, failedTasks, integrationErrors };
  }
}

function toSettings(c: ConfigRow): AutomationSettings {
  return {
    applicationMode: c.applicationMode,
    searchFrequencyHours: c.searchFrequencyHours,
    dailyApplicationLimit: c.dailyApplicationLimit,
    weeklyApplicationLimit: c.weeklyApplicationLimit,
    minMatchScore: c.minMatchScore,
    minVerificationConfidence: c.minVerificationConfidence,
    minSalaryLpa: c.minSalaryLpa === null ? null : Number(c.minSalaryLpa),
    preferredPlatforms: c.preferredPlatforms,
    locationRestrictions: c.locationRestrictions,
    emailRequiresApproval: c.emailRequiresApproval,
    calendarRequiresApproval: c.calendarRequiresApproval,
  };
}

export type { AutomationState };
