import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DEFAULT_MATCH_WEIGHTS, type EmploymentType, type JobPreferencesInfo, type MatchWeights, type WorkMode } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { SliderModule } from 'primeng/slider';
import { ProfileApi } from '../../core/api/profile.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { ChipInputComponent } from '../../shared/forms/chip-input.component';

const WEIGHT_LABELS: [keyof MatchWeights, string][] = [
  ['skills', 'Technical skills'],
  ['experience', 'Experience'],
  ['responsibilities', 'Responsibilities'],
  ['education', 'Education'],
  ['location', 'Location & work mode'],
  ['salary', 'Salary'],
];

@Component({
  selector: 'cp-preferences-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, InputNumberModule, MessageModule, MultiSelectModule, SelectModule, SliderModule, ChipInputComponent],
  template: `
    @if (loadError()) {
      <p-message severity="error" [text]="loadError()!" />
    } @else if (!loaded()) {
      <div class="cp-shimmer h-80"></div>
    } @else {
      <form [formGroup]="form" (ngSubmit)="save()" class="flex flex-col gap-6" novalidate>
        <section class="cp-card" aria-labelledby="pf-what">
          <header class="border-b border-line px-5 py-4">
            <h2 id="pf-what" class="cp-section-title">What you're looking for</h2>
            <p class="text-[12px] text-muted">These become the default job filters. Leave empty to use your profile.</p>
          </header>
          <div class="grid gap-4 p-5 md:grid-cols-2">
            <div class="flex flex-col gap-1.5"><span class="cp-label">Target job titles</span><cp-chip-input formControlName="targetTitles" placeholder="Angular Developer" ariaLabel="Target job titles" /></div>
            <div class="flex flex-col gap-1.5"><span class="cp-label">Keywords</span><cp-chip-input formControlName="keywords" placeholder="Hiring, Immediate joiner" ariaLabel="Keywords" /></div>
            <div class="flex flex-col gap-1.5 md:col-span-2"><span class="cp-label">Required skills</span><cp-chip-input formControlName="requiredSkills" placeholder="Skills a job must mention" ariaLabel="Required skills" /></div>
            <div class="flex flex-col gap-1.5"><span class="cp-label" id="pf-emp">Employment type</span><p-multiselect [options]="employment" formControlName="employmentTypes" optionLabel="label" optionValue="value" display="chip" placeholder="Any" [showToggleAll]="false" styleClass="w-full" ariaLabelledBy="pf-emp" /></div>
            <div class="flex flex-col gap-1.5"><span class="cp-label" id="pf-wm">Work mode</span><p-multiselect [options]="workModes" formControlName="workModes" optionLabel="label" optionValue="value" display="chip" placeholder="Any" [showToggleAll]="false" styleClass="w-full" ariaLabelledBy="pf-wm" /></div>
            <div class="flex flex-col gap-1.5"><span class="cp-label">Industries</span><cp-chip-input formControlName="industries" placeholder="Fintech, SaaS" ariaLabel="Industries" /></div>
            <div class="flex flex-col gap-1.5"><span class="cp-label" id="pf-size">Company size</span><p-multiselect [options]="sizes" formControlName="companySizes" display="chip" placeholder="Any" [showToggleAll]="false" styleClass="w-full" ariaLabelledBy="pf-size" /></div>
          </div>
        </section>

        <section class="cp-card" aria-labelledby="pf-where">
          <header class="border-b border-line px-5 py-4"><h2 id="pf-where" class="cp-section-title">Location, salary & experience</h2></header>
          <div class="grid gap-4 p-5 md:grid-cols-2 lg:grid-cols-4">
            <div class="flex flex-col gap-1.5 md:col-span-2"><span class="cp-label">Countries</span><cp-chip-input formControlName="countries" placeholder="India" ariaLabel="Countries" /></div>
            <div class="flex flex-col gap-1.5 md:col-span-2"><span class="cp-label">Cities</span><cp-chip-input formControlName="cities" placeholder="Bengaluru, Pune" ariaLabel="Cities" /></div>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Min salary (LPA)</span><p-inputnumber formControlName="minSalaryLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Max salary (LPA)</span><p-inputnumber formControlName="maxSalaryLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
            <div class="flex flex-col gap-1.5"><span class="cp-label" id="pf-cur">Currency</span><p-select [options]="currencies" formControlName="currency" styleClass="w-full" ariaLabelledBy="pf-cur" /></div>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Min match score (%)</span><p-inputnumber formControlName="minMatchScore" [min]="0" [max]="100" suffix="%" styleClass="w-full" inputStyleClass="w-full" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Min experience (months)</span><p-inputnumber formControlName="minExperienceMonths" [min]="0" [max]="720" styleClass="w-full" inputStyleClass="w-full" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Max experience (months)</span><p-inputnumber formControlName="maxExperienceMonths" [min]="0" [max]="720" styleClass="w-full" inputStyleClass="w-full" /></label>
          </div>
        </section>

        @if (showWeights()) {
          <section class="cp-card" aria-labelledby="pf-w" formGroupName="matchWeights">
            <header class="flex items-center justify-between border-b border-line px-5 py-4">
              <div>
                <h2 id="pf-w" class="cp-section-title">Match scoring weights</h2>
                <p class="text-[12px] text-muted">How much each factor counts in a job's compatibility score (Phase 3). Must total 100.</p>
              </div>
              <span class="text-[13px] font-semibold tabular-nums" [class.text-danger]="weightTotal() !== 100" [class.text-success]="weightTotal() === 100">{{ weightTotal() }}/100</span>
            </header>
            <div class="grid gap-x-8 gap-y-5 p-5 md:grid-cols-2">
              @for (w of weightLabels; track w[0]) {
                <div>
                  <div class="mb-2 flex justify-between text-[12.5px]"><span>{{ w[1] }}</span><span class="tabular-nums text-muted">{{ weights()[w[0]] }}%</span></div>
                  <p-slider [formControlName]="w[0]" [min]="0" [max]="100" [step]="5" [ariaLabel]="w[1] + ' weight'" />
                </div>
              }
            </div>
            <div class="flex justify-end px-5 pb-4"><p-button label="Reset to defaults" size="small" severity="secondary" [text]="true" (onClick)="resetWeights()" /></div>
          </section>
        }

        <div class="flex items-center justify-end gap-3">
          @if (rangeError()) { <span class="text-[12.5px] text-danger">{{ rangeError() }}</span> }
          <p-button type="submit" [label]="submitLabel()" icon="pi pi-check" size="small" [loading]="saving()" [disabled]="!!rangeError() || weightTotal() !== 100" />
        </div>
      </form>
    }
  `,
})
export class PreferencesFormComponent implements OnInit {
  readonly showWeights = input(true);
  readonly submitLabel = input('Save preferences');
  readonly saved = output<JobPreferencesInfo>();

