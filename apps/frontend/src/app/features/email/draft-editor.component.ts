import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { EmailMessageInfo } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { EmailApi, mailtoLink } from '../../core/api/email.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';

/** Edit an unsent email and send it only after explicit confirmation. */
@Component({
  selector: 'cp-draft-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ButtonModule, InputTextModule, TextareaModule],
  template: `
    @let d = draft();
    <div class="flex flex-col gap-2.5">
      @if (d.applicationLabel) { <div class="text-[12px] text-muted">For: {{ d.applicationLabel }}</div> }
      <label class="flex flex-col gap-1"><span class="cp-label">To</span>
        <input pInputText [(ngModel)]="to" placeholder="recruiter@company.com (comma-separate several)" [attr.aria-label]="'To for ' + d.subject" />
      </label>
      <label class="flex flex-col gap-1"><span class="cp-label">Subject</span>
        <input pInputText [(ngModel)]="subject" maxlength="300" [attr.aria-label]="'Subject for ' + d.subject" />
      </label>
      <label class="flex flex-col gap-1"><span class="cp-label">Message</span>
        <textarea pTextarea [(ngModel)]="body" rows="9" maxlength="20000" [attr.aria-label]="'Message for ' + d.subject"></textarea>
      </label>
      @if (hasPlaceholder()) { <p class="text-[12px] text-warning">Fill in or remove the remaining {{ '{{' }}placeholders{{ '}}' }} before sending.</p> }
      @if (d.status === 'FAILED') { <p class="text-[12px] text-danger">The last send attempt failed. Check the connection and try again.</p> }
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p-button label="Delete" icon="pi pi-trash" size="small" severity="danger" [text]="true" (onClick)="remove()" />
        <div class="flex flex-wrap gap-2">
          <p-button label="Save" size="small" severity="secondary" [outlined]="true" [loading]="busy() === 'save'" (onClick)="save()" />
          @if (connected()) {
            <p-button label="Send via Gmail" icon="pi pi-send" size="small" [loading]="busy() === 'send'" [disabled]="hasPlaceholder() || !to.trim()" (onClick)="confirmSend()" />
          } @else {
            <a [href]="mailto()" class="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-line px-3 text-[12.5px] font-medium hover:bg-surface-hover"><i class="pi pi-external-link text-[10px]" aria-hidden="true"></i>Open in mail app</a>
            <p-button label="Mark as sent" size="small" [loading]="busy() === 'mark'" (onClick)="markSent()" />
          }
        </div>
      </div>
    </div>
  `,
})
export class DraftEditorComponent {
  readonly draft = input.required<EmailMessageInfo>();
  readonly connected = input(false);
  readonly changed = output<EmailMessageInfo>();
  readonly removed = output<string>();

  private readonly api = inject(EmailApi);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);
  protected readonly busy = signal<string | null>(null);
  protected to = '';
  protected subject = '';
  protected body = '';

  constructor() {
    effect(() => {
      const d = this.draft();
      this.to = d.toAddresses.join(', ');
      this.subject = d.subject;
      this.body = d.bodyText ?? '';
    });
  }

  protected hasPlaceholder(): boolean {
    return /\{\{\s*\w+\s*\}\}/.test(this.subject + this.body);
  }

  protected mailto(): string {
    return mailtoLink({ toAddresses: this.recipients(), subject: this.subject, bodyText: this.body });
  }

  private recipients(): string[] {
    return this.to
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  private patch() {
    return this.api.updateDraft(this.draft().id, { to: this.recipients(), subject: this.subject, body: this.body });
  }

  save(after?: (d: EmailMessageInfo) => void): void {
    this.busy.set(after ? this.busy() : 'save');
    this.patch().subscribe({
      next: (d) => {
        if (!after) {
          this.busy.set(null);
          this.toast.add({ severity: 'success', summary: 'Draft saved' });
        }
        this.changed.emit(d);
        after?.(d);
      },
      error: (e: unknown) => {
        this.busy.set(null);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join(' ') });
      },
    });
  }

  confirmSend(): void {
    this.confirm.confirm({
      header: 'Send this email?',
      message: `It will be sent from your Gmail to ${this.recipients().join(', ')} with the subject "${this.subject}". This cannot be undone.`,
      icon: 'pi pi-send',
      acceptLabel: 'Send now',
      rejectLabel: 'Cancel',
      acceptButtonProps: { size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () => {
        this.busy.set('send');
        this.save(() =>
          this.api.send(this.draft().id).subscribe({
            next: (d) => {
              this.busy.set(null);
              this.toast.add({ severity: 'success', summary: 'Email sent' });
              this.changed.emit(d);
            },
            error: (e: unknown) => {
              this.busy.set(null);
              this.toast.add({ severity: 'error', summary: 'Not sent', detail: errorMessage(e), life: 8000 });
            },
          }),
        );
      },
    });
  }

  markSent(): void {
    this.busy.set('mark');
    this.save(() =>
      this.api.markSent(this.draft().id).subscribe({
        next: (d) => {
          this.busy.set(null);
          this.toast.add({ severity: 'success', summary: 'Marked as sent' });
          this.changed.emit(d);
        },
        error: (e: unknown) => {
          this.busy.set(null);
          this.toast.add({ severity: 'error', summary: errorMessage(e) });
        },
      }),
    );
  }

  remove(): void {
    if (!confirm('Delete this draft?')) return;
    this.api.deleteDraft(this.draft().id).subscribe({ next: () => this.removed.emit(this.draft().id), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }
}
