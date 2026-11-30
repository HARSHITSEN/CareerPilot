import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { CompanyDetail, CompanySummary, FactWithSource } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { IntelligenceApi, STATUS_META } from '../../core/api/intelligence.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

@Component({
  selector: 'cp-companies',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, InputNumberModule, InputTextModule, MessageModule, SelectModule, TextareaModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent],
  template: `
    <cp-page-header title="Company intelligence" subtitle="Facts from Wikipedia, Wikidata and official websites - each with its source, date and confidence. Reviews and salaries come only from sources you cite. Nothing is invented." />

    <div class="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
      <section class="cp-card self-start" aria-label="Companies">
        <ul class="divide-y divide-line">
          @for (c of companies(); track c.id) {
            <li>
              <button type="button" class="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-surface-hover" [class.bg-accent-soft]="detail()?.id === c.id" (click)="open(c.id)">
                <span class="min-w-0"><span class="block truncate text-[13.5px] font-medium">{{ c.name }}</span><span class="block text-[12px] text-muted">{{ c.jobCount }} job{{ c.jobCount === 1 ? '' : 's' }}{{ c.industry ? ' · ' + c.industry : '' }}</span></span>
                @if (c.bestScore !== null) { <span class="text-[12px] font-semibold tabular-nums text-accent">{{ c.bestScore }}</span> }
              </button>
            </li>
          } @empty {
            <li><cp-empty-state compact icon="pi pi-building" title="No companies yet" message="Companies appear here when you discover or import jobs." /></li>
          }
        </ul>
      </section>

      @if (detail(); as d) {
        <div class="flex min-w-0 flex-col gap-6">
          <section class="cp-card cp-card-pad" aria-labelledby="co-title">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="co-title" class="text-[18px] font-semibold">{{ d.name }}</h2>
                <div class="text-[12px] text-faint">{{ d.lastResearchedAt ? 'Researched ' + (d.lastResearchedAt | date: 'd MMM y, HH:mm') : 'Not researched yet' }}</div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <input pInputText [(ngModel)]="website" placeholder="Official website (optional)" aria-label="Official website" class="w-56" />
                <p-button label="Research" icon="pi pi-search" size="small" [loading]="researching()" (onClick)="research(d)" />
              </div>
            </div>
            <dl class="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              @for (f of facts(d); track f.label) {
                <div class="min-w-0">
                  <dt class="text-[11.5px] text-muted">{{ f.label }}</dt>
                  @if (f.fact.value !== null) {
                    <dd class="text-[13px]">{{ f.fact.value }}</dd>
                    <dd class="text-[11px] text-faint">Source: @if (f.fact.sourceUrl) { <a [href]="f.fact.sourceUrl" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">{{ f.fact.source }}</a> } @else { {{ f.fact.source }} } · {{ f.fact.confidence }} confidence · {{ f.fact.retrievedAt | date: 'd MMM y' }}</dd>
                  } @else {
                    <dd class="text-[13px] text-faint">Insufficient data</dd>
                  }
                </div>
              }
            </dl>
            <div class="mt-4">
              <div class="text-[11.5px] text-muted">Overview</div>
              @if (d.overview.value) {
                <p class="mt-0.5 text-[13px] leading-relaxed text-ink-2">{{ d.overview.value }}</p>
                <p class="text-[11px] text-faint">Source: <a [href]="d.overview.sourceUrl" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">{{ d.overview.source }}</a> · {{ d.overview.retrievedAt | date: 'd MMM y' }}</p>
              } @else {
                <p class="text-[13px] text-faint">Insufficient data. Click Research, or add the official website.</p>
              }
            </div>
          </section>

          <section class="cp-card" aria-labelledby="rev-title">
            <header class="flex items-center justify-between border-b border-line px-5 py-4">
              <div>
                <h2 id="rev-title" class="cp-section-title">Reviews & culture you cited</h2>
                <p class="text-[12px] text-muted">From Glassdoor, AmbitionBox or elsewhere - always with the link. Private to you.</p>
              </div>
              @if (d.averageCitedRating !== null) { <span class="text-[13px]"><strong>{{ d.averageCitedRating }}</strong>/5 average of your citations</span> }
            </header>
            <ul class="divide-y divide-line">
              @for (r of citations(d); track r.id) {
                <li class="flex items-start justify-between gap-3 px-5 py-3 text-[12.5px]">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2"><a [href]="r.sourceUrl" target="_blank" rel="noopener noreferrer" class="font-medium text-accent hover:underline">{{ r.source }}</a>
                      @if (r.category === 'risk') { <cp-status-pill tone="danger">Risk note</cp-status-pill> } @else if (r.rating !== null) { <span>{{ r.rating }}/5</span> }</div>
                    @if (r.summary) { <div class="mt-0.5 text-ink-2">{{ r.summary }}</div> }
                    <div class="text-faint">Added {{ r.collectedAt | date: 'd MMM y' }}</div>
                  </div>
                  <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" ariaLabel="Delete" (onClick)="removeReview(d, r.id)" />
                </li>
              } @empty { <li class="px-5 py-4 text-[12.5px] text-faint">No reviews cited yet.</li> }
            </ul>
            <div class="grid gap-2 border-t border-line p-4 sm:grid-cols-6">
              <input pInputText [(ngModel)]="rv.source" placeholder="Source (e.g. Glassdoor)" aria-label="Source" class="sm:col-span-2" />
              <input pInputText [(ngModel)]="rv.sourceUrl" placeholder="https://… link" aria-label="Source link" class="sm:col-span-2" />
              <p-select [options]="categories" [(ngModel)]="rv.category" optionLabel="label" optionValue="value" styleClass="w-full sm:col-span-1" ariaLabel="Category" />
              <p-inputnumber [(ngModel)]="rv.rating" [min]="0" [max]="5" [maxFractionDigits]="1" placeholder="Rating /5" styleClass="w-full" inputStyleClass="w-full" [disabled]="rv.category === 'risk'" ariaLabel="Rating" />
              <textarea pTextarea [(ngModel)]="rv.summary" rows="2" placeholder="What the source says, in your words" aria-label="Summary" class="sm:col-span-5"></textarea>
              <p-button label="Add" size="small" [disabled]="!rv.source.trim() || !rv.sourceUrl.startsWith('http')" (onClick)="addReview(d)" />
            </div>
          </section>

          <section class="cp-card" aria-labelledby="sal-title">
            <header class="border-b border-line px-5 py-4"><h2 id="sal-title" class="cp-section-title">Salary data</h2><p class="text-[12px] text-muted">From job postings you collected, plus figures you cite.</p></header>
            <ul class="divide-y divide-line">
              @for (s of d.salaries; track $index) {
                <li class="flex items-center justify-between gap-3 px-5 py-2.5 text-[12.5px]">
                  <span class="min-w-0"><span class="font-medium">{{ s.role }}</span> · {{ s.minLpa ?? '?' }}–{{ s.maxLpa ?? '?' }} LPA</span>
                  <span class="flex items-center gap-1 text-faint">@if (s.sourceUrl) { <a [href]="s.sourceUrl" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">{{ s.source }}</a> } @else { {{ s.source }} }
                    @if (s.id) { <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" ariaLabel="Delete" (onClick)="removeSalary(d, s.id)" /> }</span>
                </li>
              } @empty { <li class="px-5 py-4 text-[12.5px] text-faint">Insufficient data.</li> }
            </ul>
            <div class="grid gap-2 border-t border-line p-4 sm:grid-cols-6">
              <input pInputText [(ngModel)]="sp.role" placeholder="Role" aria-label="Role" class="sm:col-span-2" />
              <p-inputnumber [(ngModel)]="sp.minLpa" placeholder="Min LPA" styleClass="w-full" inputStyleClass="w-full" ariaLabel="Minimum LPA" />
              <p-inputnumber [(ngModel)]="sp.maxLpa" placeholder="Max LPA" styleClass="w-full" inputStyleClass="w-full" ariaLabel="Maximum LPA" />
              <input pInputText [(ngModel)]="sp.source" placeholder="Source" aria-label="Salary source" />
              <input pInputText [(ngModel)]="sp.sourceUrl" placeholder="https://…" aria-label="Salary source link" />
              <div class="sm:col-span-6 flex justify-end"><p-button label="Add salary data" size="small" [disabled]="!sp.role.trim() || !sp.source.trim() || !sp.sourceUrl.startsWith('http')" (onClick)="addSalary(d)" /></div>
            </div>
          </section>

          <section class="cp-card" aria-labelledby="cj-title">
            <header class="border-b border-line px-5 py-4"><h2 id="cj-title" class="cp-section-title">Your jobs at {{ d.name }}</h2></header>
            <ul class="divide-y divide-line">
              @for (j of d.jobs; track j.id) {
                <li class="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]"><a [routerLink]="['/jobs', j.id]" class="truncate hover:text-accent hover:underline">{{ j.title }}</a>
                  <span class="flex shrink-0 items-center gap-2">@if (j.status) { <cp-status-pill [tone]="statusMeta(j.status).tone">{{ statusMeta(j.status).label }}</cp-status-pill> } @if (j.score !== null) { <span class="tabular-nums text-muted">{{ j.score }}</span> }</span></li>
              }
            </ul>
          </section>
        </div>
      } @else {
        <div class="cp-card"><cp-empty-state icon="pi pi-building" title="Select a company" message="Research it from public sources and record what you learn." /></div>
      }
    </div>
  `,
})
export class CompaniesComponent implements OnInit {
  private readonly api = inject(IntelligenceApi);
  private readonly toast = inject(MessageService);
  protected readonly companies = signal<CompanySummary[]>([]);
  protected readonly detail = signal<CompanyDetail | null>(null);
  protected readonly researching = signal(false);
  protected website = '';
  protected rv = { source: '', sourceUrl: '', category: 'review', rating: null as number | null, summary: '' };
  protected sp = { role: '', minLpa: null as number | null, maxLpa: null as number | null, source: '', sourceUrl: '' };
  protected readonly categories = [
    { label: 'Review', value: 'review' },
    { label: 'Culture', value: 'culture' },
    { label: 'Work-life', value: 'work_life' },
    { label: 'Management', value: 'management' },
    { label: 'Growth', value: 'growth' },
    { label: 'Risk (layoffs etc.)', value: 'risk' },
  ];

