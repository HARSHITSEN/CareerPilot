import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { FormArray, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { CandidateProfileUpdate, CertificationItem, EducationItem, ExperienceItem, ProjectItem, UserProfileInfo, WorkMode } from '@careerpilot/shared-types';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ChipInputComponent } from '../../shared/forms/chip-input.component';
import { fieldError } from '../../shared/forms/validation';

export interface ProfileEditorValue {
  profile: Partial<UserProfileInfo>;
  skills: string[];
  experiences: ExperienceItem[];
  educations: EducationItem[];
  projects: ProjectItem[];
  certifications: CertificationItem[];
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const WORK_MODES: { label: string; value: WorkMode }[] = [
  { label: 'Remote', value: 'REMOTE' },
  { label: 'Hybrid', value: 'HYBRID' },
  { label: 'On-site', value: 'ONSITE' },
];

/**
 * Editor for the structured candidate profile. Used to review parsed resumes and to edit
 * the saved profile. Emits a CandidateProfileUpdate; the parent decides where to send it.
 */
@Component({
  selector: 'cp-profile-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, InputNumberModule, MultiSelectModule, TextareaModule, ToggleSwitchModule, ChipInputComponent],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="flex flex-col gap-6">
      @if (showBasics()) {
        <section class="cp-card" aria-labelledby="pe-basics" formGroupName="profile">
          <header class="border-b border-line px-5 py-4">
            <h2 id="pe-basics" class="cp-section-title">Basics</h2>
          </header>
          <div class="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <label class="flex flex-col gap-1.5"><span class="cp-label">Full name *</span><input pInputText formControlName="fullName" autocomplete="name" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Phone</span><input pInputText formControlName="phone" autocomplete="tel" placeholder="+91 98765 43210" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Current location</span><input pInputText formControlName="currentLocation" placeholder="Bengaluru" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Current designation</span><input pInputText formControlName="currentDesignation" placeholder="Angular Developer" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Target designation</span><input pInputText formControlName="targetDesignation" placeholder="Senior Angular Developer" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Current company</span><input pInputText formControlName="currentCompany" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Total experience (months)</span><p-inputnumber formControlName="totalExperienceMonths" [min]="0" [max]="720" placeholder="Calculated from roles" styleClass="w-full" inputStyleClass="w-full" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Current salary (LPA)</span><p-inputnumber formControlName="currentSalaryLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Expected salary (LPA)</span><p-inputnumber formControlName="expectedSalaryLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
            <label class="flex flex-col gap-1.5"><span class="cp-label">Notice period (days)</span><p-inputnumber formControlName="noticePeriodDays" [min]="0" [max]="365" styleClass="w-full" inputStyleClass="w-full" /></label>
            <div class="flex flex-col gap-1.5"><span class="cp-label" id="pe-wm">Preferred work modes</span><p-multiselect [options]="workModes" formControlName="preferredWorkModes" optionLabel="label" optionValue="value" display="chip" [showToggleAll]="false" placeholder="Any" styleClass="w-full" ariaLabelledBy="pe-wm" /></div>
            <div class="flex flex-col gap-1.5"><span class="cp-label">Preferred locations</span><cp-chip-input formControlName="preferredLocations" placeholder="Add a city and press Enter" ariaLabel="Preferred locations" /></div>
            <label class="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-3"><span class="cp-label">Career goals</span><textarea pTextarea formControlName="careerGoals" rows="2" [autoResize]="true" placeholder="e.g. Grow into a frontend architect role in product companies"></textarea></label>
          </div>
        </section>
      }

      <!-- Skills -->
      <section class="cp-card" aria-labelledby="pe-skills">
        <header class="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 id="pe-skills" class="cp-section-title">Skills <span class="font-normal text-muted">({{ form.controls.skills.value.length }})</span></h2>
            <p class="text-[12px] text-muted">Only list skills you actually have - they drive matching and tailored resumes.</p>
          </div>
        </header>
        <div class="p-5"><cp-chip-input formControlName="skills" placeholder="Add a skill and press Enter" ariaLabel="Skills" [maxItems]="150" [maxLength]="60" /></div>
      </section>

      <!-- Experience -->
      <section class="cp-card" aria-labelledby="pe-exp">
        <header class="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="pe-exp" class="cp-section-title">Experience <span class="font-normal text-muted">({{ experiences.length }})</span></h2>
          <p-button label="Add role" icon="pi pi-plus" size="small" severity="secondary" [text]="true" (onClick)="addExperience()" />
        </header>
        <div formArrayName="experiences" class="divide-y divide-line">
          @for (g of experiences.controls; track g; let i = $index) {
            <div [formGroupName]="i" class="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <label class="flex flex-col gap-1.5 lg:col-span-2"><span class="cp-label">Title *</span><input pInputText formControlName="title" [attr.aria-invalid]="!!err(g, 'title')" />@if (err(g, 'title')) { <small class="text-[12px] text-danger">{{ err(g, 'title') }}</small> }</label>
              <label class="flex flex-col gap-1.5 lg:col-span-2"><span class="cp-label">Company *</span><input pInputText formControlName="company" [attr.aria-invalid]="!!err(g, 'company')" />@if (err(g, 'company')) { <small class="text-[12px] text-danger">{{ err(g, 'company') }}</small> }</label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Start</span><input pInputText type="month" formControlName="startDate" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">End</span><input pInputText type="month" formControlName="endDate" [attr.disabled]="g.value.isCurrent ? true : null" /></label>
              <label class="flex items-center gap-2 pt-6"><p-toggleswitch formControlName="isCurrent" /><span class="text-[13px]">Current role</span></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Location</span><input pInputText formControlName="location" /></label>
              <label class="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-4"><span class="cp-label">Responsibilities & achievements (one per line)</span><textarea pTextarea formControlName="responsibilities" rows="3" [autoResize]="true"></textarea></label>
              @if (rangeError(g)) { <small class="text-[12px] text-danger sm:col-span-2 lg:col-span-4">{{ rangeError(g) }}</small> }
              <div class="flex justify-end sm:col-span-2 lg:col-span-4"><p-button label="Remove role" icon="pi pi-trash" size="small" severity="danger" [text]="true" (onClick)="experiences.removeAt(i)" /></div>
            </div>
          } @empty {
            <p class="px-5 py-6 text-center text-[13px] text-muted">No roles yet. Add your work experience so jobs can be matched to it.</p>
          }
        </div>
      </section>

      <!-- Education -->
      <section class="cp-card" aria-labelledby="pe-edu">
        <header class="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="pe-edu" class="cp-section-title">Education <span class="font-normal text-muted">({{ educations.length }})</span></h2>
          <p-button label="Add education" icon="pi pi-plus" size="small" severity="secondary" [text]="true" (onClick)="addEducation()" />
        </header>
        <div formArrayName="educations" class="divide-y divide-line">
          @for (g of educations.controls; track g; let i = $index) {
            <div [formGroupName]="i" class="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <label class="flex flex-col gap-1.5 lg:col-span-2"><span class="cp-label">Institution *</span><input pInputText formControlName="institution" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Degree</span><input pInputText formControlName="degree" placeholder="B.Tech" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Field of study</span><input pInputText formControlName="fieldOfStudy" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Start</span><input pInputText type="month" formControlName="startDate" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">End</span><input pInputText type="month" formControlName="endDate" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Grade</span><input pInputText formControlName="grade" placeholder="8.4/10" /></label>
              <div class="flex items-end justify-end"><p-button label="Remove" icon="pi pi-trash" size="small" severity="danger" [text]="true" (onClick)="educations.removeAt(i)" /></div>
              @if (rangeError(g)) { <small class="text-[12px] text-danger sm:col-span-2 lg:col-span-4">{{ rangeError(g) }}</small> }
            </div>
          } @empty {
            <p class="px-5 py-6 text-center text-[13px] text-muted">No education added.</p>
          }
        </div>
      </section>

      <div class="grid gap-6 lg:grid-cols-2">
        <!-- Projects -->
        <section class="cp-card" aria-labelledby="pe-proj">
          <header class="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 id="pe-proj" class="cp-section-title">Projects <span class="font-normal text-muted">({{ projects.length }})</span></h2>
            <p-button label="Add" icon="pi pi-plus" size="small" severity="secondary" [text]="true" (onClick)="addProject()" />
          </header>
          <div formArrayName="projects" class="divide-y divide-line">
            @for (g of projects.controls; track g; let i = $index) {
              <div [formGroupName]="i" class="flex flex-col gap-3 p-5">
                <div class="flex gap-2"><input pInputText formControlName="name" placeholder="Project name *" class="flex-1" aria-label="Project name" /><p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" (onClick)="projects.removeAt(i)" ariaLabel="Remove project" /></div>
                <textarea pTextarea formControlName="description" rows="2" [autoResize]="true" placeholder="What it does and your role" aria-label="Project description"></textarea>
                <cp-chip-input formControlName="technologies" placeholder="Technologies" ariaLabel="Project technologies" [maxItems]="30" [maxLength]="60" />
                <input pInputText formControlName="url" placeholder="https://github.com/…" aria-label="Project URL" />
              </div>
            } @empty {
              <p class="px-5 py-6 text-center text-[13px] text-muted">No projects added.</p>
            }
          </div>
        </section>

        <!-- Certifications -->
        <section class="cp-card" aria-labelledby="pe-cert">
          <header class="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 id="pe-cert" class="cp-section-title">Certifications <span class="font-normal text-muted">({{ certifications.length }})</span></h2>
            <p-button label="Add" icon="pi pi-plus" size="small" severity="secondary" [text]="true" (onClick)="addCertification()" />
          </header>
          <div formArrayName="certifications" class="divide-y divide-line">
            @for (g of certifications.controls; track g; let i = $index) {
              <div [formGroupName]="i" class="grid gap-3 p-5 sm:grid-cols-2">
                <input pInputText formControlName="name" placeholder="Certification name *" class="sm:col-span-2" aria-label="Certification name" />
                <input pInputText formControlName="issuer" placeholder="Issuer" aria-label="Issuer" />
                <input pInputText type="month" formControlName="issuedAt" aria-label="Issued" />
                <input pInputText formControlName="credentialUrl" placeholder="Credential URL" aria-label="Credential URL" />
                <div class="flex justify-end"><p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" (onClick)="certifications.removeAt(i)" ariaLabel="Remove certification" /></div>
              </div>
            } @empty {
              <p class="px-5 py-6 text-center text-[13px] text-muted">No certifications added.</p>
            }
          </div>
        </section>
      </div>

      <div class="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-3 border-t border-line bg-canvas/90 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
        <span class="text-[12.5px] text-muted">
          @if (invalidCount()) { <span class="text-danger">{{ invalidCount() }} field(s) need attention.</span> } @else { {{ hint() }} }
        </span>
        <div class="flex gap-2">
          <ng-content select="[editorActions]" />
          <p-button type="submit" [label]="submitLabel()" icon="pi pi-check" size="small" [loading]="saving()" />
        </div>
      </div>
    </form>
  `,
})
export class ProfileEditorComponent {
  readonly value = input.required<ProfileEditorValue>();
  readonly showBasics = input(true);
  readonly saving = input(false);
  readonly submitLabel = input('Save profile');
  readonly hint = input('Changes are saved to your local database.');
  readonly submitted = output<CandidateProfileUpdate>();

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly workModes = WORK_MODES;
  protected readonly invalidCount = signal(0);
  private attempted = false;

  protected readonly form = this.fb.group({
    profile: this.fb.group({
      fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
      phone: this.fb.control<string | null>(null, Validators.pattern(/^\+?[0-9 ()-]{7,20}$/)),
      currentLocation: this.fb.control<string | null>(null),
      currentDesignation: this.fb.control<string | null>(null),
      targetDesignation: this.fb.control<string | null>(null),
      currentCompany: this.fb.control<string | null>(null),
      totalExperienceMonths: this.fb.control<number | null>(null),
      currentSalaryLpa: this.fb.control<number | null>(null),
      expectedSalaryLpa: this.fb.control<number | null>(null),
      noticePeriodDays: this.fb.control<number | null>(null),
      preferredWorkModes: this.fb.control<WorkMode[]>([]),
      preferredLocations: this.fb.control<string[]>([]),
      careerGoals: this.fb.control<string | null>(null),
    }),
    skills: this.fb.control<string[]>([]),
    experiences: this.fb.array<FormGroup>([]),
    educations: this.fb.array<FormGroup>([]),
    projects: this.fb.array<FormGroup>([]),
    certifications: this.fb.array<FormGroup>([]),
  });

  get experiences(): FormArray<FormGroup> {
    return this.form.controls.experiences;
  }
  get educations(): FormArray<FormGroup> {
    return this.form.controls.educations;
  }
  get projects(): FormArray<FormGroup> {
    return this.form.controls.projects;
  }
  get certifications(): FormArray<FormGroup> {
    return this.form.controls.certifications;
  }

  constructor() {
    effect(() => this.load(this.value()));
  }

  private load(v: ProfileEditorValue): void {
    this.form.controls.profile.patchValue({ ...v.profile } as never, { emitEvent: false });
    this.form.controls.skills.setValue(v.skills);
    this.experiences.clear();
    v.experiences.forEach((e) => this.addExperience(e));
    this.educations.clear();
    v.educations.forEach((e) => this.addEducation(e));
    this.projects.clear();
    v.projects.forEach((p) => this.addProject(p));
    this.certifications.clear();
    v.certifications.forEach((c) => this.addCertification(c));
    this.form.markAsPristine();
    this.attempted = false;
    this.invalidCount.set(0);
  }

  addExperience(e?: ExperienceItem): void {
    this.experiences.push(
      this.fb.group({
        title: [e?.title ?? '', [Validators.required, Validators.maxLength(120)]],
        company: [e?.company ?? '', [Validators.required, Validators.maxLength(160)]],
        location: this.fb.control<string | null>(e?.location ?? null),
        startDate: this.fb.control<string | null>(e?.startDate ?? null, Validators.pattern(MONTH)),
        endDate: this.fb.control<string | null>(e?.endDate ?? null, Validators.pattern(MONTH)),
        isCurrent: e?.isCurrent ?? false,
        description: this.fb.control<string | null>(e?.description ?? null),
        responsibilities: (e?.responsibilities ?? []).join('\n'),
      }),
    );
  }

  addEducation(e?: EducationItem): void {
    this.educations.push(
      this.fb.group({
        institution: [e?.institution ?? '', [Validators.required, Validators.maxLength(160)]],
        degree: this.fb.control<string | null>(e?.degree ?? null),
        fieldOfStudy: this.fb.control<string | null>(e?.fieldOfStudy ?? null),
        startDate: this.fb.control<string | null>(e?.startDate ?? null, Validators.pattern(MONTH)),
        endDate: this.fb.control<string | null>(e?.endDate ?? null, Validators.pattern(MONTH)),
        grade: this.fb.control<string | null>(e?.grade ?? null),
      }),
    );
  }

  addProject(p?: ProjectItem): void {
    this.projects.push(
      this.fb.group({
        name: [p?.name ?? '', [Validators.required, Validators.maxLength(160)]],
        description: this.fb.control<string | null>(p?.description ?? null),
        technologies: this.fb.control<string[]>(p?.technologies ?? []),
        url: this.fb.control<string | null>(p?.url ?? null, Validators.pattern(/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?$/i)),
      }),
    );
  }

  addCertification(c?: CertificationItem): void {
    this.certifications.push(
      this.fb.group({
        name: [c?.name ?? '', [Validators.required, Validators.maxLength(200)]],
        issuer: this.fb.control<string | null>(c?.issuer ?? null),
        issuedAt: this.fb.control<string | null>(c?.issuedAt ?? null, Validators.pattern(MONTH)),
        credentialUrl: this.fb.control<string | null>(c?.credentialUrl ?? null, Validators.pattern(/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?$/i)),
      }),
    );
  }

  protected err(g: FormGroup, name: string): string | null {
    return fieldError(g.get(name), this.attempted);
  }

  protected rangeError(g: FormGroup): string | null {
    const v = g.getRawValue() as { startDate: string | null; endDate: string | null; isCurrent?: boolean };
    if (v.startDate && v.endDate && !v.isCurrent && v.endDate < v.startDate) return 'End date is before start date.';
    if (v.startDate && v.startDate > new Date().toISOString().slice(0, 7)) return 'Start date is in the future.';
    return null;
  }

  submit(): void {
    this.attempted = true;
    this.form.markAllAsTouched();
    const rangeIssues = [...this.experiences.controls, ...this.educations.controls].filter((g) => this.rangeError(g)).length;
    const invalid = countInvalid(this.form) + rangeIssues;
    this.invalidCount.set(invalid);
    if (invalid) return;

    const raw = this.form.getRawValue();
    const nul = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
    const update: CandidateProfileUpdate = {
      skills: raw.skills.map((name) => ({ name })),
      experiences: raw.experiences.map((e) => ({
        title: e['title'],
        company: e['company'],
        location: nul(e['location']),
        startDate: nul(e['startDate']),
        endDate: e['isCurrent'] ? null : nul(e['endDate']),
        isCurrent: !!e['isCurrent'],
        description: nul(e['description']),
        responsibilities: String(e['responsibilities'] ?? '')
          .split('\n')
          .map((l: string) => l.replace(/^[-•*]\s*/, '').trim())
          .filter(Boolean),
      })),
      educations: raw.educations.map((e) => ({ institution: e['institution'], degree: nul(e['degree']), fieldOfStudy: nul(e['fieldOfStudy']), startDate: nul(e['startDate']), endDate: nul(e['endDate']), grade: nul(e['grade']) })),
      projects: raw.projects.map((p) => ({ name: p['name'], description: nul(p['description']), technologies: p['technologies'], url: nul(p['url']) })),
      certifications: raw.certifications.map((c) => ({ name: c['name'], issuer: nul(c['issuer']), issuedAt: nul(c['issuedAt']), credentialUrl: nul(c['credentialUrl']) })),
    };
    if (this.showBasics()) {
      const p = raw.profile;
      update.profile = {
        fullName: p.fullName.trim(),
        phone: nul(p.phone),
        currentLocation: nul(p.currentLocation),
        currentDesignation: nul(p.currentDesignation),
        targetDesignation: nul(p.targetDesignation),
        currentCompany: nul(p.currentCompany),
        currentSalaryLpa: p.currentSalaryLpa,
        expectedSalaryLpa: p.expectedSalaryLpa,
        noticePeriodDays: p.noticePeriodDays,
        preferredWorkModes: p.preferredWorkModes,
        preferredLocations: p.preferredLocations,
        careerGoals: nul(p.careerGoals),
        // Leave unset when blank so the server derives it from dated roles.
        ...(p.totalExperienceMonths !== null ? { totalExperienceMonths: p.totalExperienceMonths } : {}),
      };
    }
    this.submitted.emit(update);
  }
}

function countInvalid(group: FormGroup | FormArray): number {
  let n = 0;
  for (const c of Object.values(group.controls)) {
    if (c instanceof FormGroup || c instanceof FormArray) n += countInvalid(c);
    else if (c.invalid) n++;
  }
  return n;
}
