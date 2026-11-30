import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { UserProfileInfo } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { AccountApi } from '../../core/api/api.services';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { ThemePreference, ThemeService } from '../../core/theme/theme.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { fieldError, matchControl, passwordStrength } from '../../shared/forms/validation';
import { FormFieldComponent } from '../auth/form-field.component';
import { LocalAiSettingsComponent } from './local-ai-settings.component';

const TIMEZONES = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone');
  } catch {
    return ['Asia/Kolkata', 'UTC'];
  }
})();

@Component({
  selector: 'cp-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormsModule, ButtonModule, InputTextModule, InputNumberModule, MessageModule, PasswordModule, SelectModule, SelectButtonModule, PageHeaderComponent, FormFieldComponent, LocalAiSettingsComponent],
  template: `
    <cp-page-header title="Settings" subtitle="Basic profile, appearance and password. Full career profile and resume arrive in Phase 2." />

    <div class="grid gap-6 xl:grid-cols-[1fr_360px]">
      <section class="cp-card" aria-labelledby="profile-title">
        <header class="border-b border-line px-5 py-4">
          <h2 id="profile-title" class="cp-section-title">Profile basics</h2>
          <p class="text-[12px] text-muted">Used as defaults for job search and applications.</p>
        </header>
        @if (loadError()) {
          <div class="p-5"><p-message severity="error" [text]="loadError()!" /></div>
        } @else if (!loaded()) {
          <div class="grid gap-4 p-5 sm:grid-cols-2">@for (n of [1, 2, 3, 4, 5, 6]; track n) { <div class="cp-shimmer h-14"></div> }</div>
        } @else {
          <form [formGroup]="profile" (ngSubmit)="saveProfile()" class="p-5" novalidate>
            <div class="grid gap-4 sm:grid-cols-2">
              <cp-field label="Full name" for="fullName" [error]="perr('fullName')">
                <input pInputText id="fullName" formControlName="fullName" autocomplete="name" class="w-full" />
              </cp-field>
              <cp-field label="Phone" for="phone" [error]="perr('phone')">
                <input pInputText id="phone" formControlName="phone" autocomplete="tel" class="w-full" placeholder="+91 98765 43210" />
              </cp-field>
              <cp-field label="Current designation" for="currentDesignation">
                <input pInputText id="currentDesignation" formControlName="currentDesignation" class="w-full" placeholder="Angular Developer" />
              </cp-field>
              <cp-field label="Target designation" for="targetDesignation" hint="Required before automation can start">
                <input pInputText id="targetDesignation" formControlName="targetDesignation" class="w-full" placeholder="Senior Angular Developer" />
              </cp-field>
              <cp-field label="Current company" for="currentCompany">
                <input pInputText id="currentCompany" formControlName="currentCompany" autocomplete="organization" class="w-full" />
              </cp-field>
              <cp-field label="Current location" for="currentLocation">
                <input pInputText id="currentLocation" formControlName="currentLocation" class="w-full" placeholder="Bengaluru" />
              </cp-field>
              <cp-field label="Total experience (months)" for="exp" [error]="perr('totalExperienceMonths')">
                <p-inputnumber inputId="exp" formControlName="totalExperienceMonths" [min]="0" [max]="720" styleClass="w-full" inputStyleClass="w-full" />
              </cp-field>
              <cp-field label="Notice period (days)" for="notice" [error]="perr('noticePeriodDays')">
                <p-inputnumber inputId="notice" formControlName="noticePeriodDays" [min]="0" [max]="365" styleClass="w-full" inputStyleClass="w-full" />
              </cp-field>
              <cp-field label="Timezone" for="tz" class="sm:col-span-2">
                <p-select inputId="tz" [options]="timezones" formControlName="timezone" [filter]="true" styleClass="w-full" appendTo="body" />
              </cp-field>
            </div>
            <div class="mt-5 flex justify-end gap-2 border-t border-line pt-4">
              <p-button label="Discard" severity="secondary" [text]="true" size="small" [disabled]="!profile.dirty" (onClick)="resetProfile()" />
              <p-button type="submit" label="Save profile" size="small" [loading]="savingProfile()" [disabled]="!profile.dirty" />
            </div>
          </form>
        }
      </section>

      <div class="flex flex-col gap-6">
        <section class="cp-card cp-card-pad" aria-labelledby="appearance-title">
          <h2 id="appearance-title" class="cp-section-title">Appearance</h2>
          <p class="mb-3 text-[12px] text-muted">Stored on this device.</p>
          <p-selectbutton [options]="themes" [ngModel]="theme.preference()" (ngModelChange)="setTheme($event)" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" ariaLabelledBy="appearance-title" />
        </section>

        <section class="cp-card" aria-labelledby="pw-title">
          <header class="border-b border-line px-5 py-4">
            <h2 id="pw-title" class="cp-section-title">Change password</h2>
            <p class="text-[12px] text-muted">Other sessions will be signed out.</p>
          </header>
          <form [formGroup]="password" (ngSubmit)="changePassword()" class="flex flex-col gap-4 p-5" novalidate>
            <cp-field label="Current password" for="cur" [error]="pwerr('current')">
              <p-password inputId="cur" formControlName="current" [feedback]="false" [toggleMask]="true" autocomplete="current-password" styleClass="w-full" inputStyleClass="w-full" />
            </cp-field>
            <cp-field label="New password" for="next" [error]="pwerr('next')">
              <p-password inputId="next" formControlName="next" [feedback]="false" [toggleMask]="true" autocomplete="new-password" styleClass="w-full" inputStyleClass="w-full" />
            </cp-field>
            <cp-field label="Confirm new password" for="confirm" [error]="pwerr('confirm')">
              <p-password inputId="confirm" formControlName="confirm" [feedback]="false" [toggleMask]="true" autocomplete="new-password" styleClass="w-full" inputStyleClass="w-full" />
            </cp-field>
            <p-button type="submit" label="Update password" size="small" [loading]="savingPassword()" styleClass="w-full" />
          </form>
        </section>
      </div>
    </div>

    <div class="mt-6"><cp-local-ai-settings /></div>
  `,
})
export class SettingsComponent implements OnInit {
  private readonly api = inject(AccountApi);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly theme = inject(ThemeService);

