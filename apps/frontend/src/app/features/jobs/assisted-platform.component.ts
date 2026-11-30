import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { AssistedPresetLinks, AssistedSearchLink, ImportSource, JobListItem, JobMatchResult, WorkMode } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { DiscoveryApi } from '../../core/api/discovery.api';
import { errorMessage } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { RelativeTimePipe } from '../../shared/pipes/relative-time.pipe';
import { ImportJobDialogComponent } from './import-job-dialog.component';
import { JobCardComponent } from './job-card.component';

const COPY: Record<'linkedin' | 'naukri', { title: string; subtitle: string; how: string[] }> = {
  linkedin: {
    title: 'LinkedIn jobs',
    subtitle: 'Your hiring-post strategy, run in your own signed-in browser. LinkedIn offers no public job API, so CareerPilot never logs in or scrapes it.',
    how: [
      'Click a search below - it opens LinkedIn in a new tab, already signed in as you.',
      '"Posts" finds recruiters\' hiring announcements; "Jobs" uses LinkedIn\'s Top matches.',
      'Copy any promising post or job description and click "Paste a LinkedIn job" to score it here.',
    ],
  },
  naukri: {
    title: 'Naukri jobs',
    subtitle: 'Assisted Naukri searches built from your strategies and preferences. Naukri has no public candidate API, so searches open in your browser.',
    how: ['Click a search - it opens Naukri with your keywords, city, experience and freshness filters.', 'Copy a job\'s description and click "Paste a Naukri job" to score it here.'],
  },
};

/** LinkedIn / Naukri: assisted search launchers + import, and the jobs imported from that platform. */
@Component({
  selector: 'cp-assisted-platform',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ButtonModule, InputTextModule, MessageModule, MultiSelectModule, SelectModule, PageHeaderComponent, EmptyStateComponent, RelativeTimePipe, ImportJobDialogComponent, JobCardComponent],
  template: `
    <cp-page-header [title]="copy().title" [subtitle]="copy().subtitle">
      <p-button [label]="'Paste a ' + (platform() === 'linkedin' ? 'LinkedIn' : 'Naukri') + ' job'" icon="pi pi-clipboard" size="small" (onClick)="importOpen.set(true)" />
    </cp-page-header>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div class="flex min-w-0 flex-col gap-6">
        <section class="cp-card" aria-labelledby="ss-title">
          <header class="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 id="ss-title" class="cp-section-title">Your search strategies</h2>
              <p class="text-[12px] text-muted">From Candidate Profile → Search strategies. Opening one records it in your search history.</p>
            </div>
            <a routerLink="/profile" [queryParams]="{ tab: 'presets' }" class="text-[12px] text-accent hover:underline">Manage</a>
          </header>
          <ul class="divide-y divide-line">
            @for (p of presets(); track p.presetId) {
              <li class="px-5 py-3.5">
                <div class="flex flex-wrap items-baseline justify-between gap-2">
                  <span class="text-[13.5px] font-medium">{{ p.name }}</span>
                  <span class="text-[11.5px] text-faint">{{ p.lastRunAt ? 'last opened ' + (p.lastRunAt | relativeTime) : 'never opened' }}</span>
                </div>
                <code class="mt-0.5 block truncate text-[12px] text-ink-2">{{ p.query }}</code>
                <div class="mt-2 flex flex-wrap gap-2">
                  @for (l of p.links; track l.url) {
                    <p-button [label]="l.label" icon="pi pi-external-link" iconPos="right" size="small" severity="secondary" [outlined]="true" (onClick)="open(l, p)" />
                  }
                </div>
              </li>
            } @empty {
              <li><cp-empty-state compact icon="pi pi-search" title="No strategies yet" message="Add suggested strategies on your profile's Search strategies tab, or use a quick search." /></li>
            }
          </ul>
        </section>

        <section class="cp-card" aria-labelledby="imp-title">
          <header class="border-b border-line px-5 py-4"><h2 id="imp-title" class="cp-section-title">Imported from {{ platform() === 'linkedin' ? 'LinkedIn' : 'Naukri' }} ({{ jobs().length }})</h2></header>
          <div class="flex flex-col gap-2.5 p-4">
            @for (j of jobs(); track j.id) { <cp-job-card [job]="j" (toggleShortlist)="toggle($event)" /> } @empty {
              <cp-empty-state compact icon="pi pi-inbox" title="Nothing imported yet" message="Found something good? Copy the description and paste it here to get an instant match score." />
            }
          </div>
        </section>
      </div>

      <aside class="flex flex-col gap-6">
        <section class="cp-card cp-card-pad" aria-labelledby="qs-title">
          <h2 id="qs-title" class="cp-section-title mb-3">Quick search</h2>
          <div class="flex flex-col gap-2.5">
            <input pInputText [(ngModel)]="q" placeholder="e.g. Angular Developer AND (Hiring OR Requirements)" aria-label="Keywords" />
            <input pInputText [(ngModel)]="city" placeholder="City (optional)" aria-label="City" />
            <p-multiselect [options]="modes" [(ngModel)]="workModes" optionLabel="label" optionValue="value" placeholder="Any work mode" display="chip" [showToggleAll]="false" styleClass="w-full" ariaLabel="Work mode" />
            <p-select [options]="ages" [(ngModel)]="days" optionLabel="label" optionValue="value" styleClass="w-full" ariaLabel="Posted within" />
            <p-button label="Build searches" size="small" [disabled]="q.trim().length < 2" (onClick)="buildQuick()" />
            @for (l of quick(); track l.url) {
              <a [href]="l.url" target="_blank" rel="noopener noreferrer" class="flex items-center justify-between rounded-md border border-line px-3 py-2 text-[13px] hover:border-accent hover:text-accent">{{ l.label }} <i class="pi pi-external-link text-[11px]" aria-hidden="true"></i></a>
            }
          </div>
        </section>
        <section class="cp-card cp-card-pad text-[12.5px]" aria-labelledby="how-title">
          <h2 id="how-title" class="cp-section-title mb-2">How this works</h2>
          <ol class="list-decimal space-y-1.5 pl-4 text-ink-2">@for (s of copy().how; track s) { <li>{{ s }}</li> }</ol>
          <p class="mt-3 text-faint">CareerPilot never stores your {{ platform() === 'linkedin' ? 'LinkedIn' : 'Naukri' }} password and never bypasses logins, CAPTCHAs or rate limits.</p>
        </section>
      </aside>
    </div>

    <cp-import-job-dialog [(visible)]="importOpenModel" [source]="importSource()" (imported)="onImported($event)" />
  `,
})
export class AssistedPlatformComponent implements OnInit {
  /** Set from route data: 'linkedin' | 'naukri' */
  readonly platform = input<'linkedin' | 'naukri'>('linkedin');

