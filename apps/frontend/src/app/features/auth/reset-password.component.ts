import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessages } from '../../core/http/api-error';
import { fieldError, matchControl, passwordStrength } from '../../shared/forms/validation';
import { FormFieldComponent } from './form-field.component';

@Component({
  selector: 'cp-reset-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, PasswordModule, MessageModule, FormFieldComponent],
  template: `
    <h1 class="text-[22px] font-semibold tracking-[-0.02em]">Choose a new password</h1>
    @if (!token()) {
      <p-message severity="error" styleClass="mt-5 w-full" text="This reset link is missing its token. Request a new link." />
      <p-button label="Request a new link" routerLink="/forgot-password" styleClass="w-full mt-5" />
    } @else if (done()) {
      <p-message severity="success" styleClass="mt-5 w-full" text="Password updated. All sessions were signed out." />
      <p-button label="Sign in" routerLink="/login" styleClass="w-full mt-5" />
    } @else {
      <p class="mt-1 text-[13px] text-muted">All existing sessions will be signed out.</p>
      @if (errors().length) {
        <p-message severity="error" styleClass="mt-5 w-full" [text]="errors().join(' ')" />
      }
      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-6 flex flex-col gap-4" novalidate>
        <cp-field label="New password" for="password" [error]="err('password')" hint="10+ characters with a letter and a number">
          <p-password inputId="password" formControlName="password" [feedback]="false" [toggleMask]="true" autocomplete="new-password" styleClass="w-full" inputStyleClass="w-full" />
        </cp-field>
        <cp-field label="Confirm password" for="confirm" [error]="err('confirm')">
          <p-password inputId="confirm" formControlName="confirm" [feedback]="false" [toggleMask]="true" autocomplete="new-password" styleClass="w-full" inputStyleClass="w-full" />
        </cp-field>
        <p-button type="submit" label="Update password" [loading]="busy()" styleClass="w-full" />
      </form>
    }
  `,
})
export class ResetPasswordComponent {
  readonly token = input<string>();
  private readonly auth = inject(AuthService);
  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', [Validators.required, passwordStrength]],
    confirm: ['', [Validators.required, matchControl('password')]],
  });
  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly submitted = signal(false);
  protected readonly errors = signal<string[]>([]);

  protected err(n: 'password' | 'confirm'): string | null {
    return fieldError(this.form.controls[n], this.submitted());
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    this.form.controls.confirm.updateValueAndValidity();
    if (this.form.invalid || this.busy() || !this.token()) return;
    this.busy.set(true);
    this.errors.set([]);
    try {
      await this.auth.confirmPasswordReset(this.token()!, this.form.getRawValue().password);
      this.done.set(true);
    } catch (e) {
      this.errors.set(errorMessages(e));
    } finally {
      this.busy.set(false);
    }
  }
}
