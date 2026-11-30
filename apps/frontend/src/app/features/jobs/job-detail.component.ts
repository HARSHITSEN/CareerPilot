import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { JobDetail, JobVerificationInfo } from '@careerpilot/shared-types';
import { IntelligenceApi } from '../../core/api/intelligence.api';
import { ApplicationsApi } from '../../core/api/applications.api';
import { VerificationPanelComponent } from '../verification/verification-panel.component';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { MatchingApi } from '../../core/api/ai.api';
import { DiscoveryApi } from '../../core/api/discovery.api';
import { errorMessage } from '../../core/http/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { MatchDetailComponent } from '../matching/match-detail.component';

@Component({
  selector: 'cp-job-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, ButtonModule, MessageModule, PageHeaderComponent, MatchDetailComponent, VerificationPanelComponent],
  template: `
    @if (error()) {
      <p-message severity="error" styleClass="w-full" [text]="error()!" />
      <p-button label="Back to jobs" icon="pi pi-arrow-left" size="small" severity="secondary" [text]="true" routerLink="/jobs" styleClass="mt-3" />
    } @else if (job(); as j) {
      <cp-page-header [title]="j.title" [subtitle]="j.companyName + (j.location ? ' · ' + j.location : '')" [eyebrow]="j.sourceName">
        <p-button [label]="j.shortlisted ? 'Shortlisted' : 'Shortlist'" [icon]="j.shortlisted ? 'pi pi-star-fill' : 'pi pi-star'" size="small" severity="secondary" [outlined]="!j.shortlisted" (onClick)="toggleShortlist(j)" />
        <p-button label="Optimize resume" icon="pi pi-wrench" size="small" severity="secondary" [outlined]="true" (onClick)="optimize(j)" />
        @if (j.application) {
          <p-button label="View application" icon="pi pi-send" size="small" severity="secondary" [outlined]="true" [routerLink]="['/applications', j.application.id]" />
        } @else {
          <p-button label="Prepare application" icon="pi pi-file-edit" size="small" severity="secondary" [outlined]="true" [loading]="preparing()" (onClick)="prepare(j)" />
        }
        @if (j.applyUrl || j.url) {
          <a [href]="j.applyUrl || j.url" target="_blank" rel="noopener noreferrer" class="inline-flex h-[30px] items-center gap-1.5 rounded-md bg-accent px-3 text-[12.5px] font-medium text-white hover:opacity-90">Open official posting <i class="pi pi-external-link text-[10px]" aria-hidden="true"></i></a>
        }
      </cp-page-header>

      <div class="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section class="cp-card cp-card-pad" aria-labelledby="desc-title">
          <h2 id="desc-title" class="cp-section-title mb-3">Job description</h2>
          <dl class="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px] sm:grid-cols-4">
            <div><dt class="text-faint">Posted</dt><dd>{{ j.postedAt ? (j.postedAt | date: 'd MMM y') : 'Not stated' }}</dd></div>
            <div><dt class="text-faint">Found</dt><dd>{{ j.discoveredAt | date: 'd MMM y' }}</dd></div>
            <div><dt class="text-faint">Salary</dt><dd>{{ j.salaryMaxLpa !== null ? (j.salaryMinLpa !== j.salaryMaxLpa ? j.salaryMinLpa + '–' : '') + j.salaryMaxLpa + ' LPA' : (j.salaryRaw ?? 'Not stated') }}</dd></div>
            <div><dt class="text-faint">Type</dt><dd [class.capitalize]="!!j.employmentType">{{ j.employmentType ? j.employmentType.replace('_', ' ').toLowerCase() : 'Not stated' }}</dd></div>
          </dl>
          <div class="max-h-[70vh] overflow-y-auto whitespace-pre-line rounded-lg bg-surface-2 p-4 text-[13px] leading-relaxed text-ink-2 cp-scroll-thin">{{ j.description }}</div>
          <p class="mt-2 text-[11px] text-faint">Shown as plain text. Job descriptions are treated as untrusted content and never executed or followed as instructions.</p>
        </section>
        <div class="flex flex-col gap-6 self-start">
        <section class="cp-card cp-card-pad" aria-labelledby="ver-title">
          <h2 id="ver-title" class="cp-section-title mb-3">Is this job real and open?</h2>
          @if (verification(); as v) {
            <cp-verification-panel [verification]="v" (changed)="verification.set($event)" />
          } @else {
            <p class="text-[13px] text-muted">Not checked yet.</p>
            <p-button label="Check now" icon="pi pi-shield" size="small" styleClass="mt-3" [loading]="verifying()" (onClick)="verify(j)" />
          }
        </section>
        <section class="cp-card cp-card-pad" aria-label="Match">
          @if (j.match) {
            <cp-match-detail [match]="j.match" />
          } @else {
            <p class="text-[13px] text-muted">Not scored yet.</p>
            <p-button label="Score now" size="small" styleClass="mt-3" [loading]="scoring()" (onClick)="score(j)" />
          }
        </section>
        </div>
      </div>
    } @else {
      <div class="cp-shimmer h-12 w-1/2"></div>
      <div class="mt-6 grid gap-6 xl:grid-cols-2"><div class="cp-shimmer h-96"></div><div class="cp-shimmer h-96"></div></div>
    }
  `,
})
export class JobDetailComponent implements OnInit {
  readonly id = input.required<string>();
  private readonly api = inject(DiscoveryApi);
  private readonly matching = inject(MatchingApi);
  private readonly toast = inject(MessageService);
  private readonly router = inject(Router);
  protected readonly job = signal<JobDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly scoring = signal(false);
  protected readonly verifying = signal(false);
  protected readonly verification = signal<JobVerificationInfo | null>(null);
  private readonly intel = inject(IntelligenceApi);
  private readonly applications = inject(ApplicationsApi);
  protected readonly preparing = signal(false);

  ngOnInit(): void {
    this.load();
    this.intel.verification(this.id()).subscribe({ next: (v) => this.verification.set(v && 'jobId' in v ? v : null), error: () => undefined });
  }

  verify(j: JobDetail): void {
    this.verifying.set(true);
    this.intel.verify(j.id).subscribe({
      next: (v) => {
        this.verifying.set(false);
        this.verification.set(v);
      },
      error: (e: unknown) => {
        this.verifying.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  load(): void {
    this.api.job(this.id()).subscribe({ next: (j) => this.job.set(j), error: (e: unknown) => this.error.set(errorMessage(e, 'Job not found.')) });
  }

  toggleShortlist(j: JobDetail): void {
    this.api.updateJob(j.id, { shortlisted: !j.shortlisted }).subscribe({ next: (d) => this.job.set(d), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  score(j: JobDetail): void {
    this.scoring.set(true);
    this.matching.rescore(j.id).subscribe({
      next: () => {
        this.scoring.set(false);
        this.load();
      },
      error: (e: unknown) => {
        this.scoring.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  /** Tailored resume + cover letter from verified facts; the user applies on the official site. */
  prepare(j: JobDetail): void {
    this.preparing.set(true);
    this.applications.prepare(j.id).subscribe({
      next: (a) => {
        this.preparing.set(false);
        this.toast.add({ severity: 'success', summary: 'Application prepared', detail: 'Review the tailored resume and cover letter, then apply on the official site.' });
        void this.router.navigate(['/applications', a.id]);
      },
      error: (e: unknown) => {
        this.preparing.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  optimize(j: JobDetail): void {
    void this.router.navigate(['/resume/optimizer'], { queryParams: { jobId: j.id } });
  }
}
