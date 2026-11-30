import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { SearchPresetInfo, WorkMode } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { ProfileApi } from '../../core/api/profile.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { ChipInputComponent } from '../../shared/forms/chip-input.component';

const PLATFORMS = [
  { label: 'Any platform', value: null },
  { label: 'LinkedIn', value: 'linkedin' },
  { label: 'Naukri', value: 'naukri' },
  { label: 'Indeed', value: 'indeed' },
  { label: 'Foundit', value: 'foundit' },
  { label: 'Wellfound', value: 'wellfound' },
  { label: 'Glassdoor', value: 'glassdoor' },
  { label: 'Company career pages', value: 'career_pages' },
];

/** Saved search strategies (e.g. "Angular Developer AND (Hiring OR Requirements)") used by Job Discovery in Phase 4. */
@Component({
  selector: 'cp-search-presets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ReactiveFormsModule, ButtonModule, CheckboxModule, DialogModule, InputNumberModule, InputTextModule, MultiSelectModule, SelectModule, EmptyStateComponent, StatusPillComponent, ChipInputComponent],
  template: `
    <section class="cp-card" aria-labelledby="sp-title">
      <header class="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="sp-title" class="cp-section-title">Saved search strategies</h2>
          <p class="text-[12px] text-muted">Keyword strategies and filter presets. Job Discovery (Phase 4) runs these and records last-run timestamps.</p>
        </div>
        <div class="flex gap-2">
          <p-button label="Add suggested" icon="pi pi-sparkles" size="small" severity="secondary" [outlined]="true" [loading]="suggesting()" (onClick)="suggest()" />
          <p-button label="New strategy" icon="pi pi-plus" size="small" (onClick)="open()" />
        </div>
      </header>
      <ul class="divide-y divide-line">
        @for (p of items(); track p.id) {
          <li class="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[13.5px] font-medium">{{ p.name }}</span>
                @if (p.platform) { <cp-status-pill tone="info">{{ platformLabel(p.platform) }}</cp-status-pill> }
                @if (p.isDefault) { <cp-status-pill tone="accent">Default</cp-status-pill> }
              </div>
              <code class="mt-1 block truncate text-[12px] text-ink-2">{{ p.query }}</code>
              <div class="text-[11.5px] text-faint">{{ p.lastSuccessAt ? 'Last successful run ' + (p.lastSuccessAt | date: 'd MMM, HH:mm') : 'Not run yet' }}</div>
            </div>
            <div class="flex gap-1">
              <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" ariaLabel="Edit" (onClick)="open(p)" />
              <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" ariaLabel="Delete" (onClick)="remove(p)" />
            </div>
          </li>
        } @empty {
          <li><cp-empty-state icon="pi pi-search" title="No search strategies yet" message="Add the suggested LinkedIn hiring-post strategies for your target role, or create your own." /></li>
        }
      </ul>
    </section>

    <p-dialog [header]="editing() ? 'Edit strategy' : 'New strategy'" [visible]="dialog()" (visibleChange)="dialog.set($event)" [modal]="true" [style]="{ width: '560px' }" [draggable]="false" [dismissableMask]="true">
      <form [formGroup]="form" class="flex flex-col gap-4" (ngSubmit)="save()" id="preset-form" novalidate>
        <label class="flex flex-col gap-1.5"><span class="cp-label">Name *</span><input pInputText formControlName="name" /></label>
        <div class="flex flex-col gap-1.5"><span class="cp-label" id="sp-pl">Platform</span><p-select [options]="platforms" formControlName="platform" optionLabel="label" optionValue="value" styleClass="w-full" appendTo="body" ariaLabelledBy="sp-pl" /></div>
        <label class="flex flex-col gap-1.5"><span class="cp-label">Search query *</span><input pInputText formControlName="query" class="font-mono text-[12.5px]" placeholder="Angular Developer AND (Hiring OR Requirements)" /></label>
        <div class="grid gap-4 sm:grid-cols-2" formGroupName="filters">
          <div class="flex flex-col gap-1.5"><span class="cp-label" id="sp-wm">Work mode</span><p-multiselect [options]="workModes" formControlName="workModes" optionLabel="label" optionValue="value" display="chip" placeholder="Any" [showToggleAll]="false" styleClass="w-full" appendTo="body" ariaLabelledBy="sp-wm" /></div>
          <label class="flex flex-col gap-1.5"><span class="cp-label">Posted within (days)</span><p-inputnumber formControlName="postedWithinDays" [min]="1" [max]="90" styleClass="w-full" inputStyleClass="w-full" /></label>
          <div class="flex flex-col gap-1.5 sm:col-span-2"><span class="cp-label">Cities</span><cp-chip-input formControlName="cities" placeholder="Add a city" ariaLabel="Cities" /></div>
          <label class="flex flex-col gap-1.5"><span class="cp-label">Min salary (LPA)</span><p-inputnumber formControlName="minSalaryLpa" [min]="0" [max]="1000" styleClass="w-full" inputStyleClass="w-full" /></label>
          <label class="flex flex-col gap-1.5"><span class="cp-label">Min match score (%)</span><p-inputnumber formControlName="minMatchScore" [min]="0" [max]="100" styleClass="w-full" inputStyleClass="w-full" /></label>
        </div>
        <label class="flex items-center gap-2 text-[13px]"><p-checkbox formControlName="isDefault" [binary]="true" /> Use as default strategy</label>
      </form>
      <ng-template #footer>
        <p-button label="Cancel" severity="secondary" [text]="true" size="small" (onClick)="dialog.set(false)" />
        <p-button label="Save" size="small" type="submit" form="preset-form" [loading]="saving()" [disabled]="form.invalid" />
      </ng-template>
    </p-dialog>
  `,
})
export class SearchPresetsComponent implements OnInit {
  private readonly api = inject(ProfileApi);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly platforms = PLATFORMS;
  protected readonly workModes: { label: string; value: WorkMode }[] = [
    { label: 'Remote', value: 'REMOTE' },
    { label: 'Hybrid', value: 'HYBRID' },
    { label: 'On-site', value: 'ONSITE' },
  ];
  protected readonly items = signal<SearchPresetInfo[]>([]);
  protected readonly dialog = signal(false);
  protected readonly editing = signal<SearchPresetInfo | null>(null);
  protected readonly saving = signal(false);
  protected readonly suggesting = signal(false);

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    platform: this.fb.control<string | null>(null),
    query: ['', [Validators.required, Validators.maxLength(500)]],
    isDefault: false,
    filters: this.fb.group({
      workModes: this.fb.control<WorkMode[]>([]),
      postedWithinDays: this.fb.control<number | null>(null),
      cities: this.fb.control<string[]>([]),
      minSalaryLpa: this.fb.control<number | null>(null),
      minMatchScore: this.fb.control<number | null>(null),
    }),
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.presets().subscribe({ next: (x) => this.items.set(x), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  platformLabel(v: string): string {
    return PLATFORMS.find((p) => p.value === v)?.label ?? v;
  }

  open(p?: SearchPresetInfo): void {
    this.editing.set(p ?? null);
    this.form.reset({
      name: p?.name ?? '',
      platform: p?.platform ?? null,
      query: p?.query ?? '',
      isDefault: p?.isDefault ?? false,
      filters: {
        workModes: (p?.filters.workModes as WorkMode[] | undefined) ?? [],
        postedWithinDays: p?.filters.postedWithinDays ?? null,
        cities: p?.filters.cities ?? [],
        minSalaryLpa: p?.filters.minSalaryLpa ?? null,
        minMatchScore: p?.filters.minMatchScore ?? null,
      },
    });
    this.dialog.set(true);
  }

  save(): void {
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    // Drop empty filter values so presets only store what was actually set.
    const filters = Object.fromEntries(Object.entries(raw.filters).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length)));
    const body = { ...raw, filters };
    const p = this.editing();
    this.saving.set(true);
    (p ? this.api.updatePreset(p.id, body) : this.api.createPreset(body)).subscribe({
      next: () => {
        this.saving.set(false);
        this.dialog.set(false);
        this.load();
        this.toast.add({ severity: 'success', summary: 'Strategy saved' });
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join(' ') });
      },
    });
  }

  suggest(): void {
    this.suggesting.set(true);
    this.api.addSuggestedPresets().subscribe({
      next: (x) => {
        this.suggesting.set(false);
        this.items.set(x);
        this.toast.add({ severity: 'success', summary: 'Suggested strategies added' });
      },
      error: (e: unknown) => {
        this.suggesting.set(false);
        this.toast.add({ severity: 'warn', summary: errorMessage(e) });
      },
    });
  }

  remove(p: SearchPresetInfo): void {
    this.confirm.confirm({
      header: 'Delete strategy?',
      message: `"${p.name}" will be removed.`,
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger', size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () => this.api.deletePreset(p.id).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) }),
    });
  }
}
