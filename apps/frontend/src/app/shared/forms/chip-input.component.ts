import { ChangeDetectionStrategy, Component, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * Lightweight tag input (Enter or comma adds, Backspace removes the last chip).
 * Implements ControlValueAccessor so it works with reactive forms. Values are de-duplicated
 * case-insensitively.
 */
@Component({
  selector: 'cp-chip-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ChipInputComponent), multi: true }],
  host: { class: 'block' },
  template: `
    <div
      class="flex min-h-[38px] w-full flex-wrap items-center gap-1.5 rounded-[7px] border border-line bg-surface px-2 py-1.5 transition-colors focus-within:border-accent hover:border-line-strong"
      [class.opacity-60]="disabled()"
      (click)="field.focus()"
    >
      @for (v of values(); track v; let i = $index) {
        <span class="inline-flex items-center gap-1 rounded-md bg-surface-2 py-0.5 pl-2 pr-1 text-[12.5px] text-ink-2">
          {{ v }}
          <button type="button" class="grid size-4 place-items-center rounded text-faint hover:bg-surface-hover hover:text-ink" (click)="remove(i); $event.stopPropagation()" [attr.aria-label]="'Remove ' + v" [disabled]="disabled()">
            <i class="pi pi-times text-[9px]" aria-hidden="true"></i>
          </button>
        </span>
      }
      <input
        #field
        [id]="inputId()"
        class="min-w-[8rem] flex-1 border-0 bg-transparent px-1 py-0.5 text-[13px] text-ink outline-none placeholder:text-faint"
        [placeholder]="values().length ? '' : placeholder()"
        [disabled]="disabled()"
        [attr.aria-label]="ariaLabel() || placeholder()"
        (keydown)="onKey($event, field)"
        (blur)="commit(field); touched()"
        (paste)="onPaste($event, field)"
      />
    </div>
  `,
})
export class ChipInputComponent implements ControlValueAccessor {
  readonly placeholder = input('Type and press Enter');
  readonly inputId = input<string>();
  readonly ariaLabel = input<string>();
  readonly maxItems = input(50);
  readonly maxLength = input(80);

  protected readonly values = signal<string[]>([]);
  protected readonly disabled = signal(false);
  private onChange: (v: string[]) => void = () => undefined;
  protected touched: () => void = () => undefined;

  writeValue(v: string[] | null): void {
    this.values.set(Array.isArray(v) ? [...v] : []);
  }
  registerOnChange(fn: (v: string[]) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.touched = fn;
  }
  setDisabledState(d: boolean): void {
    this.disabled.set(d);
  }

  protected onKey(e: KeyboardEvent, field: HTMLInputElement): void {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      this.commit(field);
    } else if (e.key === 'Backspace' && !field.value && this.values().length) {
      this.remove(this.values().length - 1);
    }
  }

  protected onPaste(e: ClipboardEvent, field: HTMLInputElement): void {
    const text = e.clipboardData?.getData('text') ?? '';
    if (/[,\n]/.test(text)) {
      e.preventDefault();
      this.add(text.split(/[,\n]/));
      field.value = '';
    }
  }

  protected commit(field: HTMLInputElement): void {
    if (field.value.trim()) this.add([field.value]);
    field.value = '';
  }

  private add(raw: string[]): void {
    const next = [...this.values()];
    const seen = new Set(next.map((v) => v.toLowerCase()));
    for (const r of raw) {
      const v = r.trim().slice(0, this.maxLength());
      if (v && !seen.has(v.toLowerCase()) && next.length < this.maxItems()) {
        next.push(v);
        seen.add(v.toLowerCase());
      }
    }
    this.values.set(next);
    this.onChange(next);
  }

  protected remove(i: number): void {
    const next = this.values().filter((_, idx) => idx !== i);
    this.values.set(next);
    this.onChange(next);
  }
}
