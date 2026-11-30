import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AutomationStatus, DashboardSummary, HealthReport } from '@careerpilot/shared-types';
import { forkJoin } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { AutomationApi, DashboardApi, HealthApi } from '../../core/api/api.services';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage } from '../../core/http/api-error';
import { baseChart, ChartComponent, ChartOption, ChartPalette } from '../../shared/components/chart.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatCardComponent, StatTone } from '../../shared/components/stat-card.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { AutomationControlsComponent } from '../automation/automation-controls.component';
import { AUTOMATION_STATE } from '../automation/automation-labels';

interface MetricDef {
  key: keyof DashboardSummary['metrics'];
  label: string;
  icon: string;
  tone: StatTone;
  hint: string;
}

const METRICS: MetricDef[] = [
  { key: 'jobsDiscovered', label: 'Jobs discovered', icon: 'pi pi-search', tone: 'accent', hint: 'All sources' },
  { key: 'verifiedJobs', label: 'Verified jobs', icon: 'pi pi-verified', tone: 'success', hint: 'Evidence-backed' },
  { key: 'matchingJobs', label: 'Matching profile', icon: 'pi pi-sparkles', tone: 'accent', hint: 'Above your min. score' },
  { key: 'applicationsSubmitted', label: 'Applications sent', icon: 'pi pi-send', tone: 'neutral', hint: 'Submitted' },
  { key: 'awaitingApproval', label: 'Awaiting approval', icon: 'pi pi-clock', tone: 'warning', hint: 'Needs your review' },
  { key: 'recruiterResponses', label: 'Recruiter responses', icon: 'pi pi-reply', tone: 'success', hint: 'Any reply' },
  { key: 'interviewsScheduled', label: 'Interviews', icon: 'pi pi-calendar', tone: 'accent', hint: 'Upcoming' },
  { key: 'offersReceived', label: 'Offers', icon: 'pi pi-star', tone: 'success', hint: 'Received' },
  { key: 'rejected', label: 'Rejected', icon: 'pi pi-times-circle', tone: 'neutral', hint: 'Closed out' },
  { key: 'suspiciousBlocked', label: 'Suspicious blocked', icon: 'pi pi-shield', tone: 'danger', hint: 'Ghost / scam' },
];

const STAGE_LABELS: Record<string, string> = {
  DISCOVERED: 'Discovered',
  SHORTLISTED: 'Shortlisted',
  READY_TO_APPLY: 'Ready',
  AWAITING_APPROVAL: 'Approval',
  APPLIED: 'Applied',
  RESPONSE_RECEIVED: 'Response',
  INTERVIEW_SCHEDULED: 'Interview',
  OFFER_RECEIVED: 'Offer',
};