  protected citations(d: CompanyDetail) {
    return [...d.reviews, ...d.riskNotes];
  }

  protected statusMeta(s: keyof typeof STATUS_META) {
    return STATUS_META[s];
  }

  protected facts(d: CompanyDetail): { label: string; fact: FactWithSource<string | number> }[] {
    return [
      { label: 'Industry', fact: d.industry },
      { label: 'Headquarters', fact: d.headquarters },
      { label: 'Employees', fact: d.employeeCount },
      { label: 'Founded', fact: d.foundedYear },
      { label: 'Official website', fact: d.website },
    ];
  }

  ngOnInit(): void {
    this.api.companies().subscribe({ next: (c) => {
      this.companies.set(c);
      if (c[0]) this.open(c[0].id);
    }, error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  open(id: string): void {
    this.api.company(id).subscribe({ next: (d) => this.detail.set(d), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  research(d: CompanyDetail): void {
    this.researching.set(true);
    this.api.research(d.id, this.website.trim() || undefined).subscribe({
      next: (r) => {
        this.researching.set(false);
        this.detail.set(r);
        this.toast.add({ severity: r.overview.value || r.industry.value ? 'success' : 'info', summary: r.overview.value || r.industry.value ? 'Research updated' : 'No public data found - shown as "Insufficient data"' });
        this.api.companies().subscribe((c) => this.companies.set(c));
      },
      error: (e: unknown) => {
        this.researching.set(false);
        this.toast.add({ severity: 'error', summary: errorMessages(e).join(' ') });
      },
    });
  }

  addReview(d: CompanyDetail): void {
    this.api.addReview(d.id, { ...this.rv, rating: this.rv.category === 'risk' ? null : this.rv.rating }).subscribe({
      next: (r) => {
        this.detail.set(r);
        this.rv = { source: '', sourceUrl: '', category: 'review', rating: null, summary: '' };
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessages(e).join(' ') }),
    });
  }

  removeReview(d: CompanyDetail, id: string): void {
    this.api.deleteReview(d.id, id).subscribe({ next: (r) => this.detail.set(r), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  addSalary(d: CompanyDetail): void {
    this.api.addSalary(d.id, this.sp).subscribe({
      next: (r) => {
        this.detail.set(r);
        this.sp = { role: '', minLpa: null, maxLpa: null, source: '', sourceUrl: '' };
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessages(e).join(' ') }),
    });
  }

  removeSalary(d: CompanyDetail, id: string): void {
    this.api.deleteSalary(d.id, id).subscribe({ next: (r) => this.detail.set(r), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }
}
