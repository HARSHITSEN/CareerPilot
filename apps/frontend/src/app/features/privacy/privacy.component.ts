import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { AuditLogItem, SessionInfo } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { TableModule } from 'primeng/table';
import { AccountApi } from '../../core/api/api.services';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { RelativeTimePipe } from '../../shared/pipes/relative-time.pipe';

@Component({
  selector: 'cp-privacy',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, ButtonModule, DialogModule, InputTextModule, MessageModule, PasswordModule, TableModule, PageHeaderComponent, StatusPillComponent, RelativeTimePipe],
  template: `
    <cp-page-header title="Privacy & security" subtitle="Your sessions, a complete audit trail of account and automation actions, and control over your data." />

    <!-- Sessions -->
    <section class="cp-card mb-6" aria-labelledby="sess-title">
      <header class="border-b border-line px-5 py-4">
        <h2 id="sess-title" class="cp-section-title">Active sessions</h2>
        <p class="text-[12px] text-muted">Sign out devices you don't recognise.</p>
      </header>
      <ul class="divide-y divide-line">
        @for (s of sessions(); track s.id) {
          <li class="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div class="flex min-w-0 items-center gap-3">
              <i class="pi pi-desktop text-muted" aria-hidden="true"></i>
              <div class="min-w-0">
                <div class="flex items-center gap-2 text-[13px] font-medium">
                  <span class="truncate">{{ device(s.userAgent) }}</span>
                  @if (s.current) { <cp-status-pill tone="success">This device</cp-status-pill> }
                </div>
                <div class="text-[12px] text-faint">{{ s.ipAddress ?? 'unknown IP' }} · active {{ s.lastUsedAt | relativeTime }} · expires {{ s.expiresAt | date: 'd MMM y' }}</div>
              </div>
            </div>
            @if (!s.current) {
              <p-button label="Sign out" size="small" severity="secondary" [outlined]="true" (onClick)="revoke(s)" />
            }
          </li>
        } @empty {
          <li class="px-5 py-4"><div class="cp-shimmer h-8 w-full"></div></li>
        }
      </ul>
    </section>

    <!-- Audit log -->
    <section class="cp-card mb-6" aria-labelledby="audit-title">
      <header class="border-b border-line px-5 py-4">
        <h2 id="audit-title" class="cp-section-title">Audit trail</h2>
        <p class="text-[12px] text-muted">Action, time, source, result, approval and error details.</p>
      </header>
      <p-table [value]="audit()" [lazy]="true" [paginator]="true" [rows]="pageSize" [totalRecords]="auditTotal()" [loading]="auditLoading()" (onLazyLoad)="loadAudit(($any($event).first ?? 0) / pageSize + 1)" styleClass="cp-table" [tableStyle]="{ 'min-width': '44rem' }" [showCurrentPageReport]="true" currentPageReportTemplate="{first}–{last} of {totalRecords}">
        <ng-template #header>
          <tr><th>Time</th><th>Action</th><th>Source</th><th>Result</th><th>Details</th></tr>
        </ng-template>
        <ng-template #body let-row>
          <tr>
            <td class="whitespace-nowrap text-muted">{{ row.createdAt | date: 'd MMM, HH:mm:ss' }}</td>
            <td class="font-mono text-[12px]">{{ row.action }}</td>
            <td>{{ row.source }}</td>
            <td><cp-status-pill [tone]="row.result === 'SUCCESS' ? 'success' : row.result === 'BLOCKED' ? 'warning' : 'danger'">{{ row.result }}</cp-status-pill></td>
            <td class="max-w-xs truncate text-muted" [title]="row.errorDetails ?? ''">{{ row.errorDetails ?? row.approvalStatus ?? '—' }}</td>
          </tr>
        </ng-template>
        <ng-template #emptymessage>
          <tr><td colspan="5" class="py-8 text-center text-muted">No audit entries yet.</td></tr>
        </ng-template>
      </p-table>
    </section>

    <!-- Data -->
    <section class="grid gap-6 md:grid-cols-2">
      <div class="cp-card cp-card-pad">
        <h2 class="cp-section-title">Export your data</h2>
        <p class="mt-1 text-[12.5px] text-muted">Download everything CareerPilot stores about you as JSON. Password hashes and tokens are never included.</p>
        <p-button label="Download export" icon="pi pi-download" size="small" severity="secondary" [outlined]="true" styleClass="mt-4" [loading]="exporting()" (onClick)="exportData()" />
      </div>
      <div class="cp-card cp-card-pad border-danger/30">
        <h2 class="cp-section-title text-danger">Delete account</h2>
        <p class="mt-1 text-[12.5px] text-muted">Permanently deletes your account and every record linked to it. This cannot be undone.</p>
        <p-button label="Delete account…" icon="pi pi-trash" size="small" severity="danger" [outlined]="true" styleClass="mt-4" (onClick)="deleteOpen.set(true)" />
      </div>
    </section>

    <p-dialog header="Delete account permanently" [visible]="deleteOpen()" (visibleChange)="deleteOpen.set($event)" [modal]="true" [style]="{ width: '420px' }" [draggable]="false" [dismissableMask]="true">
      <p class="text-[13px] text-muted">Your profile, resumes, jobs, applications, emails, and automation history will be removed.</p>
      @if (deleteError()) {
        <p-message severity="error" styleClass="mt-3 w-full" [text]="deleteError()!" />
      }
      <div class="mt-4 flex flex-col gap-3">
        <label class="flex flex-col gap-1.5">
          <span class="cp-label">Password</span>
          <p-password [(ngModel)]="deletePassword" [feedback]="false" [toggleMask]="true" autocomplete="current-password" styleClass="w-full" inputStyleClass="w-full" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="cp-label">Type DELETE to confirm</span>
          <input pInputText [(ngModel)]="deleteConfirm" class="w-full" autocomplete="off" />
        </label>
      </div>
      <ng-template #footer>
        <p-button label="Cancel" severity="secondary" [text]="true" size="small" (onClick)="deleteOpen.set(false)" />
        <p-button label="Delete permanently" severity="danger" size="small" [disabled]="deleteConfirm !== 'DELETE' || !deletePassword" [loading]="deleting()" (onClick)="deleteAccount()" />
      </ng-template>
    </p-dialog>
  `,
})
export class PrivacyComponent implements OnInit {
  private readonly api = inject(AccountApi);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);

  protected readonly pageSize = 15;
  protected readonly sessions = signal<SessionInfo[]>([]);
  protected readonly audit = signal<AuditLogItem[]>([]);
  protected readonly auditTotal = signal(0);
  protected readonly auditLoading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);
  protected deletePassword = '';
  protected deleteConfirm = '';

  ngOnInit(): void {
    this.loadSessions();
  }

  loadSessions(): void {
    this.api.sessions().subscribe({ next: (s) => this.sessions.set(s), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  loadAudit(page: number): void {
    this.auditLoading.set(true);
    this.api.auditLogs(page, this.pageSize).subscribe({
      next: (r) => {
        this.audit.set(r.items);
        this.auditTotal.set(r.total);
        this.auditLoading.set(false);
      },
      error: (e: unknown) => {
        this.auditLoading.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  revoke(s: SessionInfo): void {
    this.confirm.confirm({
      header: 'Sign out this session?',
      message: `${this.device(s.userAgent)} will need to sign in again.`,
      acceptLabel: 'Sign out',
      rejectLabel: 'Cancel',
      acceptButtonProps: { size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () =>
        this.api.revokeSession(s.id).subscribe({
          next: () => {
            this.toast.add({ severity: 'success', summary: 'Session signed out' });
            this.loadSessions();
          },
          error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
        }),
    });
  }

  exportData(): void {
    this.exporting.set(true);
    this.api.exportData().subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `careerpilot-export-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.exporting.set(false);
      },
      error: (e: unknown) => {
        this.exporting.set(false);
        this.toast.add({ severity: 'error', summary: 'Export failed', detail: errorMessage(e) });
      },
    });
  }

  deleteAccount(): void {
    this.deleting.set(true);
    this.deleteError.set(null);
    this.api.deleteAccount(this.deletePassword).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.auth.clearSession();
        window.location.assign('/signup');
      },
      error: (e: unknown) => {
        this.deleting.set(false);
        this.deleteError.set(errorMessages(e).join(' '));
      },
    });
  }

  protected device(ua: string | null): string {
    if (!ua) return 'Unknown device';
    const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : '';
    return os ? `${browser} on ${os}` : browser;
  }
}
