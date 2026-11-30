import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Circular score indicator, colour-coded by band; the number is always shown as text. */
@Component({
  selector: 'cp-score-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative inline-grid place-items-center', '[style.width.px]': 'size()', '[style.height.px]': 'size()' },
  template: `
    <svg viewBox="0 0 36 36" class="absolute inset-0 -rotate-90" aria-hidden="true">
      <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--cp-line)" stroke-width="3" />
      <circle cx="18" cy="18" r="15.5" fill="none" [attr.stroke]="color()" stroke-width="3" stroke-linecap="round" [attr.stroke-dasharray]="score() * 0.974 + ' 100'" />
    </svg>
    <span class="font-semibold tabular-nums" [style.font-size.px]="size() * 0.3" role="img" [attr.aria-label]="'Match score ' + score() + ' out of 100'">{{ score() }}</span>
  `,
})
export class ScoreRingComponent {
  readonly score = input.required<number>();
  readonly size = input(44);
  protected readonly color = computed(() => (this.score() >= 75 ? 'var(--cp-success)' : this.score() >= 55 ? 'var(--cp-accent)' : this.score() >= 40 ? 'var(--cp-warning)' : 'var(--cp-danger)'));
}
