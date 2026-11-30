import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ApplicationListItem, ApplicationStage } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ApplicationsApi, BOARD_COLUMNS, MANUAL_STAGES, PLATFORM_LABEL, STAGE_META } from '../../core/api/applications.api';
import { STATUS_META } from '../../core/api/intelligence.api';
import { errorMessage } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

type View = 'approvals' | 'board' | 'table';

@Component({
  selector: 'cp-applications',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, InputTextModule, SelectModule, SelectButtonModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent],
  template: `
    <cp-page-header title="Applications" subtitle="Every application in one place. Prepared applications wait for your approval - CareerPilot never submits anything for you.">
      <a [href]="api.csvUrl" download class="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-line px-3 text-[12.5px] font-medium hover:bg-surface-hover"><i class="pi pi-download text-[11px]" aria-hidden="true"></i>Export CSV</a>
    </cp-page-header>

    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <p-selectbutton [options]="views()" [(ngModel)]="view" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" ariaLabel="View" />
      <input pInputText [(ngModel)]="search" (ngModelChange)="searchChanged()" placeholder="Search title or company" aria-label="Search applications" class="w-64" />
    </div>

    @if (loading()) {
      <div class="cp-shimmer h-64 w-full"></div>
    } @else if (view === 'approvals') {
      <section aria-label="Approval queue" class="flex flex-col gap-3">
        @for (a of pending(); track a.id) {
          <article class="cp-card cp-card-pad flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div class="min-w-0">
              <a [routerLink]="['/applications', a.id]" class="text-[14px] font-semibold hover:text-accent">{{ a.jobTitle }}</a>
              <div class="text-[12.5px] text-muted">{{ a.companyName }}{{ a.location ? ' · ' + a.location : '' }} · {{ platform(a.platform) }}</div>
              <div class="mt-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                @if (a.score !== null) { <cp-status-pill tone="accent">Match {{ a.score }}</cp-status-pill> }
                @if (a.verificationStatus) { <cp-status-pill [tone]="verification(a).tone">{{ verification(a).label }}</cp-status-pill> }
                <span class="text-faint">Prepared {{ a.createdAt | date: 'd MMM, HH:mm' }}{{ a.resumeVersionLabel ? ' · ' + a.resumeVersionLabel : '' }}</span>
              </div>
            </div>
            <div class="flex flex-wrap gap-2">
              <p-button label="Review" icon="pi pi-eye" size="small" severity="secondary" [outlined]="true" [routerLink]="['/applications', a.id]" />
              <p-button label="Not interested" size="small" severity="secondary" [text]="true" [loading]="busy() === a.id + 'r'" (onClick)="reject(a)" />
              <p-button label="Approve" icon="pi pi-check" size="small" [loading]="busy() === a.id + 'a'" (onClick)="approve(a)" />
            </div>
          </article>
        } @empty {
          <div class="cp-card"><cp-empty-state icon="pi pi-inbox" title="Nothing waiting for approval" message="When automation prepares an application (tailored resume + cover letter), it appears here for you to review." /></div>
        }
        @if (ready().length) {
          <h2 class="cp-section-title mt-4">Approved - apply on the official site</h2>
          @for (a of ready(); track a.id) {
            <article class="cp-card cp-card-pad flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div class="min-w-0">
                <a [routerLink]="['/applications', a.id]" class="text-[14px] font-semibold hover:text-accent">{{ a.jobTitle }}</a>
                <div class="text-[12.5px] text-muted">{{ a.companyName }} · {{ platform(a.platform) }}</div>
              </div>
              <div class="flex flex-wrap gap-2">
                @if (a.applicationUrl) {
                  <a [href]="a.applicationUrl" target="_blank" rel="noopener noreferrer" class="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-line px-3 text-[12.5px] font-medium hover:bg-surface-hover">Open official page <i class="pi pi-external-link text-[10px]" aria-hidden="true"></i></a>
                }
                <p-button label="I've applied" icon="pi pi-send" size="small" [loading]="busy() === a.id + 'p'" (onClick)="markApplied(a)" />
              </div>
            </article>
          }
        }
      </section>
    } @else if (view === 'board') {
      <section aria-label="Application board" class="grid gap-4 overflow-x-auto pb-2 md:grid-cols-3 xl:grid-cols-5">
        @for (col of columns(); track col.key) {
          <div class="flex min-w-[220px] flex-col rounded-xl border border-line bg-surface-2/60">
            <h2 class="flex items-center justify-between px-3 py-2.5 text-[12.5px] font-semibold">{{ col.label }} <span class="text-muted tabular-nums">{{ col.items.length }}</span></h2>
            <ul class="flex flex-col gap-2 px-2 pb-2">
              @for (a of col.items; track a.id) {
                <li>
                  <a [routerLink]="['/applications', a.id]" class="block rounded-lg border border-line bg-surface p-3 hover:border-accent">
                    <div class="truncate text-[13px] font-medium">{{ a.jobTitle }}</div>
                    <div class="truncate text-[12px] text-muted">{{ a.companyName }}</div>
                    <div class="mt-1.5 flex items-center justify-between gap-2"><cp-status-pill [tone]="stage(a.stage).tone">{{ stage(a.stage).label }}</cp-status-pill>@if (a.score !== null) { <span class="text-[11.5px] font-semibold text-accent tabular-nums">{{ a.score }}</span> }</div>
                  </a>
                </li>
              } @empty {
                <li class="px-2 py-3 text-center text-[12px] text-faint">Empty</li>
              }
            </ul>
          </div>
        }
      </section>
    } @else {
      <section class="cp-card overflow-x-auto" aria-label="Application table">
        @if (items().length) {
          <table class="w-full text-left text-[12.5px]">
            <thead class="border-b border-line text-[11.5px] text-muted">
              <tr><th class="px-4 py-2.5 font-medium">Job</th><th class="px-4 py-2.5 font-medium">Platform</th><th class="px-4 py-2.5 font-medium">Match</th><th class="px-4 py-2.5 font-medium">Stage</th><th class="px-4 py-2.5 font-medium">Applied</th><th class="px-4 py-2.5 font-medium">Follow-up</th><th class="px-4 py-2.5 font-medium">Updated</th></tr>
            </thead>
            <tbody class="divide-y divide-line">
              @for (a of items(); track a.id) {
                <tr class="hover:bg-surface-hover">
                  <td class="px-4 py-2.5"><a [routerLink]="['/applications', a.id]" class="font-medium hover:text-accent">{{ a.jobTitle }}</a><div class="text-muted">{{ a.companyName }}</div></td>
                  <td class="px-4 py-2.5">{{ platform(a.platform) }}</td>
                  <td class="px-4 py-2.5 tabular-nums">{{ a.score ?? '-' }}</td>
                  <td class="px-4 py-2.5">
                    @if (a.stage === 'AWAITING_APPROVAL') {
                      <cp-status-pill tone="warning">Awaiting approval</cp-status-pill>
                    } @else {
                      <p-select [options]="stageOptions" [ngModel]="a.stage" (ngModelChange)="changeStage(a, $event)" optionLabel="label" optionValue="value" size="small" [ariaLabel]="'Stage for ' + a.jobTitle" appendTo="body" />
                    }
                  </td>
                  <td class="px-4 py-2.5 text-muted">{{ a.appliedAt ? (a.appliedAt | date: 'd MMM y') : '-' }}</td>
                  <td class="px-4 py-2.5 text-muted">{{ a.followUpAt ? (a.followUpAt | date: 'd MMM y') : '-' }}</td>
                  <td class="px-4 py-2.5 text-muted">{{ a.updatedAt | date: 'd MMM, HH:mm' }}</td>
                </tr>
              }
            </tbody>
          </table>
        } @else {
          <cp-empty-state icon="pi pi-send" title="No applications yet" message="Prepare one from a job's details page, or start automation to have them prepared for your approval." />
        }
      </section>
    }
  `,
})
export class ApplicationsComponent implements OnInit {
  protected readonly api = inject(ApplicationsApi);
  private readonly toast = inject(MessageService);

