import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Label + control + error/hint wrapper with correct aria wiring. */
@Component({
  selector: 'cp-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-1.5' },
  template: `
    <div class="flex items-baseline justify-between">
      <label [attr.for]="for()" class="text-[12.5px] font-medium text-ink-2">{{ label() }}</label>
      <ng-content select="[fieldAction]" />
    </div>
    <ng-content />
    @if (error()) {
      <small [id]="for() + '-error'" class="text-[12px] text-danger" role="alert">{{ error() }}</small>
    } @else if (hint()) {
      <small [id]="for() + '-hint'" class="text-[12px] text-faint">{{ hint() }}</small>
    }
  `,
})
export class FormFieldComponent {
  readonly label = input.required<string>();
  readonly for = input.required<string>();
  readonly error = input<string | null>(null);
  readonly hint = input<string>();
}
