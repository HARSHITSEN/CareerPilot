import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { JobMatchResult, OptimizerReport, ResumeVersionInfo } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { MatchingApi, OptimizerApi, saveBlob } from '../../core/api/ai.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { ScoreRingComponent } from '../matching/score-ring.component';

@Component({
  selector: 'cp-resume-optimizer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, DialogModule, MessageModule, SelectModule, TextareaModule, PageHeaderComponent, EmptyStateComponent, ScoreRingComponent],
  template: `
    <cp-page-header title="Resume optimizer" subtitle="ATS readiness and keyword gaps for your master resume. Tailored versions only reorder and emphasise facts from your verified profile - nothing is invented." />

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div class="flex flex-col gap-6">
        <section class="cp-card cp-card-pad" aria-labelledby="opt-target">
          <h2 id="opt-target" class="cp-section-title mb-3">Target job (optional)</h2>
          <div class="flex flex-col gap-3">
            <p-select [options]="jobs()" [(ngModel)]="jobId" optionLabel="label" optionValue="jobId" placeholder="Pick a scored job…" [showClear]="true" styleClass="w-full" ariaLabel="Target job" />
            @if (!jobId) {
              <textarea pTextarea [(ngModel)]="description" rows="4" placeholder="…or paste a job description" aria-label="Job description" class="w-full text-[13px]"></textarea>
            }
            <div class="flex flex-wrap justify-end gap-2">
              <p-button label="Create tailored version" icon="pi pi-copy" size="small" severity="secondary" [outlined]="true" [loading]="creating()" (onClick)="createVersion()" />
              <p-button label="Analyze resume" icon="pi pi-search" size="small" [loading]="analyzing()" (onClick)="analyze()" />
            </div>
          </div>
        </section>

        @if (error()) {
          <p-message severity="warn" styleClass="w-full">
            <span>{{ error() }} @if (error()!.includes('Upload')) { <a routerLink="/resume" class="ml-1 font-medium underline">Go to Resumes</a> }</span>
          </p-message>
        }

        @if (report(); as r) {
          <section class="cp-card cp-card-pad cp-enter" aria-labelledby="rep-title">
            <div class="flex items-center gap-4">
              <cp-score-ring [score]="r.atsScore" [size]="60" />
              <div>
                <h2 id="rep-title" class="text-[15px] font-semibold">ATS readiness {{ r.atsScore }}/100</h2>
                <div class="text-[12.5px] text-muted">{{ r.resumeName }}{{ r.jobTitle ? ' vs ' + r.jobTitle : '' }}{{ r.keywordCoverage !== null ? ' · keyword coverage ' + r.keywordCoverage + '%' : '' }}</div>
              </div>
            </div>
            <ul class="mt-4 divide-y divide-line rounded-lg border border-line">
              @for (c of r.checks; track c.key) {
                <li class="flex gap-3 px-4 py-2.5 text-[12.5px]">
                  <i class="pi mt-0.5" [class]="c.status === 'pass' ? 'pi-check-circle text-success' : c.status === 'warn' ? 'pi-exclamation-circle text-warning' : 'pi-times-circle text-danger'" aria-hidden="true"></i>
                  <div><span class="font-medium">{{ c.label }}</span><span class="sr-only">: {{ c.status }}</span><div class="text-muted">{{ c.detail }}</div></div>
                </li>
              }
            </ul>
            @if (r.keywordCoverage !== null) {
              <div class="mt-4 grid gap-4 sm:grid-cols-3">
                <div><h3 class="cp-label mb-1.5">In your resume</h3><div class="flex flex-wrap gap-1">@for (k of r.keywordsPresent; track k) { <span class="rounded-md bg-success-soft px-2 py-0.5 text-[12px] text-success">{{ k }}</span> } @empty { <span class="text-[12px] text-faint">None</span> }</div></div>
                <div><h3 class="cp-label mb-1.5">Safe to add (in your profile)</h3><div class="flex flex-wrap gap-1">@for (k of r.keywordsToAdd; track k) { <span class="rounded-md bg-accent-soft px-2 py-0.5 text-[12px] text-accent">{{ k }}</span> } @empty { <span class="text-[12px] text-faint">None</span> }</div></div>
                <div><h3 class="cp-label mb-1.5">Not in your profile</h3><div class="flex flex-wrap gap-1">@for (k of r.keywordsMissing; track k) { <span class="rounded-md bg-surface-2 px-2 py-0.5 text-[12px] text-muted">{{ k }}</span> } @empty { <span class="text-[12px] text-faint">None</span> }</div></div>
              </div>
            }
            <h3 class="cp-label mb-1.5 mt-5">Suggestions</h3>
            <ul class="list-disc space-y-1 pl-5 text-[12.5px] text-ink-2">
              @for (s of r.suggestions; track s) { <li>{{ s }}</li> } @empty { <li class="list-none -ml-5 text-faint">No rule-based suggestions - nice work.</li> }
            </ul>
            <div class="mt-4 rounded-lg border border-line bg-surface-2 p-3.5 text-[12.5px]">
              <div class="mb-1 flex items-center gap-2 font-medium"><i class="pi pi-sparkles text-accent" aria-hidden="true"></i> AI suggestions</div>
              @if (r.aiSuggestions?.length) {
                <ul class="list-disc space-y-1 pl-5 text-ink-2">@for (s of r.aiSuggestions!; track s) { <li>{{ s }}</li> }</ul>
              } @else {
                <div class="text-muted">{{ r.aiSuggestions ? 'The model had no further suggestions.' : 'Not generated - no local AI model available (Settings → Local AI).' }}</div>
              }
            </div>
          </section>
        }
      </div>

      <aside class="cp-card self-start" aria-labelledby="ver-title">
        <header class="border-b border-line px-5 py-4">
          <h2 id="ver-title" class="cp-section-title">Resume versions</h2>
          <p class="text-[12px] text-muted">Each application stores the exact version used (Phase 6).</p>
        </header>
        <ul class="divide-y divide-line">
          @for (v of versions(); track v.id) {
            <li class="px-5 py-3">
              <div class="text-[13px] font-medium">{{ v.label }}</div>
              <div class="text-[11.5px] text-faint">{{ v.createdAt | date: 'd MMM y, HH:mm' }}</div>
              <div class="mt-1.5 flex gap-1">
                <p-button label="Preview" size="small" severity="secondary" [text]="true" (onClick)="preview.set(v)" />
                <p-button label="Download .txt" size="small" severity="secondary" [text]="true" (onClick)="download(v)" />
                <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" ariaLabel="Delete version" (onClick)="removeVersion(v)" />
              </div>
            </li>
          } @empty {
            <li><cp-empty-state compact icon="pi pi-copy" title="No versions yet" message="Create a tailored version for a target job." /></li>
          }
        </ul>
      </aside>
    </div>

    <p-dialog [header]="preview()?.label ?? ''" [visible]="!!preview()" (visibleChange)="!$event && preview.set(null)" [modal]="true" [style]="{ width: '720px' }" [dismissableMask]="true" [draggable]="false">
      @if (preview(); as v) {
        @let c = v.content;
        <div class="text-[13px] leading-relaxed">
          <div class="text-[16px] font-semibold">{{ c.contact.name }}</div>
          <div class="text-muted">{{ contactLine(c) }}</div>
          <p class="mt-3">{{ c.summary }}</p>
          <h3 class="mt-4 cp-label">Skills</h3>
          <p>{{ c.skills.join(', ') }}</p>
          <h3 class="mt-4 cp-label">Experience</h3>
          @for (e of c.experiences; track $index) {
            <div class="mt-2"><span class="font-medium">{{ e.title }}</span> · {{ e.company }} <span class="text-faint">({{ e.startDate }} – {{ e.isCurrent ? 'Present' : e.endDate }})</span></div>
            <ul class="list-disc pl-5">@for (r of e.responsibilities; track $index) { <li>{{ r }}</li> }</ul>
          }
        </div>
      }
    </p-dialog>
  `,
})
export class ResumeOptimizerComponent implements OnInit {
  /** ?jobId= preselects a job */
  readonly jobIdParam = input<string | undefined>(undefined, { alias: 'jobId' });

