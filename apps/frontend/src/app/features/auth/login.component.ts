import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessages } from '../../core/http/api-error';
import { fieldError } from '../../shared/forms/validation';
import { FormFieldComponent } from './form-field.component';

@Component({
  selector: 'cp-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, PasswordModule, MessageModule, FormFieldComponent],
  template: `
    <h1 class="text-[22px] font-semibold tracking-[-0.02em]">Sign in</h1>
    <p class="mt-1 text-[13px] text-muted">Welcome back to your career workspace.</p>

    @if (reason() === 'expired') {
      <p-message severity="info" styleClass="mt-5 w-full" text="Your session ended. Please sign in again." />
    }
    @if (errors().length) {
      <p-message severity="error" styleClass="mt-5 w-full">
        <div>@for (e of errors(); track e) { <div>{{ e }}</div> }</div>
      </p-message>
    }

    <form [formGroup]="form" (ngSubmit)="submit()" class="mt-6 flex flex-col gap-4" novalidate>
      <cp-field label="Email" for="email" [error]="err('email')">
        <input pInputText id="email" type="email" formControlName="email" autocomplete="email" class="w-full" [attr.aria-invalid]="!!err('email')" aria-describedby="email-error" />
      </cp-field>
      <cp-field label="Password" for="password" [error]="err('password')">
        <a fieldAction routerLink="/forgot-password" class="text-[12px] text-accent hover:underline">Forgot password?</a>
        <p-password inputId="password" formControlName="password" [feedback]="false" [toggleMask]="true" autocomplete="current-password" styleClass="w-full" inputStyleClass="w-full" />
      </cp-field>
      <p-button type="submit" label="Sign in" [loading]="busy()" styleClass="w-full mt-1" />
    </form>

    @if (signupAllowed()) {
      <p class="mt-6 text-center text-[13px] text-muted">New here? <a routerLink="/signup" class="font-medium text-accent hover:underline">Create your account</a></p>
    }
  `,
})
export class LoginComponent implements OnInit {
  /** Bound from query params via withComponentInputBinding */
  readonly returnUrl = input<string>();
  readonly reason = input<string>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly busy = signal(false);
  protected readonly errors = signal<string[]>([]);
  protected readonly submitted = signal(false);
  protected readonly signupAllowed = signal(false);

  ngOnInit(): void {
    this.auth.registration().subscribe({ next: (r) => this.signupAllowed.set(r.signupAllowed), error: () => undefined });
  }

  protected err(name: 'email' | 'password'): string | null {
    return fieldError(this.form.controls[name], this.submitted());
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    this.errors.set([]);
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.login(email, password);
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
    } catch (e) {
      this.errors.set(errorMessages(e));
    } finally {
      this.busy.set(false);
    }
  }
}

/** Only allow in-app relative paths to prevent open redirects. */
export function safeReturnUrl(url: string | undefined): string {
  return url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\') ? url : '/dashboard';
}
