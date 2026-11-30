import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'cp-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-center justify-center text-center px-6', '[class.py-12]': '!compact()', '[class.py-6]': 'compact()' },
  template: `
    <div class="grid size-10 place-items-center rounded-full border border-line bg-surface-2 text-muted mb-3" aria-hidden="true">
      <i [class]="icon()"></i>
    </div>
    <div class="text-[13px] font-medium text-ink">{{ title() }}</div>
    @if (message()) {
      <p class="mt-1 max-w-sm text-[12.5px] text-muted">{{ message() }}</p>
    }
    <div class="mt-4 empty:hidden"><ng-content /></div>
  `,
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly message = input<string>();
  readonly icon = input('pi pi-inbox');
  readonly compact = input(false, { transform: booleanAttribute });
}