  private readonly api = inject(DiscoveryApi);
  private readonly toast = inject(MessageService);
  private readonly router = inject(Router);

  protected readonly copy = computed(() => COPY[this.platform()]);
  protected readonly importSource = computed<ImportSource>(() => this.platform());
  protected readonly presets = signal<AssistedPresetLinks[]>([]);
  protected readonly jobs = signal<JobListItem[]>([]);
  protected readonly quick = signal<AssistedSearchLink[]>([]);
  protected readonly importOpen = signal(false);
  protected get importOpenModel(): boolean {
    return this.importOpen();
  }
  protected set importOpenModel(v: boolean) {
    this.importOpen.set(v);
  }
  protected q = '';
  protected city = '';
  protected workModes: WorkMode[] = [];
  protected days = 7;
  protected readonly modes = [
    { label: 'Remote', value: 'REMOTE' },
    { label: 'Hybrid', value: 'HYBRID' },
    { label: 'On-site', value: 'ONSITE' },
  ];
  protected readonly ages = [
    { label: 'Past 24 hours', value: 1 },
    { label: 'Past week', value: 7 },
    { label: 'Past month', value: 30 },
  ];

  ngOnInit(): void {
    this.api.assisted(this.platform()).subscribe({ next: (p) => this.presets.set(p), error: () => undefined });
    this.loadJobs();
  }

  loadJobs(): void {
    this.api.jobs({ source: this.platform(), sort: 'recent', pageSize: 50 }).subscribe({ next: (r) => this.jobs.set(r.items), error: () => undefined });
  }

  open(l: AssistedSearchLink, p: AssistedPresetLinks): void {
    window.open(l.url, '_blank', 'noopener,noreferrer');
    this.api.markOpened(p.presetId).subscribe({ next: () => this.presets.update((list) => list.map((x) => (x.presetId === p.presetId ? { ...x, lastRunAt: new Date().toISOString() } : x))), error: () => undefined });
  }

  buildQuick(): void {
    this.api.quick(this.q, this.platform(), { cities: this.city.trim() ? [this.city.trim()] : [], workModes: this.workModes, postedWithinDays: this.days }).subscribe({
      next: (l) => this.quick.set(l),
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  toggle(j: JobListItem): void {
    this.api.updateJob(j.id, { shortlisted: !j.shortlisted }).subscribe({ next: () => this.loadJobs(), error: () => undefined });
  }

  onImported(m: JobMatchResult): void {
    this.toast.add({ severity: 'success', summary: `Scored ${m.overallScore}/100`, detail: m.title });
    void this.router.navigate(['/jobs', m.jobId]);
  }
}