  private readonly api = inject(ProfileApi);
  private readonly toast = inject(MessageService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly weightLabels = WEIGHT_LABELS;
  protected readonly workModes: { label: string; value: WorkMode }[] = [
    { label: 'Remote', value: 'REMOTE' },
    { label: 'Hybrid', value: 'HYBRID' },
    { label: 'On-site', value: 'ONSITE' },
  ];
  protected readonly employment: { label: string; value: EmploymentType }[] = [
    { label: 'Full-time', value: 'FULL_TIME' },
    { label: 'Part-time', value: 'PART_TIME' },
    { label: 'Contract', value: 'CONTRACT' },
    { label: 'Internship', value: 'INTERNSHIP' },
    { label: 'Freelance', value: 'FREELANCE' },
  ];
  protected readonly sizes = ['1-50', '51-200', '201-1000', '1001-5000', '5000+'];
  protected readonly currencies = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'];
  protected readonly loaded = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly form = this.fb.group({
    targetTitles: this.fb.control<string[]>([]),
    keywords: this.fb.control<string[]>([]),
    requiredSkills: this.fb.control<string[]>([]),
    minSalaryLpa: this.fb.control<number | null>(null),
    maxSalaryLpa: this.fb.control<number | null>(null),
    currency: 'INR',
    minExperienceMonths: this.fb.control<number | null>(null),
    maxExperienceMonths: this.fb.control<number | null>(null),
    workModes: this.fb.control<WorkMode[]>([]),
    countries: this.fb.control<string[]>([]),
    cities: this.fb.control<string[]>([]),
    employmentTypes: this.fb.control<EmploymentType[]>([]),
    industries: this.fb.control<string[]>([]),
    companySizes: this.fb.control<string[]>([]),
    minMatchScore: 60,
    matchWeights: this.fb.group({ ...DEFAULT_MATCH_WEIGHTS }),
  });

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly weights = computed(() => ({ ...DEFAULT_MATCH_WEIGHTS, ...(this.value().matchWeights ?? {}) }) as MatchWeights);
  protected readonly weightTotal = computed(() => Object.values(this.weights()).reduce((a, b) => a + b, 0));
  protected readonly rangeError = computed(() => {
    const v = this.value();
    if (v.minSalaryLpa != null && v.maxSalaryLpa != null && v.maxSalaryLpa < v.minSalaryLpa) return 'Max salary is below min salary.';
    if (v.minExperienceMonths != null && v.maxExperienceMonths != null && v.maxExperienceMonths < v.minExperienceMonths) return 'Max experience is below min experience.';
    return null;
  });

  ngOnInit(): void {
    this.api.preferences().subscribe({
      next: (p) => {
        this.form.reset(p);
        this.loaded.set(true);
      },
      error: (e: unknown) => this.loadError.set(errorMessage(e, 'Could not load preferences.')),
    });
  }

  resetWeights(): void {
    this.form.controls.matchWeights.setValue({ ...DEFAULT_MATCH_WEIGHTS });
    this.form.markAsDirty();
  }

  save(): void {
    if (this.rangeError() || this.weightTotal() !== 100) return;
    const raw = this.form.getRawValue();
    const body = this.showWeights() ? raw : { ...raw, matchWeights: undefined };
    this.saving.set(true);
    this.api.savePreferences(body).subscribe({
      next: (p) => {
        this.saving.set(false);
        this.form.reset(p);
        this.toast.add({ severity: 'success', summary: 'Preferences saved' });
        this.saved.emit(p);
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join(' ') });
      },
    });
  }
}
