import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessages } from '../../core/http/api-error';
import { fieldError } from '../../shared/forms/validation';
import { FormFieldComponent } from './form-field.component';

@Component({
  selector: 'cp-forgot-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, MessageModule, FormFieldComponent],
  template: `
    <h1 class="text-[22px] font-semibold tracking-[-0.02em]">Reset password</h1>
    <p class="mt-1 text-[13px] text-muted">Enter your account email to generate a reset link.</p>

    @if (done()) {
      <p-message severity="success" styleClass="mt-5 w-full">
        <div>
          <div class="font-medium">Reset link generated</div>
          <div class="mt-1 text-[12.5px]">
            Email delivery is not connected yet (Gmail arrives in Phase 7). For this local install, the link is printed in the
            <strong>backend console window</strong>. It is valid for 30 minutes.
          </div>
        </div>
      </p-message>
    } @else {
      @if (errors().length) {
        <p-message severity="error" styleClass="mt-5 w-full" [text]="errors().join(' ')" />
      }
      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-6 flex flex-col gap-4" novalidate>
        <cp-field label="Email" for="email" [error]="err()">
          <input pInputText id="email" type="email" formControlName="email" autocomplete="email" class="w-full" />
        </cp-field>
        <p-button type="submit" label="Generate reset link" [loading]="busy()" styleClass="w-full" />
      </form>
    }
    <p class="mt-6 text-center text-[13px] text-muted"><a routerLink="/login" class="font-medium text-accent hover:underline">Back to sign in</a></p>
  `,
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);
  protected readonly form = inject(NonNullableFormBuilder).group({ email: ['', [Validators.required, Validators.email]] });
  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly submitted = signal(false);
  protected readonly errors = signal<string[]>([]);

  protected err(): string | null {
    return fieldError(this.form.controls.email, this.submitted());
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    this.errors.set([]);
    try {
      await this.auth.requestPasswordReset(this.form.getRawValue().email);
      this.done.set(true);
    } catch (e) {
      this.errors.set(errorMessages(e));
    } finally {
      this.busy.set(false);
    }
  }
}