  protected readonly timezones = TIMEZONES;
  protected readonly themes: { label: string; value: ThemePreference }[] = [
    { label: 'Light', value: 'light' },
    { label: 'Dark', value: 'dark' },
    { label: 'System', value: 'system' },
  ];
  protected readonly loaded = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly savingProfile = signal(false);
  protected readonly savingPassword = signal(false);
  protected readonly pwSubmitted = signal(false);
  private original: UserProfileInfo | null = null;

  protected readonly profile = this.fb.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    phone: this.fb.control<string | null>(null, Validators.pattern(/^\+?[0-9 ()-]{7,20}$/)),
    currentDesignation: this.fb.control<string | null>(null),
    targetDesignation: this.fb.control<string | null>(null),
    currentCompany: this.fb.control<string | null>(null),
    currentLocation: this.fb.control<string | null>(null),
    totalExperienceMonths: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(720)]),
    noticePeriodDays: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(365)]),
    timezone: 'Asia/Kolkata',
  });

  protected readonly password = this.fb.group({
    current: ['', Validators.required],
    next: ['', [Validators.required, passwordStrength]],
    confirm: ['', [Validators.required, matchControl('next')]],
  });

  ngOnInit(): void {
    this.api.profile().subscribe({
      next: (p) => {
        this.original = p;
        this.profile.reset(p);
        this.loaded.set(true);
      },
      error: (e: unknown) => this.loadError.set(errorMessage(e, 'Could not load profile.')),
    });
  }

  protected perr(n: keyof typeof this.profile.controls): string | null {
    return fieldError(this.profile.controls[n], false);
  }
  protected pwerr(n: 'current' | 'next' | 'confirm'): string | null {
    return fieldError(this.password.controls[n], this.pwSubmitted());
  }

  setTheme(v: ThemePreference): void {
    this.theme.set(v);
  }

  resetProfile(): void {
    if (this.original) this.profile.reset(this.original);
  }

  saveProfile(): void {
    if (this.profile.invalid) {
      this.profile.markAllAsTouched();
      return;
    }
    this.savingProfile.set(true);
    this.api.updateProfile(this.profile.getRawValue()).subscribe({
      next: (p) => {
        this.original = p;
        this.profile.reset(p);
        this.auth.updateLocalUser({ fullName: p.fullName });
        this.savingProfile.set(false);
        this.toast.add({ severity: 'success', summary: 'Profile saved' });
      },
      error: (e: unknown) => {
        this.savingProfile.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save profile', detail: errorMessages(e).join(' ') });
      },
    });
  }

  changePassword(): void {
    this.pwSubmitted.set(true);
    this.password.controls.confirm.updateValueAndValidity();
    if (this.password.invalid) return;
    const { current, next } = this.password.getRawValue();
    this.savingPassword.set(true);
    this.api.changePassword(current, next).subscribe({
      next: () => {
        this.savingPassword.set(false);
        this.password.reset();
        this.pwSubmitted.set(false);
        this.toast.add({ severity: 'success', summary: 'Password updated', detail: 'Other sessions were signed out.' });
      },
      error: (e: unknown) => {
        this.savingPassword.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not update password', detail: errorMessages(e).join(' ') });
      },
    });
  }
}
