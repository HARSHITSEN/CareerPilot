import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { JobMatchResult } from '@careerpilot/shared-types';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { ScoreRingComponent } from './score-ring.component';

/** Explainable match breakdown. Reused by AI Job Matching and Job Details. */
@Component({
  selector: 'cp-match-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ScoreRingComponent, StatusPillComponent],
  template: `
    @let m = match();
    <div class="flex items-start gap-4">
      <cp-score-ring [score]="m.overallScore" [size]="64" />
      <div class="min-w-0 flex-1">
        <h2 class="text-[16px] font-semibold leading-tight">{{ m.title }}</h2>
        <div class="mt-0.5 text-[13px] text-muted">{{ m.companyName }}{{ m.location ? ' · ' + m.location : '' }}</div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <cp-status-pill tone="neutral">{{ m.source }}</cp-status-pill>
          <cp-status-pill [tone]="m.method === 'deterministic' ? 'neutral' : 'accent'">{{ m.method === 'deterministic' ? 'Rule-based scoring' : 'Rules + semantic AI' }}</cp-status-pill>
          @if (m.url) { <a [href]="m.url" target="_blank" rel="noopener noreferrer" class="text-[12px] text-accent hover:underline">Original posting ↗</a> }
        </div>
      </div>
    </div>

    <section class="mt-5" aria-label="Score breakdown">
      <h3 class="cp-label mb-2">Score breakdown <span class="font-normal">(weights from your preferences)</span></h3>
      <ul class="space-y-2.5">
        @for (f of m.factors; track f.factor) {
          <li>
            <div class="flex items-baseline justify-between gap-3 text-[12.5px]">
              <span class="font-medium">{{ f.label }} <span class="font-normal text-faint">· {{ f.weight }}%</span>@if (!f.known) { <span class="ml-1 text-[11px] text-faint">(not stated)</span> }</span>
              <span class="tabular-nums text-muted">{{ f.score }}</span>
            </div>
            <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2" role="presentation">
              <div class="h-full rounded-full" [class]="!f.known ? 'bg-line-strong' : f.score >= 75 ? 'bg-success' : f.score >= 50 ? 'bg-accent' : 'bg-warning'" [style.width.%]="f.score"></div>
            </div>
            <div class="mt-0.5 text-[12px] text-faint">{{ f.detail }}</div>
          </li>
        }
      </ul>
    </section>

    <section class="mt-5 grid gap-4 sm:grid-cols-2" aria-label="Skills">
      <div>
        <h3 class="cp-label mb-1.5">Matching skills ({{ m.matchingSkills.length }})</h3>
        <div class="flex flex-wrap gap-1">
          @for (s of m.matchingSkills; track s) { <span class="rounded-md bg-success-soft px-2 py-0.5 text-[12px] text-success">{{ s }}</span> } @empty { <span class="text-[12px] text-faint">None detected</span> }
        </div>
      </div>
      <div>
        <h3 class="cp-label mb-1.5">Missing required skills ({{ m.missingSkills.length }})</h3>
        <div class="flex flex-wrap gap-1">
          @for (s of m.missingSkills; track s) { <span class="rounded-md bg-danger-soft px-2 py-0.5 text-[12px] text-danger">{{ s }}</span> } @empty { <span class="text-[12px] text-faint">None</span> }
        </div>
      </div>
    </section>

    @if (m.reasons.length || m.concerns.length) {
      <section class="mt-5 grid gap-4 sm:grid-cols-2" aria-label="Why">
        <ul class="space-y-1.5 text-[12.5px]">
          @for (r of m.reasons; track r) { <li class="flex gap-2"><i class="pi pi-check mt-0.5 text-[11px] text-success" aria-hidden="true"></i>{{ r }}</li> }
        </ul>
        <ul class="space-y-1.5 text-[12.5px]">
          @for (c of m.concerns; track c) { <li class="flex gap-2"><i class="pi pi-exclamation-circle mt-0.5 text-[11px] text-warning" aria-hidden="true"></i>{{ c }}</li> }
        </ul>
      </section>
    }

    <section class="mt-5 rounded-lg border border-line bg-surface-2 p-3.5" aria-label="AI summary">
      <div class="mb-1 flex items-center gap-2 text-[12.5px] font-medium"><i class="pi pi-sparkles text-accent" aria-hidden="true"></i> AI summary</div>
      @if (m.aiSummary) {
        <div class="whitespace-pre-line text-[12.5px] text-ink-2">{{ m.aiSummary }}</div>
        <div class="mt-1.5 text-[11px] text-faint">Generated locally by {{ m.modelUsed }} · not used in the score</div>
      } @else {
        <div class="text-[12.5px] text-muted">Not generated - no local AI model was available. The score above is fully rule-based and works without AI. Set up Ollama in Settings → Local AI to add summaries and semantic matching.</div>
      }
    </section>

    <section class="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px] sm:grid-cols-4" aria-label="Requirements detected">
      @let r = m.requirements;
      <div><span class="text-faint">Experience</span><div>{{ r.experienceMinMonths !== null ? (r.experienceMinMonths / 12) + (r.experienceMaxMonths !== null ? '–' + (r.experienceMaxMonths / 12) : '+') + ' yrs' : 'Not stated' }}</div></div>
      <div><span class="text-faint">Salary</span><div>{{ r.salaryMaxLpa !== null ? (r.salaryMinLpa !== r.salaryMaxLpa ? r.salaryMinLpa + '–' : '') + r.salaryMaxLpa + ' LPA' : (r.salaryRaw ?? 'Not stated') }}</div></div>
      <div><span class="text-faint">Work mode</span><div class="capitalize">{{ r.workMode ? r.workMode.toLowerCase() : 'Not stated' }}</div></div>
      <div><span class="text-faint">Education</span><div class="capitalize">{{ r.education ?? 'Not stated' }}</div></div>
    </section>
    <p class="mt-3 text-[11px] text-faint">Scored {{ m.computedAt | date: 'd MMM, HH:mm' }}. Requirements are read from the job text; anything not stated is scored neutrally.</p>
  `,
})
export class MatchDetailComponent {
  readonly match = input.required<JobMatchResult>();
  protected readonly _ = computed(() => this.match().jobId);
}
