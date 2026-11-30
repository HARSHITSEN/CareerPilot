import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import type { JobMatchResult } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';
import { MatchingApi } from '../../core/api/ai.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { MatchDetailComponent } from './match-detail.component';
import { ScoreRingComponent } from './score-ring.component';

@Component({
  selector: 'cp-matching',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, MessageModule, TextareaModule, PageHeaderComponent, EmptyStateComponent, MatchDetailComponent, ScoreRingComponent],
  template: `
    <cp-page-header title="AI job matching" subtitle="Explainable compatibility between your verified profile and any job. Missing skills lower the score - they never auto-reject a job.">
      <p-button label="Re-score all" icon="pi pi-refresh" size="small" severity="secondary" [outlined]="true" [loading]="recomputing()" [disabled]="!items().length" (onClick)="recompute()" />
    </cp-page-header>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div class="flex flex-col gap-6">
        <section class="cp-card" aria-labelledby="an-title">
          <header class="border-b border-line px-5 py-4">
            <h2 id="an-title" class="cp-section-title">Analyze a job</h2>
            <p class="text-[12px] text-muted">Paste a job description from LinkedIn, Naukri, a company site or a recruiter email.</p>
          </header>
          <form [formGroup]="form" (ngSubmit)="analyze()" class="flex flex-col gap-3 p-5" novalidate>
            <textarea pTextarea formControlName="description" rows="8" placeholder="Paste the full job description here…" aria-label="Job description" class="w-full font-[inherit] text-[13px]"></textarea>
            <div class="grid gap-3 sm:grid-cols-3">
              <input pInputText formControlName="title" placeholder="Title (optional)" aria-label="Job title" />
              <input pInputText formControlName="company" placeholder="Company (optional)" aria-label="Company" />
              <input pInputText formControlName="location" placeholder="Location (optional)" aria-label="Location" />
            </div>
            <input pInputText formControlName="url" placeholder="Job URL (optional, https://…)" aria-label="Job URL" />
            @if (error()) { <p-message severity="error" size="small" [text]="error()!" /> }
            <div class="flex justify-end"><p-button type="submit" label="Analyze match" icon="pi pi-sparkles" size="small" [loading]="analyzing()" [disabled]="form.invalid" /></div>
          </form>
        </section>

        <section class="cp-card" aria-labelledby="res-title">
          <header class="border-b border-line px-5 py-4"><h2 id="res-title" class="cp-section-title">Scored jobs ({{ items().length }})</h2></header>
          <ul class="divide-y divide-line">
            @for (m of items(); track m.jobId) {
              <li>
                <button type="button" class="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-hover" [class.bg-accent-soft]="selected()?.jobId === m.jobId" (click)="selected.set(m)" [attr.aria-pressed]="selected()?.jobId === m.jobId">
                  <cp-score-ring [score]="m.overallScore" [size]="38" />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-[13.5px] font-medium">{{ m.title }}</span>
                    <span class="block truncate text-[12px] text-muted">{{ m.companyName }}{{ m.location ? ' · ' + m.location : '' }}</span>
                  </span>
                  @if (m.missingSkills.length) { <span class="shrink-0 text-[11.5px] text-warning">{{ m.missingSkills.length }} missing</span> }
                </button>
              </li>
            } @empty {
              <li><cp-empty-state icon="pi pi-sparkles" title="No jobs scored yet" message="Paste a job description above. Discovered jobs (Phase 4) will be scored automatically." /></li>
            }
          </ul>
        </section>
      </div>

      <section class="cp-card cp-card-pad self-start xl:sticky xl:top-4" aria-label="Match details">
        @if (selected(); as m) {
          <cp-match-detail [match]="m" />
          <div class="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <p-button label="Delete" icon="pi pi-trash" size="small" severity="danger" [text]="true" (onClick)="remove(m)" />
            <p-button label="Re-score" icon="pi pi-refresh" size="small" severity="secondary" [outlined]="true" [loading]="rescoring()" (onClick)="rescore(m)" />
            <p-button label="Optimize resume for this job" icon="pi pi-wrench" size="small" (onClick)="optimize(m)" />
          </div>
        } @else {
          <cp-empty-state icon="pi pi-chart-bar" title="Select a job" message="The breakdown shows exactly why a job scored the way it did." />
        }
      </section>
    </div>
  `,
})
export class MatchingComponent implements OnInit {
  private readonly api = inject(MatchingApi);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly items = signal<JobMatchResult[]>([]);
  protected readonly selected = signal<JobMatchResult | null>(null);
  protected readonly analyzing = signal(false);
  protected readonly rescoring = signal(false);
  protected readonly recomputing = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    description: ['', [Validators.required, Validators.minLength(80), Validators.maxLength(30000)]],
    title: '',
    company: '',
    location: '',
    url: ['', Validators.pattern(/^(https?:\/\/\S+)?$/)],
  });

  ngOnInit(): void {
    this.load();
  }

  load(selectId?: string): void {
    this.api.list().subscribe({
      next: (x) => {
        this.items.set(x);
        this.selected.set(x.find((m) => m.jobId === selectId) ?? this.selected() ?? x[0] ?? null);
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  analyze(): void {
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const body = Object.fromEntries(Object.entries(raw).filter(([, v]) => v.trim())) as { description: string };
    this.analyzing.set(true);
    this.error.set(null);
    this.api.analyze(body).subscribe({
      next: (m) => {
        this.analyzing.set(false);
        this.form.reset();
        this.selected.set(m);
        this.load(m.jobId);
        this.toast.add({ severity: 'success', summary: `Scored ${m.overallScore}/100`, detail: m.title });
      },
      error: (e: unknown) => {
        this.analyzing.set(false);
        this.error.set(errorMessages(e).join(' '));
      },
    });
  }

  rescore(m: JobMatchResult): void {
    this.rescoring.set(true);
    this.api.rescore(m.jobId).subscribe({
      next: (r) => {
        this.rescoring.set(false);
        this.selected.set(r);
        this.load(r.jobId);
      },
      error: (e: unknown) => {
        this.rescoring.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  recompute(): void {
    this.recomputing.set(true);
    this.api.recomputeAll().subscribe({
      next: (r) => {
        this.recomputing.set(false);
        this.toast.add({ severity: 'success', summary: `Re-scored ${r.updated} job(s) with your current profile and weights` });
        this.load(this.selected()?.jobId);
      },
      error: (e: unknown) => {
        this.recomputing.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  optimize(m: JobMatchResult): void {
    void this.router.navigate(['/resume/optimizer'], { queryParams: { jobId: m.jobId } });
  }

  remove(m: JobMatchResult): void {
    this.confirm.confirm({
      header: 'Remove this job?',
      message: `"${m.title}" and its score will be removed.`,
      acceptLabel: 'Remove',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger', size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () =>
        this.api.remove(m.jobId).subscribe({
          next: () => {
            this.selected.set(null);
            this.load();
          },
          error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
        }),
    });
  }
}