  protected view: View = 'approvals';
  protected search = '';
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  protected readonly items = signal<ApplicationListItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal<string | null>(null);
  protected readonly stageOptions = MANUAL_STAGES.map((s) => ({ label: STAGE_META[s].label, value: s }));

  protected readonly pending = computed(() => this.items().filter((a) => a.stage === 'AWAITING_APPROVAL'));
  protected readonly ready = computed(() => this.items().filter((a) => a.stage === 'READY_TO_APPLY'));
  protected readonly views = computed(() => [
    { label: `Approvals${this.pending().length ? ` (${this.pending().length})` : ''}`, value: 'approvals' },
    { label: 'Board', value: 'board' },
    { label: 'Table', value: 'table' },
  ]);
  protected readonly columns = computed(() => BOARD_COLUMNS.map((c) => ({ ...c, items: this.items().filter((a) => c.stages.includes(a.stage)) })));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.list({ q: this.search.trim() || undefined }).subscribe({
      next: (x) => {
        this.items.set(x);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e, 'Could not load applications.') });
      },
    });
  }

  searchChanged(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(), 300);
  }

  stage(s: ApplicationStage) {
    return STAGE_META[s];
  }
  platform(p: string): string {
    return PLATFORM_LABEL[p] ?? p;
  }
  verification(a: ApplicationListItem) {
    return STATUS_META[a.verificationStatus!];
  }

  approve(a: ApplicationListItem): void {
    this.act(a, 'a', this.api.approve(a.id), 'Approved - open the official page to apply.');
  }
  reject(a: ApplicationListItem): void {
    this.act(a, 'r', this.api.reject(a.id), 'Marked as not interested.');
  }
  markApplied(a: ApplicationListItem): void {
    this.act(a, 'p', this.api.markApplied(a.id), 'Marked as applied. Good luck!');
  }
  changeStage(a: ApplicationListItem, stage: ApplicationStage): void {
    this.act(a, 's', this.api.setStage(a.id, stage), `Moved to ${STAGE_META[stage].label}.`);
  }

  private act(a: ApplicationListItem, kind: string, req: ReturnType<ApplicationsApi['approve']>, done: string): void {
    this.busy.set(a.id + kind);
    req.subscribe({
      next: (d) => {
        this.busy.set(null);
        this.items.update((list) => list.map((x) => (x.id === d.id ? { ...x, ...pickList(d) } : x)));
        this.toast.add({ severity: 'success', summary: done });
      },
      error: (e: unknown) => {
        this.busy.set(null);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
        this.load();
      },
    });
  }
}

function pickList(d: ApplicationListItem): ApplicationListItem {
  const { id, jobId, jobTitle, companyName, location, platform, stage, mode, score, verificationStatus, applicationUrl, appliedAt, followUpAt, createdBy, recruiterName, resumeVersionLabel, createdAt, updatedAt } = d;
  return { id, jobId, jobTitle, companyName, location, platform, stage, mode, score, verificationStatus, applicationUrl, appliedAt, followUpAt, createdBy, recruiterName, resumeVersionLabel, createdAt, updatedAt };
}
