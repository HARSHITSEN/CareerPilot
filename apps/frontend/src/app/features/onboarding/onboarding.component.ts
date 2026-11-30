import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import type { ResumeDetail, WorkMode } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { firstValueFrom } from 'rxjs';
import { ProfileApi } from '../../core/api/profile.api';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessages } from '../../core/http/api-error';
import { ThemeService } from '../../core/theme/theme.service';
import { ChipInputComponent } from '../../shared/forms/chip-input.component';
import { fieldError } from '../../shared/forms/validation';
import { PreferencesFormComponent } from '../profile/preferences-form.component';
import { ResumeReviewComponent } from '../resumes/resume-review.component';
import { ResumeUploadComponent } from '../resumes/resume-upload.component';

type Step = 'basics' | 'resume' | 'review' | 'preferences' | 'done';
/** Resume first: everything is filled automatically. 'basics' is the manual alternative to upload + review. */
const STEPS: { key: Step; label: string }[] = [
  { key: 'resume', label: 'Resume' },
  { key: 'review', label: 'Check details' },
  { key: 'preferences', label: 'Preferences' },
  { key: 'done', label: 'Done' },
];

@Component({
  selector: 'cp-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, InputNumberModule, InputTextModule, MessageModule, MultiSelectModule, ChipInputComponent, ResumeUploadComponent, ResumeReviewComponent, PreferencesFormComponent],
  template: `
    <div class="min-h-dvh bg-canvas">
      <header class="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div class="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
          <div class="flex items-center gap-2.5">
            <span class="grid size-7 place-items-center rounded-lg bg-accent text-white" aria-hidden="true"><svg viewBox="0 0 32 32" class="size-4"><path d="M9 21.5 16 8l7 13.5-7-3.2z" fill="currentColor" /></svg></span>
            <span class="text-[14px] font-semibold">Set up CareerPilot</span>
          </div>
          <div class="flex items-center gap-1">
            <button type="button" class="grid size-8 place-items-center rounded-md text-muted hover:bg-surface-hover" (click)="theme.toggle()" [attr.aria-label]="theme.isDark() ? 'Switch to light theme' : 'Switch to dark theme'"><i class="pi" [class.pi-sun]="theme.isDark()" [class.pi-moon]="!theme.isDark()" aria-hidden="true"></i></button>
            @if (step() !== 'done') { <p-button label="Skip for now" size="small" severity="secondary" [text]="true" (onClick)="skip()" /> }
          </div>
        </div>
        <ol class="mx-auto flex max-w-5xl gap-1 px-4 pb-3" aria-label="Setup progress">
          @for (s of steps; track s.key; let i = $index) {
            <li class="flex-1">
              <div class="h-1 rounded-full" [class]="i <= stepIndex() ? 'bg-accent' : 'bg-line'"></div>
              <div class="mt-1.5 hidden text-[11.5px] sm:block" [class]="i === stepIndex() ? 'font-medium text-ink' : 'text-faint'" [attr.aria-current]="i === stepIndex() ? 'step' : null">{{ i + 1 }}. {{ s.label }}</div>
            </li>
          }
        </ol>
      </header>

      <main class="mx-auto max-w-5xl px-4 py-8">
        @switch (step()) {
          @case ('basics') {
            <div class="cp-enter mx-auto max-w-2xl">
              <div class="mb-2"><p-button label="Back to resume upload" icon="pi pi-arrow-left" size="small" severity="secondary" [text]="true" (onClick)="step.set('resume')" /></div>
              <h1 class="text-[22px] font-semibold tracking-[-0.02em]">Tell us about your career</h1>
              <p class="mt-1 text-[13px] text-muted">Only the name is required - everything else can be completed later, or filled from a resume any time.</p>
              <form [formGroup]="basics" (ngSubmit)="saveBasics()" class="cp-card mt-6 grid gap-4 p-5 sm:grid-cols-2" novalidate>
                <label class="flex flex-col gap-1.5 sm:col-span-2"><span class="cp-label">Full name *</span><input pInputText formControlName="fullName" autocomplete="name" />@if (nameError()) { <small class="text-[12px] text-danger">{{ nameError() }}</small> }</label>
                <label class="flex flex-col gap-1.5"><span class="cp-label">Phone</span><input pInputText formControlName="phone" autocomplete="tel" placeholder="+91 98765 43210" /></label>
                <label class="flex flex-col gap-1.5"><span class="cp-label">Current location</span><input pInputText formControlName="currentLocation" placeholder="Bengaluru" /></label>
                <label class="flex flex-col gap-1.5"><span class="cp-label">Current designation</span><input pInputText formControlName="currentDesignation" placeholder="Angular Developer" /></label>
                <label class="flex flex-col gap-1.5"><span class="cp-label">Target designation</span><input pInputText formControlName="targetDesignation" placeholder="Senior Angular Developer" /></label>
                <label class="flex flex-col gap-1.5"><span class="cp-label">Current company</span><input pInputText formControlName="currentCompany" /></label>
                <label class="flex flex-col gap-1.5"><span class="cp-label">Notice period (days)</span><p-inputnumber formControlName="noticePeriodDays" [min]="0" [max]="365" styleClass="w-full" inputStyleClass="w-full" /></label>
                <label class="flex flex-col gap-1.5"><span class="cp-label">Current salary (LPA)</span><p-inputnumber formControlName="currentSalaryLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
                <label class="flex flex-col gap-1.5"><span class="cp-label">Expected salary (LPA)</span><p-inputnumber formControlName="expectedSalaryLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
                <div class="flex flex-col gap-1.5"><span class="cp-label" id="ob-wm">Preferred work modes</span><p-multiselect [options]="workModes" formControlName="preferredWorkModes" optionLabel="label" optionValue="value" display="chip" placeholder="Any" [showToggleAll]="false" styleClass="w-full" ariaLabelledBy="ob-wm" /></div>
                <div class="flex flex-col gap-1.5"><span class="cp-label">Preferred locations</span><cp-chip-input formControlName="preferredLocations" placeholder="Add a city" ariaLabel="Preferred locations" /></div>
                <div class="flex justify-end sm:col-span-2"><p-button type="submit" label="Continue" icon="pi pi-arrow-right" iconPos="right" [loading]="busy()" /></div>
              </form>
            </div>
          }
          @case ('resume') {
            <div class="cp-enter mx-auto max-w-xl">
              <h1 class="text-[22px] font-semibold tracking-[-0.02em]">Start with your resume</h1>
              <p class="mt-1 text-[13px] text-muted">We'll read it on this computer and fill in your whole profile automatically - name, contact details, current role, experience, skills, education, projects and certifications. You can check everything next.</p>
              <div class="cp-card mt-6 p-5"><cp-resume-upload (uploaded)="onUploaded($event)" /></div>
              @if (uploadFailed()) { <p-message severity="warn" styleClass="mt-4 w-full" [text]="uploadFailed()!" /> }
              <div class="mt-6 flex justify-between">
                <p-button label="I don't have a resume - enter details manually" icon="pi pi-pencil" severity="secondary" [text]="true" (onClick)="step.set('basics')" />
              </div>
            </div>
          }
          @case ('review') {
            <div class="cp-enter">
              <h1 class="text-[22px] font-semibold tracking-[-0.02em]">Your profile is filled in</h1>
              <p class="mb-6 mt-1 text-[13px] text-muted">Everything below was taken from your resume and already saved. Correct anything that's wrong, then continue.</p>
              <cp-resume-review [id]="resumeId()!" [embedded]="true" (saved)="step.set('preferences')" />
            </div>
          }
          @case ('preferences') {
            <div class="cp-enter">
              <h1 class="text-[22px] font-semibold tracking-[-0.02em]">What jobs should we look for?</h1>
              <p class="mb-6 mt-1 text-[13px] text-muted">These become your default search filters. You can fine-tune match weights later in your profile.</p>
              <cp-preferences-form [showWeights]="false" submitLabel="Save & continue" (saved)="step.set('done')" />
              <div class="mt-4 flex justify-start"><p-button label="Skip this step" severity="secondary" [text]="true" (onClick)="step.set('done')" /></div>
            </div>
          }
          @case ('done') {
            <div class="cp-enter mx-auto max-w-md py-10 text-center">
              <div class="mx-auto grid size-14 place-items-center rounded-full bg-success-soft text-success" aria-hidden="true"><i class="pi pi-check text-[20px]"></i></div>
              <h1 class="mt-5 text-[22px] font-semibold tracking-[-0.02em]">You're all set</h1>
              <p class="mt-2 text-[13px] text-muted">Your profile is ready. Job discovery and AI matching are being built next - the dashboard shows what's still pending.</p>
              <p-button label="Go to dashboard" icon="pi pi-arrow-right" iconPos="right" styleClass="mt-6" [loading]="busy()" (onClick)="finish()" />
            </div>
          }
        }
      </main>
    </div>
  `,
})
export class OnboardingComponent implements OnInit {
  private readonly api = inject(ProfileApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(MessageService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly theme = inject(ThemeService);

  protected readonly steps = STEPS;
  protected readonly step = signal<Step>('resume');
  protected readonly busy = signal(false);
  protected readonly resumeId = signal<string | null>(null);
  protected readonly uploadFailed = signal<string | null>(null);
  protected readonly workModes: { label: string; value: WorkMode }[] = [
    { label: 'Remote', value: 'REMOTE' },
    { label: 'Hybrid', value: 'HYBRID' },
    { label: 'On-site', value: 'ONSITE' },
  ];
  private submitted = false;

  protected readonly basics = this.fb.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    phone: this.fb.control<string | null>(null),
    currentLocation: this.fb.control<string | null>(null),
    currentDesignation: this.fb.control<string | null>(null),
    targetDesignation: this.fb.control<string | null>(null),
    currentCompany: this.fb.control<string | null>(null),
    noticePeriodDays: this.fb.control<number | null>(null),
    currentSalaryLpa: this.fb.control<number | null>(null),
    expectedSalaryLpa: this.fb.control<number | null>(null),
    preferredWorkModes: this.fb.control<WorkMode[]>([]),
    preferredLocations: this.fb.control<string[]>([]),
  });

