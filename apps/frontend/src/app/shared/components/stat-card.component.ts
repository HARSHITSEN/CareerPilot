import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type StatTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

@Component({
  selector: 'cp-stat-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  host: { class: 'cp-card cp-card-pad block transition-colors hover:border-line-strong' },
  template: `
    <div class="flex items-center justify-between gap-2">
      <span class="cp-label truncate">{{ label() }}</span>
      <span class="grid size-7 place-items-center rounded-md" [class]="toneClass()" aria-hidden="true">
        <i [class]="icon()" class="text-[13px]"></i>
      </span>
    </div>
    @if (loading()) {
      <div class="cp-shimmer mt-3 h-7 w-16"></div>
      <div class="cp-shimmer mt-2 h-3 w-24"></div>
    } @else {
      <div class="mt-2 text-[26px] font-semibold tracking-[-0.02em] tabular-nums text-ink leading-none">{{ isNum(value()) ? (value() | number) : value() }}</div>
      <div class="mt-2 text-[12px] text-faint truncate">{{ hint() }}</div>
    }
  `,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  /** Numbers are formatted; strings (e.g. "42%", "–") are shown as given */
  readonly value = input<number | string>(0);
  protected isNum(v: number | string): v is number {
    return typeof v === 'number';
  }
  readonly hint = input<string>('');
  readonly icon = input<string>('pi pi-circle');
  readonly tone = input<StatTone>('neutral');
  readonly loading = input(false);

  protected toneClass(): string {
    return {
      neutral: 'bg-surface-2 text-muted',
      accent: 'bg-accent-soft text-accent',
      success: 'bg-success-soft text-success',
      warning: 'bg-warning-soft text-warning',
      danger: 'bg-danger-soft text-danger',
    }[this.tone()];
  }
}
