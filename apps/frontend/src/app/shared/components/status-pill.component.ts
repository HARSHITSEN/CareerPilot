import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type PillTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

/** Small status indicator with a dot. Text always carries the meaning (not colour alone). */
@Component({
  selector: 'cp-status-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap', '[class]': 'classes()' },
  template: `<span class="size-1.5 rounded-full bg-current" [class.animate-pulse]="pulse()" aria-hidden="true"></span><ng-content />`,
})
export class StatusPillComponent {
  readonly tone = input<PillTone>('neutral');
  readonly pulse = input(false);

  protected readonly classes = computed(
    () =>
      ({
        neutral: 'border-line bg-surface-2 text-muted',
        accent: 'border-transparent bg-accent-soft text-accent',
        success: 'border-transparent bg-success-soft text-success',
        warning: 'border-transparent bg-warning-soft text-warning',
        danger: 'border-transparent bg-danger-soft text-danger',
        info: 'border-transparent bg-info-soft text-info',
      })[this.tone()],
  );
}