@Component({
  selector: 'cp-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, ButtonModule, MessageModule, PageHeaderComponent, StatCardComponent, StatusPillComponent, ChartComponent, EmptyStateComponent, AutomationControlsComponent],
  template: `
    <cp-page-header [title]="greeting()" [subtitle]="today | date: 'EEEE, d MMMM'">
      <p-button label="Refresh" icon="pi pi-refresh" size="small" severity="secondary" [text]="true" (onClick)="load()" [loading]="loading()" />
      <p-button label="Automation center" icon="pi pi-bolt" size="small" routerLink="/automation" />
    </cp-page-header>

    @if (error()) {
      <p-message severity="error" styleClass="mb-5 w-full">
        <div class="flex w-full items-center justify-between gap-4">
          <span>{{ error() }}</span>
          <p-button label="Retry" size="small" severity="danger" [text]="true" (onClick)="load()" />
        </div>
      </p-message>
    }

    <!-- Setup checklist: shown until the agent is ready to run -->
    @if (status(); as s) {
      @if (!s.canStart) {
        <section class="cp-card mb-6 overflow-hidden cp-enter" aria-labelledby="setup-title">
          <div class="flex flex-col gap-1 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="setup-title" class="cp-section-title">Get your career agent ready</h2>
              <p class="text-[12.5px] text-muted">{{ readyCount() }} of {{ s.readiness.length }} prerequisites complete. Some arrive in later development phases.</p>
            </div>
            <div class="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2 sm:mt-0 sm:w-48" role="progressbar" [attr.aria-valuenow]="readyCount()" aria-valuemin="0" [attr.aria-valuemax]="s.readiness.length">
              <div class="h-full rounded-full bg-accent transition-[width]" [style.width.%]="(readyCount() / s.readiness.length) * 100"></div>
            </div>
          </div>
          <ul class="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            @for (r of s.readiness; track r.key) {
              <li class="flex gap-3 px-5 py-3.5 sm:border-b sm:border-line">
                <i class="pi mt-0.5 text-[14px]" [class]="r.passed ? 'pi-check-circle text-success' : 'pi-circle text-faint'" aria-hidden="true"></i>
                <div class="min-w-0">
                  <div class="text-[13px] font-medium" [class.text-muted]="r.passed">{{ r.label }} <span class="sr-only">{{ r.passed ? '(done)' : '(pending)' }}</span></div>
                  <div class="text-[12px] text-faint">{{ r.detail }}</div>
                </div>
              </li>
            }
          </ul>
        </section>
      }
    }

    <!-- Metrics -->
    <section aria-label="Key metrics" class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      @for (m of metrics; track m.key) {
        <cp-stat-card [label]="m.label" [value]="summary()?.metrics?.[m.key] ?? 0" [icon]="m.icon" [tone]="m.tone" [hint]="m.hint" [loading]="!summary() && loading()" />
      }
    </section>

    <div class="mt-6 grid gap-6 xl:grid-cols-3">
      <!-- Applications per week -->
      <section class="cp-card xl:col-span-2" aria-labelledby="apw-title">
        <header class="flex items-center justify-between px-5 pt-4">
          <div>
            <h2 id="apw-title" class="cp-section-title">Applications per week</h2>
            <p class="text-[12px] text-muted">Last 8 weeks</p>
          </div>
        </header>
        <div class="relative h-64 px-3 pb-3">
          @if (summary(); as d) {
            <cp-chart class="h-full" [options]="weeklyChart()" ariaLabel="Applications per week bar chart" />
            @if (!hasApplications()) {
              <div class="absolute inset-0 grid place-items-center bg-surface/70 backdrop-blur-[1px]">
                <cp-empty-state compact icon="pi pi-send" title="No applications yet" message="Weekly volume appears once you apply to jobs - mark prepared applications as applied, or track ones you made elsewhere." />
              </div>
            }
          } @else {
            <div class="cp-shimmer h-full w-full"></div>
          }
        </div>
      </section>

      <!-- Automation -->
      <section class="cp-card cp-card-pad flex flex-col" aria-labelledby="auto-title">
        <div class="flex items-center justify-between">
          <h2 id="auto-title" class="cp-section-title">Automation</h2>
          @if (status(); as s) {
            <cp-status-pill [tone]="stateInfo().tone" [pulse]="!!stateInfo().pulse">{{ stateInfo().label }}</cp-status-pill>
          }
        </div>
        @if (status(); as s) {
          <dl class="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[12.5px]">
            <div><dt class="text-muted">Mode</dt><dd class="font-medium">{{ modeLabel() }}</dd></div>
            <div><dt class="text-muted">Daily limit</dt><dd class="font-medium tabular-nums">{{ s.settings.dailyApplicationLimit }}</dd></div>
            <div><dt class="text-muted">Min. match</dt><dd class="font-medium tabular-nums">{{ s.settings.minMatchScore }}%</dd></div>
            <div><dt class="text-muted">Last run</dt><dd class="font-medium">{{ s.lastSuccessfulRunAt ? (s.lastSuccessfulRunAt | date: 'd MMM, HH:mm') : 'Never' }}</dd></div>
          </dl>
          <div class="mt-auto pt-5">
            <cp-automation-controls [status]="s" (changed)="status.set($event)" />
          </div>
        } @else {
          <div class="cp-shimmer mt-4 h-24 w-full"></div>
        }
      </section>

      <!-- Match distribution -->
      <section class="cp-card" aria-labelledby="md-title">
        <header class="px-5 pt-4">
          <h2 id="md-title" class="cp-section-title">Job match distribution</h2>
          <p class="text-[12px] text-muted">Compatibility score buckets</p>
        </header>
        <div class="relative h-56 px-3 pb-3">
          @if (summary()) {
            <cp-chart class="h-full" [options]="matchChart()" ariaLabel="Job match distribution" />
            @if (!hasMatches()) {
              <div class="absolute inset-0 grid place-items-center bg-surface/70 backdrop-blur-[1px]">
                <cp-empty-state compact icon="pi pi-sparkles" title="No scored jobs" message="AI matching arrives in Phase 3." />
              </div>
            }
          } @else {
            <div class="cp-shimmer h-full w-full"></div>
          }
        </div>
      </section>

      <!-- Pipeline -->
      <section class="cp-card" aria-labelledby="pl-title">
        <header class="px-5 pt-4">
          <h2 id="pl-title" class="cp-section-title">Application pipeline</h2>
          <p class="text-[12px] text-muted">Current stage counts</p>
        </header>
        <div class="relative h-56 px-3 pb-3">
          @if (summary()) {
            <cp-chart class="h-full" [options]="pipelineChart()" ariaLabel="Application pipeline by stage" />
            @if (!hasPipeline()) {
              <div class="absolute inset-0 grid place-items-center bg-surface/70 backdrop-blur-[1px]">
                <cp-empty-state compact icon="pi pi-filter" title="Pipeline is empty" message="Tracked applications will flow through these stages." />
              </div>
            }
          } @else {
            <div class="cp-shimmer h-full w-full"></div>
          }
        </div>
      </section>

      <!-- System health -->
      <section class="cp-card cp-card-pad" aria-labelledby="sh-title">
        <div class="flex items-center justify-between">
          <h2 id="sh-title" class="cp-section-title">Local services</h2>
          <a routerLink="/integrations" class="text-[12px] text-accent hover:underline">Integrations</a>
        </div>
        <ul class="mt-3 divide-y divide-line">
          @for (svc of health()?.services ?? []; track svc.name) {
            <li class="flex items-start justify-between gap-3 py-2.5">
              <div class="min-w-0">
                <div class="text-[13px] font-medium">{{ svc.name }}</div>
                <div class="truncate text-[12px] text-faint" [title]="svc.detail">{{ svc.detail }}</div>
              </div>
              <cp-status-pill [tone]="svc.state === 'up' ? 'success' : svc.state === 'down' ? 'warning' : 'neutral'">{{ svc.state === 'up' ? 'Up' : svc.state === 'down' ? 'Down' : 'Not set' }}</cp-status-pill>
            </li>
          } @empty {
            @for (i of [1, 2, 3]; track i) {
              <li class="py-2.5"><div class="cp-shimmer h-8 w-full"></div></li>
            }
          }
        </ul>
      </section>
    </div>

    <!-- Platform performance -->
    <section class="cp-card mt-6" aria-labelledby="pp-title">
      <header class="flex items-center justify-between border-b border-line px-5 py-4">
        <div>
          <h2 id="pp-title" class="cp-section-title">Platform performance</h2>
          <p class="text-[12px] text-muted">Applications and responses by source</p>
        </div>
      </header>
      @if (summary()?.platformPerformance?.length) {
        <div class="overflow-x-auto">
          <table class="w-full text-[13px]">
            <thead>
              <tr class="text-left text-[12px] text-muted">
                <th class="px-5 py-2.5 font-medium">Platform</th>
                <th class="px-5 py-2.5 text-right font-medium">Applications</th>
                <th class="px-5 py-2.5 text-right font-medium">Responses</th>
                <th class="px-5 py-2.5 text-right font-medium">Response rate</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              @for (p of summary()!.platformPerformance; track p.platform) {
                <tr>
                  <td class="px-5 py-2.5 font-medium capitalize">{{ p.platform }}</td>
                  <td class="px-5 py-2.5 text-right tabular-nums">{{ p.applications }}</td>
                  <td class="px-5 py-2.5 text-right tabular-nums">{{ p.responses }}</td>
                  <td class="px-5 py-2.5 text-right tabular-nums">{{ p.applications ? ((p.responses / p.applications) * 100).toFixed(0) + '%' : '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <cp-empty-state icon="pi pi-chart-bar" title="No platform data yet" message="Once applications are submitted, you'll see which platforms produce responses." />
      }
    </section>

    @if (summary(); as d) {
      <p class="mt-4 text-[11.5px] text-faint">All figures are computed from your local database. Updated {{ d.generatedAt | date: 'HH:mm:ss' }}.</p>
    }
  `,
})
export class DashboardComponent implements OnInit {
  private readonly dashboardApi = inject(DashboardApi);
  private readonly automationApi = inject(AutomationApi);
  private readonly healthApi = inject(HealthApi);
  private readonly auth = inject(AuthService);