  protected stepIndex(): number {
    const key = this.step() === 'basics' ? 'review' : this.step();
    return STEPS.findIndex((s) => s.key === key);
  }

  protected nameError(): string | null {
    return fieldError(this.basics.controls.fullName, this.submitted);
  }

  ngOnInit(): void {
    this.api.get().subscribe({ next: (d) => this.basics.patchValue(d.profile), error: () => undefined });
  }

  async saveBasics(): Promise<void> {
    this.submitted = true;
    this.basics.markAllAsTouched();
    if (this.basics.invalid) return;
    const raw = this.basics.getRawValue();
    const clean = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]));
    this.busy.set(true);
    try {
      const d = await firstValueFrom(this.api.save({ profile: { ...clean, fullName: raw.fullName.trim() } }));
      this.auth.updateLocalUser({ fullName: d.profile.fullName });
      this.step.set('preferences');
    } catch (e) {
      this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join(' ') });
    } finally {
      this.busy.set(false);
    }
  }

  onUploaded(r: ResumeDetail): void {
    if (r.parseStatus === 'PARSED') {
      this.uploadFailed.set(null);
      this.resumeId.set(r.id);
      this.step.set('review');
    } else {
      this.uploadFailed.set(`${r.parseError ?? 'The resume could not be read.'} You can try another file or continue and add details manually.`);
    }
  }

  skip(): void {
    this.auth.deferOnboarding();
    void this.router.navigateByUrl('/dashboard');
  }

  async finish(): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.completeOnboarding());
      this.auth.updateLocalUser({ onboardingCompleted: true });
      await this.router.navigateByUrl('/dashboard');
    } catch (e) {
      this.toast.add({ severity: 'error', summary: 'Could not finish setup', detail: errorMessages(e).join(' ') });
    } finally {
      this.busy.set(false);
    }
  }
}
