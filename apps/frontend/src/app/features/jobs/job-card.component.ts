import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { JobListItem } from '@careerpilot/shared-types';
import { RelativeTimePipe } from '../../shared/pipes/relative-time.pipe';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { ScoreRingComponent } from '../matching/score-ring.component';

@Component({
  selector: 'cp-job-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RelativeTimePipe, StatusPillComponent, ScoreRingComponent],
  host: { class: 'block' },
  template: `
    @let j = job();
    <article class="cp-card flex items-start gap-4 p-4 transition-colors hover:border-line-strong">
      @if (j.score !== null) { <cp-score-ring [score]="j.score" [size]="44" /> } @else { <div class="grid size-11 place-items-center rounded-full border border-dashed border-line text-[11px] text-faint">-</div> }
      <div class="min-w-0 flex-1">
        <a [routerLink]="['/jobs', j.id]" class="block truncate text-[14px] font-medium hover:text-accent hover:underline">{{ j.title }}</a>
        <div class="truncate text-[12.5px] text-muted">{{ j.companyName }}{{ j.location ? ' · ' + j.location : '' }}</div>
        <div class="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
          <cp-status-pill tone="neutral">{{ j.sourceName }}</cp-status-pill>
          @if (j.workMode) { <cp-status-pill tone="info">{{ j.workMode === 'ONSITE' ? 'On-site' : j.workMode === 'REMOTE' ? 'Remote' : 'Hybrid' }}</cp-status-pill> }
          @if (j.salaryMaxLpa !== null) { <cp-status-pill tone="success">{{ j.salaryMinLpa !== j.salaryMaxLpa ? j.salaryMinLpa + '–' : '' }}{{ j.salaryMaxLpa }} LPA</cp-status-pill> }
          @if (j.missingSkills) { <span class="text-warning">{{ j.missingSkills }} skill gap{{ j.missingSkills === 1 ? '' : 's' }}</span> }
          <span class="text-faint">{{ j.postedAt ? 'posted ' + (j.postedAt | relativeTime) : 'found ' + (j.discoveredAt | relativeTime) }}</span>
        </div>
      </div>
      <button type="button" class="grid size-8 shrink-0 place-items-center rounded-md hover:bg-surface-hover" [class.text-warning]="j.shortlisted" [class.text-faint]="!j.shortlisted" (click)="toggleShortlist.emit(j)" [attr.aria-pressed]="j.shortlisted" [attr.aria-label]="j.shortlisted ? 'Remove from shortlist' : 'Shortlist'">
        <i class="pi" [class.pi-star-fill]="j.shortlisted" [class.pi-star]="!j.shortlisted" aria-hidden="true"></i>
      </button>
    </article>
  `,
})
export class JobCardComponent {
  readonly job = input.required<JobListItem>();
  readonly toggleShortlist = output<JobListItem>();
}