  protected readonly metrics = METRICS;
  protected readonly today = new Date();
  protected readonly summary = signal<DashboardSummary | null>(null);
  protected readonly status = signal<AutomationStatus | null>(null);
  protected readonly health = signal<HealthReport | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly greeting = computed(() => {
    const h = new Date().getHours();
    const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const first = this.auth.user()?.fullName.split(' ')[0];
    return first ? `${part}, ${first}` : part;
  });
  protected readonly readyCount = computed(() => this.status()?.readiness.filter((r) => r.passed).length ?? 0);
  protected readonly stateInfo = computed(() => AUTOMATION_STATE[this.status()?.state ?? 'IDLE']);
  protected readonly modeLabel = computed(() => ({ AUTOMATIC: 'Automatic', APPROVAL_REQUIRED: 'Approval required', MANUAL: 'Manual' })[this.status()?.settings.applicationMode ?? 'APPROVAL_REQUIRED']);
  protected readonly hasApplications = computed(() => (this.summary()?.applicationsPerWeek ?? []).some((p) => p.value > 0));
  protected readonly hasMatches = computed(() => (this.summary()?.matchDistribution ?? []).some((b) => b.count > 0));
  protected readonly hasPipeline = computed(() => (this.summary()?.pipeline ?? []).some((b) => b.count > 0));

