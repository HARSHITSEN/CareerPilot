import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { DiscoveryRunResult, JobListItem, JobListQuery, JobMatchResult, WorkMode } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PaginatorModule } from 'primeng/paginator';
import { SelectModule } from 'primeng/select';
import { DiscoveryApi } from '../../core/api/discovery.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { ImportJobDialogComponent } from './import-job-dialog.component';
import { JobCardComponent } from './job-card.component';
import { JobFeedsPanelComponent } from './job-feeds-panel.component';

@Component({
  selector: 'cp-jobs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ButtonModule, CheckboxModule, InputTextModule, MessageModule, PaginatorModule, SelectModule, PageHeaderComponent, EmptyStateComponent, JobCardComponent, JobFeedsPanelComponent, ImportJobDialogComponent],
  template: `
    <cp-page-header title="Job discovery" subtitle="Every job from every source in one feed, scored against your profile. Duplicates across sources are merged.">
      <p-button label="Import job" icon="pi pi-plus" size="small" severity="secondary" [outlined]="true" (onClick)="importOpen.set(true)" />
      <p-button label="Find jobs now" icon="pi pi-search" size="small" [loading]="running()" (onClick)="run()" />
    </cp-page-header>

    @if (lastRun(); as r) {
      <p-message [severity]="r.totals.errors ? 'warn' : 'success'" styleClass="mb-5 w-full">
        <div class="text-[12.5px]">
          Checked {{ r.feeds.length }} source(s): {{ r.totals.fetched }} jobs read, {{ r.totals.relevant }} relevant to your profile -
          <strong>{{ r.totals.created }} new</strong>, {{ r.totals.updated }} updated, {{ r.totals.duplicates }} duplicate(s) skipped.
          @for (f of r.feeds; track f.feedId) { @if (f.error) { <div class="mt-1">{{ f.label }}: {{ f.error }}</div> } }
        </div>
      </p-message>
    }

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div class="min-w-0">
        <section class="cp-card mb-4 flex flex-wrap items-center gap-2 p-3" aria-label="Filters">
          <span class="p-input-icon-left min-w-[200px] flex-1"><input pInputText [(ngModel)]="query.q" (keydown.enter)="reload()" placeholder="Search title, company or location" aria-label="Search jobs" class="w-full" /></span>
          <p-select [options]="scoreOptions" [(ngModel)]="query.minScore" (onChange)="reload()" optionLabel="label" optionValue="value" placeholder="Any score" [showClear]="true" ariaLabel="Minimum score" styleClass="w-36" />
          <p-select [options]="modeOptions" [(ngModel)]="query.workMode" (onChange)="reload()" optionLabel="label" optionValue="value" placeholder="Any mode" [showClear]="true" ariaLabel="Work mode" styleClass="w-36" />
          <p-select [options]="sourceOptions" [(ngModel)]="query.source" (onChange)="reload()" optionLabel="label" optionValue="value" placeholder="All sources" [showClear]="true" ariaLabel="Source" styleClass="w-40" />
          <p-select [options]="ageOptions" [(ngModel)]="query.postedWithinDays" (onChange)="reload()" optionLabel="label" optionValue="value" placeholder="Any time" [showClear]="true" ariaLabel="Posted within" styleClass="w-36" />
          <p-select [options]="sortOptions" [(ngModel)]="query.sort" (onChange)="reload()" optionLabel="label" optionValue="value" ariaLabel="Sort" styleClass="w-36" />
          <label class="flex items-center gap-2 px-1 text-[12.5px]"><p-checkbox [(ngModel)]="query.shortlisted" [binary]="true" (onChange)="reload()" inputId="shortlisted" /> Shortlisted</label>
        </section>

        <div class="mb-2 text-[12px] text-muted">{{ total() }} job{{ total() === 1 ? '' : 's' }}</div>
        <div class="flex flex-col gap-2.5">
          @if (loading() && !items().length) {
            @for (n of [1, 2, 3]; track n) { <div class="cp-shimmer h-24"></div> }
          } @else {
            @for (j of items(); track j.id) {
              <cp-job-card [job]="j" (toggleShortlist)="toggleShortlist($event)" />
            } @empty {
              <div class="cp-card"><cp-empty-state icon="pi pi-search" title="No jobs yet" message="Add an automatic source on the right and click 'Find jobs now', or import a job you found on LinkedIn or Naukri." /></div>
            }
          }
        </div>
        @if (total() > query.pageSize!) {
          <p-paginator [rows]="query.pageSize!" [totalRecords]="total()" [first]="(query.page! - 1) * query.pageSize!" (onPageChange)="page($event)" styleClass="mt-3 !bg-transparent" />
        }
      </div>

      <aside class="flex flex-col gap-6"><cp-job-feeds-panel /></aside>
    </div>

    <cp-import-job-dialog [(visible)]="importOpenModel" (imported)="onImported($event)" />
  `,
})
export class JobsComponent implements OnInit {
  private readonly api = inject(DiscoveryApi);
  private readonly toast = inject(MessageService);
  private readonly router = inject(Router);

