import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { JobVerificationInfo, VerificationStatus } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { SelectButtonModule } from 'primeng/selectbutton';
import { IntelligenceApi, RISK_META, STATUS_META } from '../../core/api/intelligence.api';
import { errorMessage } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { VerificationPanelComponent } from './verification-panel.component';

@Component({
  selector: 'cp-verification',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ButtonModule, SelectButtonModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent, VerificationPanelComponent],
  template: `
    <cp-page-header title="Job verification" subtitle="Ghost-job and scam checks with the evidence behind every verdict. Only verified or likely-active jobs with low scam risk can be automated.">
      <p-button label="Check pending jobs" icon="pi pi-shield" size="small" [loading]="running()" (onClick)="runPending()" />
    </cp-page-header>

    <section class="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" aria-label="Summary">
      @for (s of statusKeys; track s) {
        <button type="button" class="cp-card p-3 text-left transition-colors hover:border-line-strong" [class.!border-accent]="filter === s" (click)="setFilter(filter === s ? null : s)" [attr.aria-pressed]="filter === s">
          <div class="text-[11.5px] text-muted">{{ meta(s).label }}</div>
          <div class="mt-0.5 text-[20px] font-semibold tabular-nums">{{ counts()[s] ?? 0 }}</div>
        </button>
      }
    </section>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section class="cp-card" aria-label="Jobs">
        <ul class="divide-y divide-line">
          @for (v of visible(); track v.jobId) {
            <li>
              <button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-hover" [class.bg-accent-soft]="selected()?.jobId === v.jobId" (click)="selected.set(v)">
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[13.5px] font-medium">{{ v.jobTitle }}</span>
                  <span class="block truncate text-[12px] text-muted">{{ v.companyName }} · {{ v.sourceName }}</span>
                </span>
                <span class="flex shrink-0 flex-col items-end gap-1">
                  <cp-status-pill [tone]="meta(v.status).tone">{{ meta(v.status).label }}</cp-status-pill>
                  @if (v.scamRisk !== 'LOW') { <cp-status-pill [tone]="risk(v.scamRisk).tone">{{ risk(v.scamRisk).label }}</cp-status-pill> }
                </span>
              </button>
            </li>
          } @empty {
            <li><cp-empty-state icon="pi pi-shield" [title]="filter ? 'No jobs with this status' : 'No jobs checked yet'" message="Jobs are checked automatically when they are discovered or imported." /></li>
          }
        </ul>
      </section>

      <section class="cp-card cp-card-pad self-start xl:sticky xl:top-4" aria-label="Verification details">
        @if (selected(); as v) {
          <div class="mb-3 flex items-start justify-between gap-3">
            <div class="min-w-0"><h2 class="truncate text-[15px] font-semibold">{{ v.jobTitle }}</h2><div class="text-[12.5px] text-muted">{{ v.companyName }}</div></div>
            <a [routerLink]="['/jobs', v.jobId]" class="shrink-0 text-[12px] text-accent hover:underline">Job details</a>
          </div>
          <cp-verification-panel [verification]="v" (changed)="onChanged($event)" />
        } @else {
          <cp-empty-state icon="pi pi-search" title="Select a job" message="See every check and why it passed or failed." />
        }
      </section>
    </div>
  `,
})
export class VerificationComponent implements OnInit {
  private readonly api = inject(IntelligenceApi);
  private readonly toast = inject(MessageService);
  protected readonly items = signal<JobVerificationInfo[]>([]);
  protected readonly selected = signal<JobVerificationInfo | null>(null);
  protected readonly running = signal(false);
  protected readonly filterSig = signal<VerificationStatus | null>(null);
  protected filter: VerificationStatus | null = null;
  protected readonly statusKeys = Object.keys(STATUS_META) as VerificationStatus[];
  protected readonly counts = computed(() => this.items().reduce<Partial<Record<VerificationStatus, number>>>((m, v) => ((m[v.status] = (m[v.status] ?? 0) + 1), m), {}));
  protected readonly visible = computed(() => (this.filterSig() ? this.items().filter((v) => v.status === this.filterSig()) : this.items()));

  protected meta(s: VerificationStatus) {
    return STATUS_META[s];
  }
  protected risk(r: string) {
    return RISK_META[r] ?? RISK_META['LOW']!;
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.verifications().subscribe({
      next: (x) => {
        this.items.set(x);
        const sel = this.selected();
        this.selected.set(x.find((v) => v.jobId === sel?.jobId) ?? x[0] ?? null);
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  setFilter(s: VerificationStatus | null): void {
    this.filter = s;
    this.filterSig.set(s);
  }

  runPending(): void {
    this.running.set(true);
    this.api.verifyPending().subscribe({
      next: (r) => {
        this.running.set(false);
        this.toast.add({ severity: 'success', summary: r.checked ? `Checked ${r.checked} job(s)` : 'All jobs were checked in the last 24 hours' });
        this.load();
      },
      error: (e: unknown) => {
        this.running.set(false);
        this.toast.add({ severity: 'warn', summary: errorMessage(e) });
      },
    });
  }

  onChanged(v: JobVerificationInfo): void {
    this.selected.set(v);
    this.load();
  }
}
