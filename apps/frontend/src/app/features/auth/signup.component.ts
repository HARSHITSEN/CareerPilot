import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessages } from '../../core/http/api-error';
import { fieldError, passwordStrength } from '../../shared/forms/validation';
import { FormFieldComponent } from './form-field.component';

@Component({
  selector: 'cp-signup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, PasswordModule, MessageModule, FormFieldComponent],
  template: `
    <h1 class="text-[22px] font-semibold tracking-[-0.02em]">Create your account</h1>
    <p class="mt-1 text-[13px] text-muted">Set up your local CareerPilot workspace.</p>

    @if (allowed() === false) {
      <p-message severity="warn" styleClass="mt-5 w-full">
        This is a single-user installation and an account already exists.
      </p-message>
      <p-button label="Go to sign in" routerLink="/login" styleClass="w-full mt-5" />
    } @else {
      @if (errors().length) {
        <p-message severity="error" styleClass="mt-5 w-full">
          <div>@for (e of errors(); track e) { <div>{{ e }}</div> }</div>
        </p-message>
      }
      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-6 flex flex-col gap-4" novalidate>
        <cp-field label="Full name" for="fullName" [error]="err('fullName')">
          <input pInputText id="fullName" formControlName="fullName" autocomplete="name" class="w-full" />
        </cp-field>
        <cp-field label="Email" for="email" [error]="err('email')">
          <input pInputText id="email" type="email" formControlName="email" autocomplete="email" class="w-full" />
        </cp-field>
        <cp-field label="Password" for="password" [error]="err('password')" hint="10+ characters with a letter and a number">
          <p-password inputId="password" formControlName="password" [feedback]="false" [toggleMask]="true" autocomplete="new-password" styleClass="w-full" inputStyleClass="w-full" />
        </cp-field>
        <p-button type="submit" label="Create account" [loading]="busy()" styleClass="w-full mt-1" />
      </form>
      <p class="mt-5 text-[12px] leading-relaxed text-faint">Passwords are hashed with Argon2id. Your data is stored in your local PostgreSQL database.</p>
      <p class="mt-4 text-center text-[13px] text-muted">Already have an account? <a routerLink="/login" class="font-medium text-accent hover:underline">Sign in</a></p>
    }
  `,
})
export class SignupComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly form = inject(NonNullableFormBuilder).group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, passwordStrength]],
  });
  protected readonly busy = signal(false);
  protected readonly errors = signal<string[]>([]);
  protected readonly submitted = signal(false);
  protected readonly allowed = signal<boolean | null>(null);

  ngOnInit(): void {
    this.auth.registration().subscribe({ next: (r) => this.allowed.set(r.signupAllowed), error: () => this.allowed.set(null) });
  }

  protected err(name: 'fullName' | 'email' | 'password'): string | null {
    return fieldError(this.form.controls[name], this.submitted());
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    this.errors.set([]);
    try {
      await this.auth.signup(this.form.getRawValue());
      await this.router.navigateByUrl('/onboarding');
    } catch (e) {
      this.errors.set(errorMessages(e));
    } finally {
      this.busy.set(false);
    }
  }
}
