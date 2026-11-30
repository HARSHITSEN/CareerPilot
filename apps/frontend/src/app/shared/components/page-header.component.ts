import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'cp-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-6' },
  template: `
    <div class="min-w-0">
      @if (eyebrow()) {
        <div class="cp-label mb-1 uppercase tracking-wider text-[11px]">{{ eyebrow() }}</div>
      }
      <h1 class="text-[20px] font-semibold tracking-[-0.015em] text-ink leading-tight">{{ title() }}</h1>
      @if (subtitle()) {
        <p class="mt-1 text-[13px] text-muted max-w-2xl">{{ subtitle() }}</p>
      }
    </div>
    <div class="flex items-center gap-2 shrink-0"><ng-content /></div>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null>();
  readonly eyebrow = input<string>();
}