  private readonly api = inject(OptimizerApi);
  private readonly matching = inject(MatchingApi);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);

  protected readonly jobs = signal<(JobMatchResult & { label: string })[]>([]);
  protected readonly report = signal<OptimizerReport | null>(null);
  protected readonly versions = signal<ResumeVersionInfo[]>([]);
  protected readonly preview = signal<ResumeVersionInfo | null>(null);
  protected readonly analyzing = signal(false);
  protected readonly creating = signal(false);
  protected readonly error = signal<string | null>(null);
  protected jobId: string | null = null;
  protected description = '';

  protected contactLine(c: ResumeVersionInfo['content']): string {
    return [c.headline, c.contact.location, c.contact.email, c.contact.phone].filter((x) => !!x).join(' · ');
  }

  ngOnInit(): void {
    this.jobId = this.jobIdParam() ?? null;
    this.matching.list().subscribe({ next: (x) => this.jobs.set(x.map((m) => ({ ...m, label: `${m.overallScore} · ${m.title} - ${m.companyName}` }))), error: () => undefined });
    this.loadVersions();
    if (this.jobId) this.analyze();
  }

  loadVersions(): void {
    this.api.versions().subscribe({ next: (v) => this.versions.set(v), error: () => undefined });
  }

  analyze(): void {
    this.analyzing.set(true);
    this.error.set(null);
    const body = this.jobId ? { jobId: this.jobId } : this.description.trim().length >= 40 ? { description: this.description } : {};
    this.api.analyze(body).subscribe({
      next: (r) => {
        this.analyzing.set(false);
        this.report.set(r);
      },
      error: (e: unknown) => {
        this.analyzing.set(false);
        this.error.set(errorMessages(e).join(' '));
      },
    });
  }

  createVersion(): void {
    this.creating.set(true);
    this.api.createVersion(this.jobId ? { jobId: this.jobId } : {}).subscribe({
      next: (v) => {
        this.creating.set(false);
        this.loadVersions();
        this.preview.set(v);
        this.toast.add({ severity: 'success', summary: 'Tailored version created', detail: 'Built only from your verified profile.' });
      },
      error: (e: unknown) => {
        this.creating.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  download(v: ResumeVersionInfo): void {
    this.api.versionText(v.id).subscribe({ next: (b) => saveBlob(b, `${v.label.replace(/[^\w .-]+/g, '_')}.txt`), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  removeVersion(v: ResumeVersionInfo): void {
    this.confirm.confirm({
      header: 'Delete this version?',
      message: `"${v.label}" will be deleted.`,
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger', size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () => this.api.deleteVersion(v.id).subscribe({ next: () => this.loadVersions(), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) }),
    });
  }
}