  protected readonly items = signal<JobListItem[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly running = signal(false);
  protected readonly lastRun = signal<DiscoveryRunResult | null>(null);
  protected readonly importOpen = signal(false);
  protected get importOpenModel(): boolean {
    return this.importOpen();
  }
  protected set importOpenModel(v: boolean) {
    this.importOpen.set(v);
  }
  protected query: JobListQuery = { sort: 'score', page: 1, pageSize: 25 };

  protected readonly scoreOptions = [60, 70, 80, 90].map((v) => ({ label: `Score ${v}+`, value: v }));
  protected readonly modeOptions: { label: string; value: WorkMode }[] = [
    { label: 'Remote', value: 'REMOTE' },
    { label: 'Hybrid', value: 'HYBRID' },
    { label: 'On-site', value: 'ONSITE' },
  ];
  protected readonly sourceOptions = [
    { label: 'LinkedIn', value: 'linkedin' },
    { label: 'Naukri', value: 'naukri' },
    { label: 'Greenhouse boards', value: 'greenhouse' },
    { label: 'Lever boards', value: 'lever' },
    { label: 'Ashby boards', value: 'ashby' },
    { label: 'Remotive', value: 'remotive' },
    { label: 'Adzuna India', value: 'adzuna' },
    { label: 'Job page import', value: 'url_import' },
    { label: 'Manual import', value: 'manual' },
  ];
  protected readonly ageOptions = [1, 3, 7, 14, 30].map((d) => ({ label: d === 1 ? 'Last 24 h' : `Last ${d} days`, value: d }));
  protected readonly sortOptions = [
    { label: 'Best match', value: 'score' },
    { label: 'Most recent', value: 'recent' },
  ];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.query.page = 1;
    this.load();
  }

  page(e: { page?: number }): void {
    this.query.page = (e.page ?? 0) + 1;
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.jobs(this.query).subscribe({
      next: (r) => {
        this.items.set(r.items);
        this.total.set(r.total);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  run(): void {
    this.running.set(true);
    this.api.run().subscribe({
      next: (r) => {
        this.running.set(false);
        this.lastRun.set(r);
        this.reload();
      },
      error: (e: unknown) => {
        this.running.set(false);
        this.toast.add({ severity: 'warn', summary: errorMessages(e).join(' ') });
      },
    });
  }

  toggleShortlist(j: JobListItem): void {
    this.api.updateJob(j.id, { shortlisted: !j.shortlisted }).subscribe({
      next: (d) => this.items.update((list) => list.map((x) => (x.id === j.id ? { ...x, shortlisted: d.shortlisted } : x))),
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  onImported(m: JobMatchResult): void {
    this.toast.add({ severity: 'success', summary: `Imported and scored ${m.overallScore}/100`, detail: m.title });
    void this.router.navigate(['/jobs', m.jobId]);
  }
}