  protected readonly weeklyChart = computed(() => {
    const pts = this.summary()?.applicationsPerWeek ?? [];
    return (p: ChartPalette): ChartOption => ({
      ...baseChart(p),
      xAxis: { type: 'category', data: pts.map((x) => formatWeek(x.weekStart)), axisLine: { lineStyle: { color: p.line } }, axisTick: { show: false }, axisLabel: { color: p.muted, fontSize: 11 } },
      yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: p.line, type: 'dashed' } }, axisLabel: { color: p.faint, fontSize: 11 } },
      series: [{ type: 'bar', name: 'Applications', data: pts.map((x) => x.value), barMaxWidth: 28, itemStyle: { color: p.accent, borderRadius: [4, 4, 0, 0] } }],
    });
  });

  protected readonly matchChart = computed(() => {
    const b = this.summary()?.matchDistribution ?? [];
    return (p: ChartPalette): ChartOption => ({
      ...baseChart(p),
      xAxis: { type: 'category', data: b.map((x) => x.bucket), axisLine: { lineStyle: { color: p.line } }, axisTick: { show: false }, axisLabel: { color: p.muted, fontSize: 11 } },
      yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: p.line, type: 'dashed' } }, axisLabel: { color: p.faint, fontSize: 11 } },
      series: [{ type: 'bar', name: 'Jobs', data: b.map((x) => x.count), barMaxWidth: 32, itemStyle: { color: p.accent, borderRadius: [4, 4, 0, 0] } }],
    });
  });

  protected readonly pipelineChart = computed(() => {
    const st = [...(this.summary()?.pipeline ?? [])].reverse();
    return (p: ChartPalette): ChartOption => ({
      ...baseChart(p),
      grid: { left: 8, right: 16, top: 8, bottom: 4, containLabel: true },
      xAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: p.line, type: 'dashed' } }, axisLabel: { color: p.faint, fontSize: 11 } },
      yAxis: { type: 'category', data: st.map((x) => STAGE_LABELS[x.stage] ?? x.stage), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: p.muted, fontSize: 11 } },
      series: [{ type: 'bar', name: 'Applications', data: st.map((x) => x.count), barMaxWidth: 14, itemStyle: { color: p.success, borderRadius: [0, 4, 4, 0] } }],
    });
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ summary: this.dashboardApi.summary(), status: this.automationApi.status() }).subscribe({
      next: ({ summary, status }) => {
        this.summary.set(summary);
        this.status.set(status);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.error.set(errorMessage(e, 'Could not load dashboard data.'));
        this.loading.set(false);
      },
    });
    // Health returns 503 when degraded but still carries a report body.
    this.healthApi.report().subscribe({
      next: (h) => this.health.set(h),
      error: (e: { error?: HealthReport }) => this.health.set(e?.error?.services ? e.error : null),
    });
  }
}

function formatWeek(iso: string): string {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
