import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { ApplicationMode, AutomationExecutionInfo, AutomationSettings, AutomationStatus, PipelineTaskInfo } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { AutomationApi } from '../../core/api/api.services';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { AutomationControlsComponent } from './automation-controls.component';
import { AUTOMATION_STATE } from './automation-labels';

const MODES: { label: string; value: ApplicationMode; hint: string }[] = [
  { label: 'Approval required', value: 'APPROVAL_REQUIRED', hint: 'The agent prepares everything; you approve each application.' },
  { label: 'Manual', value: 'MANUAL', hint: 'The agent prepares material and opens the official application page.' },
  { label: 'Automatic', value: 'AUTOMATIC', hint: 'Would submit only where a platform explicitly permits automated submission. None of the current sources do, so applications still wait for your approval.' },
];

const PLATFORMS = [
  { label: 'LinkedIn', value: 'linkedin' },
  { label: 'Naukri', value: 'naukri' },
  { label: 'Indeed', value: 'indeed' },
  { label: 'Foundit', value: 'foundit' },
  { label: 'Wellfound', value: 'wellfound' },
  { label: 'Glassdoor', value: 'glassdoor' },
  { label: 'Company career pages', value: 'career_pages' },
];

@Component({
  selector: 'cp-automation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, ReactiveFormsModule, ButtonModule, InputNumberModule, MessageModule, MultiSelectModule, SelectButtonModule, ToggleSwitchModule, PageHeaderComponent, StatusPillComponent, AutomationControlsComponent, EmptyStateComponent],
  template: `
    <cp-page-header title="Automation center" subtitle="Run, pause and configure your career agent. Every action is recorded in the audit trail." />

    @if (error()) {
      <p-message severity="error" styleClass="mb-5 w-full" [text]="error()!" />
    }

    @if (status(); as s) {
      <!-- Status banner -->
      <section class="cp-card cp-card-pad cp-enter" aria-label="Automation status">
        <div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div class="flex items-center gap-4">
            <div class="grid size-11 place-items-center rounded-xl" [class]="s.state === 'EMERGENCY_STOPPED' ? 'bg-danger-soft text-danger' : s.state === 'RUNNING' ? 'bg-success-soft text-success' : 'bg-surface-2 text-muted'" aria-hidden="true">
              <i class="pi text-[18px]" [class]="s.state === 'EMERGENCY_STOPPED' ? 'pi-power-off' : 'pi-bolt'"></i>
            </div>
            <div>
              <div class="flex items-center gap-2">
                <span class="text-[15px] font-semibold">Career agent</span>
                <cp-status-pill [tone]="stateInfo().tone" [pulse]="!!stateInfo().pulse">{{ stateInfo().label }}</cp-status-pill>
              </div>
              <div class="mt-0.5 text-[12.5px] text-muted">
                @if (s.state === 'EMERGENCY_STOPPED') {
                  Emergency stop since {{ s.emergencyStoppedAt | date: 'd MMM, HH:mm' }}. Nothing will be sent.
                } @else if (s.currentTask) {
                  Current task: {{ s.currentTask }}
                } @else {
                  Last successful run: {{ s.lastSuccessfulRunAt ? (s.lastSuccessfulRunAt | date: 'd MMM, HH:mm') : 'never' }} · Next scheduled: {{ s.nextScheduledRunAt ? (s.nextScheduledRunAt | date: 'd MMM, HH:mm') : 'not scheduled' }}
                }
              </div>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            @if (s.state === 'RUNNING') {
              <p-button label="Run now" icon="pi pi-play" size="small" severity="secondary" [outlined]="true" [loading]="runningNow()" (onClick)="runNow()" />
            }
            <cp-automation-controls [status]="s" (changed)="applyStatus($event)" />
          </div>
        </div>
        @if (s.counters.pendingApprovals > 0) {
          <a routerLink="/applications" class="mt-4 flex items-center justify-between rounded-lg border border-line bg-accent-soft px-4 py-2.5 text-[13px] text-accent hover:opacity-90">
            <span><i class="pi pi-inbox mr-2" aria-hidden="true"></i>{{ s.counters.pendingApprovals }} prepared application{{ s.counters.pendingApprovals === 1 ? '' : 's' }} waiting for your approval</span>
            <i class="pi pi-arrow-right text-[11px]" aria-hidden="true"></i>
          </a>
        }

        <dl class="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4 xl:grid-cols-7">
          @for (c of counterDefs; track c.key) {
            <div class="bg-surface px-4 py-3">
              <dt class="text-[11.5px] text-muted">{{ c.label }}</dt>
              <dd class="mt-0.5 text-[18px] font-semibold tabular-nums" [class.text-danger]="c.danger && s.counters[c.key] > 0">{{ s.counters[c.key] }}</dd>
            </div>
          }
        </dl>
      </section>

      <div class="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
        <!-- Settings -->
        <section class="cp-card" aria-labelledby="settings-title">
          <header class="border-b border-line px-5 py-4">
            <h2 id="settings-title" class="cp-section-title">Rules & limits</h2>
            <p class="text-[12px] text-muted">Applied by every run. Quality over quantity: keep limits conservative.</p>
          </header>
          <form [formGroup]="form" (ngSubmit)="save()" class="flex flex-col gap-6 p-5" novalidate>
            <div>
              <div class="cp-label mb-2">Application mode</div>
              <p-selectbutton [options]="modes" formControlName="applicationMode" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" ariaLabelledBy="settings-title" />
              <p class="mt-2 text-[12px] text-faint">{{ modeHint() }}</p>
            </div>

            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label class="flex flex-col gap-1.5">
                <span class="cp-label">Daily application limit</span>
                <p-inputnumber formControlName="dailyApplicationLimit" [min]="0" [max]="50" [showButtons]="true" buttonLayout="horizontal" inputStyleClass="w-full text-center" styleClass="w-full" decrementButtonIcon="pi pi-minus" incrementButtonIcon="pi pi-plus" />
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="cp-label">Weekly application limit</span>
                <p-inputnumber formControlName="weeklyApplicationLimit" [min]="0" [max]="250" [showButtons]="true" buttonLayout="horizontal" inputStyleClass="w-full text-center" styleClass="w-full" decrementButtonIcon="pi pi-minus" incrementButtonIcon="pi pi-plus" />
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="cp-label">Search every (hours)</span>
                <p-inputnumber formControlName="searchFrequencyHours" [min]="1" [max]="168" [showButtons]="true" buttonLayout="horizontal" inputStyleClass="w-full text-center" styleClass="w-full" decrementButtonIcon="pi pi-minus" incrementButtonIcon="pi pi-plus" />
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="cp-label">Minimum match score (%)</span>
                <p-inputnumber formControlName="minMatchScore" [min]="0" [max]="100" suffix="%" inputStyleClass="w-full" styleClass="w-full" />
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="cp-label">Minimum verification confidence (%)</span>
                <p-inputnumber formControlName="minVerificationConfidence" [min]="0" [max]="100" suffix="%" inputStyleClass="w-full" styleClass="w-full" />
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="cp-label">Minimum salary (LPA)</span>
                <p-inputnumber formControlName="minSalaryLpa" [min]="0" [max]="1000" [minFractionDigits]="0" [maxFractionDigits]="2" placeholder="No minimum" inputStyleClass="w-full" styleClass="w-full" />
              </label>
            </div>

            <div class="flex flex-col gap-1.5">
              <span class="cp-label" id="platforms-label">Preferred platforms</span>
              <p-multiselect [options]="platforms" formControlName="preferredPlatforms" optionLabel="label" optionValue="value" display="chip" placeholder="Select platforms" styleClass="w-full" ariaLabelledBy="platforms-label" [showToggleAll]="false" />
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <label class="flex items-start justify-between gap-4 rounded-lg border border-line p-3.5">
                <span>
                  <span class="block text-[13px] font-medium">Approve outgoing emails</span>
                  <span class="block text-[12px] text-muted">Recruiter emails wait for your approval.</span>
                </span>
                <p-toggleswitch formControlName="emailRequiresApproval" />
              </label>
              <label class="flex items-start justify-between gap-4 rounded-lg border border-line p-3.5">
                <span>
                  <span class="block text-[13px] font-medium">Approve calendar events</span>
                  <span class="block text-[12px] text-muted">Interview events wait for your approval.</span>
                </span>
                <p-toggleswitch formControlName="calendarRequiresApproval" />
              </label>
            </div>

            @if (weeklyError()) {
              <p-message severity="warn" size="small" text="Weekly limit must be at least the daily limit." />
            }

            <div class="flex items-center justify-end gap-2 border-t border-line pt-4">
              <p-button label="Reset" severity="secondary" [text]="true" size="small" [disabled]="!form.dirty || saving()" (onClick)="resetForm()" />
              <p-button type="submit" label="Save rules" size="small" [loading]="saving()" [disabled]="!form.dirty || weeklyError()" />
            </div>
          </form>
        </section>

        <div class="flex flex-col gap-6">
          <!-- Readiness -->
          <section class="cp-card" aria-labelledby="ready-title">
            <header class="border-b border-line px-5 py-4">
              <h2 id="ready-title" class="cp-section-title">Readiness checks</h2>
              <p class="text-[12px] text-muted">Start is enabled only when all pass.</p>
            </header>
            <ul class="divide-y divide-line">
              @for (r of s.readiness; track r.key) {
                <li class="flex gap-3 px-5 py-3">
                  <i class="pi mt-0.5" [class]="r.passed ? 'pi-check-circle text-success' : 'pi-times-circle text-faint'" aria-hidden="true"></i>
                  <div class="min-w-0">
                    <div class="text-[13px] font-medium">{{ r.label }}<span class="sr-only">: {{ r.passed ? 'passed' : 'not passed' }}</span></div>
                    <div class="text-[12px] text-muted">{{ r.detail }}</div>
                  </div>
                </li>
              }
            </ul>
          </section>

          <!-- Run history -->
          <section class="cp-card" aria-labelledby="hist-title">
            <header class="border-b border-line px-5 py-4">
              <h2 id="hist-title" class="cp-section-title">Run history</h2>
            </header>
            @if (executions().length) {
              <ul class="divide-y divide-line">
                @for (e of executions(); track e.id) {
                  <li class="px-5 py-3 text-[12.5px]">
                    <div class="flex justify-between"><span class="font-medium">{{ triggerLabel(e.trigger) }}</span><span [class]="e.status === 'FAILED' ? 'text-danger' : 'text-muted'">{{ e.status.toLowerCase() }}</span></div>
                    @if (e.summary) { <div class="text-ink-2">{{ e.summary }}</div> }
                    <div class="text-faint">{{ e.startedAt | date: 'd MMM, HH:mm' }}</div>
                  </li>
                }
              </ul>
            } @else {
              <cp-empty-state compact icon="pi pi-history" title="No runs yet" message="Each automation run and its result will be listed here." />
            }
          </section>

          <!-- Live task queue -->
          <section class="cp-card" aria-labelledby="tasks-title">
            <header class="border-b border-line px-5 py-4">
              <h2 id="tasks-title" class="cp-section-title">Task queue</h2>
              <p class="text-[12px] text-muted">Durable background tasks with automatic retries.</p>
            </header>
            @if (tasks().length) {
              <ul class="divide-y divide-line">
                @for (t of recentTasks(); track t.id) {
                  <li class="px-5 py-2.5 text-[12.5px]">
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-medium">{{ t.type === 'PIPELINE_RUN' ? 'Pipeline run' : 'Prepare application' }}</span>
                      <cp-status-pill [tone]="taskTone(t.status)" [pulse]="t.status === 'RUNNING'">{{ t.status.toLowerCase() }}</cp-status-pill>
                    </div>
                    @if (t.lastError && t.status !== 'SUCCEEDED') { <div class="text-faint">{{ t.lastError }}</div> }
                    <div class="text-faint">{{ t.scheduledAt | date: 'd MMM, HH:mm' }}@if (t.attempts > 1) { · attempt {{ t.attempts }} }</div>
                  </li>
                }
              </ul>
            } @else {
              <cp-empty-state compact icon="pi pi-list" title="Queue empty" message="Start automation to discover, verify and prepare applications." />
            }
          </section>
        </div>
      </div>
    } @else if (!error()) {
      <div class="cp-shimmer h-40 w-full"></div>
      <div class="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]"><div class="cp-shimmer h-96"></div><div class="cp-shimmer h-96"></div></div>
    }
  `,
})
export class AutomationComponent implements OnInit {
  private readonly api = inject(AutomationApi);
  private readonly toast = inject(MessageService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly modes = MODES;
  protected readonly platforms = PLATFORMS;
  protected readonly status = signal<AutomationStatus | null>(null);
  protected readonly executions = signal<AutomationExecutionInfo[]>([]);
  protected readonly tasks = signal<PipelineTaskInfo[]>([]);
  protected readonly recentTasks = computed(() => this.tasks().slice(0, 12));
  protected readonly runningNow = signal(false);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly formValue = signal<Partial<AutomationSettings>>({});

  protected readonly form = this.fb.group({
    applicationMode: this.fb.control<ApplicationMode>('APPROVAL_REQUIRED'),
    dailyApplicationLimit: [10, [Validators.required, Validators.min(0), Validators.max(50)]],
    weeklyApplicationLimit: [40, [Validators.required, Validators.min(0), Validators.max(250)]],
    searchFrequencyHours: [12, [Validators.required, Validators.min(1), Validators.max(168)]],
    minMatchScore: [70, [Validators.required, Validators.min(0), Validators.max(100)]],
    minVerificationConfidence: [70, [Validators.required, Validators.min(0), Validators.max(100)]],
    minSalaryLpa: this.fb.control<number | null>(null),
    preferredPlatforms: this.fb.control<string[]>([]),
    emailRequiresApproval: true,
    calendarRequiresApproval: true,
  });

  protected readonly counterDefs: { key: keyof AutomationStatus['counters']; label: string; danger?: boolean }[] = [
    { key: 'jobsDiscovered', label: 'Discovered' },
    { key: 'jobsVerified', label: 'Verified' },
    { key: 'jobsShortlisted', label: 'Shortlisted' },
    { key: 'applicationsSubmitted', label: 'Applied' },
    { key: 'pendingApprovals', label: 'Pending approval' },
    { key: 'failedTasks', label: 'Failed tasks', danger: true },
    { key: 'integrationErrors', label: 'Integration errors', danger: true },
  ];

  protected readonly stateInfo = computed(() => AUTOMATION_STATE[this.status()?.state ?? 'IDLE']);
  protected readonly modeHint = computed(() => MODES.find((m) => m.value === this.formValue().applicationMode)?.hint ?? '');
  protected readonly weeklyError = computed(() => {
    const v = this.formValue();
    return (v.weeklyApplicationLimit ?? 0) < (v.dailyApplicationLimit ?? 0);
  });

  constructor() {
    this.form.valueChanges.subscribe((v) => this.formValue.set(v as Partial<AutomationSettings>));
  }

  ngOnInit(): void {
    this.api.status().subscribe({
      next: (s) => this.applyStatus(s),
      error: (e: unknown) => this.error.set(errorMessage(e, 'Could not load automation status.')),
    });
    this.refreshActivity();
    // Live status while the agent is running (cheap GETs every 10 s, paused in background tabs).
    const timer = setInterval(() => {
      if (this.status()?.state !== 'RUNNING' || document.hidden) return;
      this.api.status().subscribe({ next: (s) => this.applyStatus(s), error: () => undefined });
      this.refreshActivity();
    }, 10_000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  refreshActivity(): void {
    this.api.executions().subscribe({ next: (x) => this.executions.set(x), error: () => undefined });
    this.api.tasks().subscribe({ next: (x) => this.tasks.set(x), error: () => undefined });
  }

  runNow(): void {
    this.runningNow.set(true);
    this.api.runNow().subscribe({
      next: () => {
        this.runningNow.set(false);
        this.toast.add({ severity: 'info', summary: 'Pipeline started', detail: 'Discovering, verifying and preparing applications in the background.' });
        this.refreshActivity();
      },
      error: (e: unknown) => {
        this.runningNow.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  triggerLabel(t: string): string {
    const labels: Record<string, string> = { PIPELINE_SCHEDULED: 'Scheduled pipeline', PIPELINE_MANUAL: 'Pipeline (run now)', DISCOVERY: 'Job discovery', SCHEDULED: 'Discovery (pipeline)' };
    return labels[t] ?? t;
  }

  taskTone(status: string): 'success' | 'accent' | 'warning' | 'danger' | 'neutral' {
    const tones: Record<string, 'success' | 'accent' | 'warning' | 'danger'> = { SUCCEEDED: 'success', RUNNING: 'accent', RETRYING: 'warning', FAILED: 'danger' };
    return tones[status] ?? 'neutral';
  }

  applyStatus(s: AutomationStatus): void {
    this.status.set(s);
    if (!this.form.dirty) this.resetForm();
  }

  resetForm(): void {
    const s = this.status();
    if (!s) return;
    this.form.reset(s.settings);
    this.formValue.set(s.settings);
  }

  save(): void {
    if (this.form.invalid || this.weeklyError()) return;
    this.saving.set(true);
    this.api.updateSettings(this.form.getRawValue()).subscribe({
      next: (s) => {
        this.saving.set(false);
        this.form.markAsPristine();
        this.applyStatus(s);
        this.toast.add({ severity: 'success', summary: 'Automation rules saved' });
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join(' ') });
      },
    });
  }
}
