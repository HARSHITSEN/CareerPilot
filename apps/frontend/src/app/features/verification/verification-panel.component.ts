import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { JobVerificationInfo, VerificationStatus } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { IntelligenceApi, RISK_META, STATUS_META } from '../../core/api/intelligence.api';
import { errorMessages } from '../../core/http/api-error';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

/** Evidence-first verification view with re-check and a confirmed manual override. */
@Component({
  selector: 'cp-verification-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, ButtonModule, CheckboxModule, DialogModule, MessageModule, SelectModule, TextareaModule, StatusPillComponent],
  template: `
    @let v = verification();
    <div class="flex flex-wrap items-center gap-2">
      <cp-status-pill [tone]="status(v.status).tone">{{ status(v.status).label }}</cp-status-pill>
      <cp-status-pill [tone]="risk(v.scamRisk).tone">{{ risk(v.scamRisk).label }}</cp-status-pill>
      <span class="text-[12px] text-muted">Confidence {{ v.confidence }}%</span>
      @if (v.overriddenByUser) { <cp-status-pill tone="info">Set by you</cp-status-pill> }
      <span class="ml-auto text-[11.5px] text-faint">Checked {{ v.checkedAt | date: 'd MMM, HH:mm' }}</span>
    </div>
    <div class="mt-2 text-[12.5px]" [class.text-success]="v.safeToAutoApply" [class.text-muted]="!v.safeToAutoApply">
      <i class="pi mr-1 text-[11px]" [class.pi-check-circle]="v.safeToAutoApply" [class.pi-lock]="!v.safeToAutoApply" aria-hidden="true"></i>
      {{ v.safeToAutoApply ? 'Automation may prepare applications for this job.' : 'Automation will not apply to this job without your review.' }}
    </div>

    @if (v.reasons.length) {
      <ul class="mt-3 space-y-1 text-[12.5px] text-ink-2">@for (r of v.reasons; track r) { <li>• {{ r }}</li> }</ul>
    }

    @if (v.scamSignals.length) {
      <h3 class="cp-label mb-1.5 mt-4">Scam signals</h3>
      <ul class="space-y-2">
        @for (s of v.scamSignals; track s.key) {
          <li class="rounded-md border border-line p-2.5 text-[12.5px]" [class.border-danger]="s.severity === 'critical' || s.severity === 'high'">
            <div class="font-medium" [class.text-danger]="s.severity === 'critical' || s.severity === 'high'">{{ s.label }} <span class="font-normal text-faint">({{ s.severity }})</span></div>
            @if (s.excerpt) { <div class="mt-0.5 font-mono text-[11.5px] text-muted">"…{{ s.excerpt }}…"</div> }
          </li>
        }
      </ul>
    }

    <h3 class="cp-label mb-1.5 mt-4">Evidence</h3>
    <ul class="divide-y divide-line rounded-lg border border-line">
      @for (e of v.evidence; track e.check + e.label) {
        <li class="flex gap-2.5 px-3 py-2 text-[12.5px]">
          <i class="pi mt-0.5 text-[12px]" [class]="e.result === 'pass' ? 'pi-check-circle text-success' : e.result === 'fail' ? 'pi-times-circle text-danger' : e.result === 'warn' ? 'pi-exclamation-circle text-warning' : 'pi-question-circle text-faint'" aria-hidden="true"></i>
          <div class="min-w-0"><span class="font-medium">{{ e.label }}</span><span class="sr-only">: {{ e.result }}</span>
            <div class="text-muted">{{ e.detail }} @if (e.sourceUrl) { <a [href]="e.sourceUrl" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">source ↗</a> }</div>
          </div>
        </li>
      }
    </ul>

    <div class="mt-4 flex flex-wrap justify-end gap-2">
      <p-button label="Override…" icon="pi pi-user-edit" size="small" severity="secondary" [text]="true" (onClick)="open = true" />
      <p-button label="Re-check" icon="pi pi-refresh" size="small" severity="secondary" [outlined]="true" [loading]="checking()" (onClick)="recheck()" />
    </div>

    <p-dialog header="Override verification" [(visible)]="open" [modal]="true" [style]="{ width: '460px' }" [draggable]="false">
      <p class="text-[12.5px] text-muted">Use this when you have confirmed the job yourself (e.g. spoke to the recruiter). The evidence stays on record. High scam-risk jobs are still never auto-applied.</p>
      <div class="mt-3 flex flex-col gap-3">
        <p-select [options]="statuses" [(ngModel)]="newStatus" optionLabel="label" optionValue="value" styleClass="w-full" appendTo="body" ariaLabel="New status" />
        <textarea pTextarea [(ngModel)]="reason" rows="3" placeholder="Why? e.g. Confirmed with the hiring manager by phone on 2 Dec" aria-label="Reason" class="w-full"></textarea>
        <label class="flex items-center gap-2 text-[12.5px]"><p-checkbox [(ngModel)]="confirm" [binary]="true" inputId="ov-confirm" /> I confirm this override is based on my own verification.</label>
        @if (error()) { <p-message severity="error" size="small" [text]="error()!" /> }
      </div>
      <ng-template #footer>
        <p-button label="Cancel" severity="secondary" [text]="true" size="small" (onClick)="open = false" />
        <p-button label="Save override" size="small" [disabled]="!confirm || reason.trim().length < 5" [loading]="saving()" (onClick)="saveOverride()" />
      </ng-template>
    </p-dialog>
  `,
})
export class VerificationPanelComponent {
  readonly verification = input.required<JobVerificationInfo>();
  readonly changed = output<JobVerificationInfo>();
  private readonly api = inject(IntelligenceApi);
  private readonly toast = inject(MessageService);
  protected readonly checking = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected open = false;
  protected newStatus: VerificationStatus = 'VERIFIED';
  protected reason = '';
  protected confirm = false;
  protected readonly statuses = (Object.keys(STATUS_META) as VerificationStatus[]).map((k) => ({ label: STATUS_META[k].label, value: k }));

  protected status(s: VerificationStatus) {
    return STATUS_META[s];
  }
  protected risk(r: string) {
    return RISK_META[r] ?? RISK_META['LOW']!;
  }

  recheck(): void {
    this.checking.set(true);
    this.api.verify(this.verification().jobId).subscribe({
      next: (v) => {
        this.checking.set(false);
        this.changed.emit(v);
      },
      error: (e: unknown) => {
        this.checking.set(false);
        this.toast.add({ severity: 'error', summary: errorMessages(e).join(' ') });
      },
    });
  }

  saveOverride(): void {
    this.saving.set(true);
    this.error.set(null);
    this.api.override(this.verification().jobId, this.newStatus, this.reason.trim()).subscribe({
      next: (v) => {
        this.saving.set(false);
        this.open = false;
        this.reason = '';
        this.confirm = false;
        this.changed.emit(v);
        this.toast.add({ severity: 'success', summary: 'Verification updated' });
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.error.set(errorMessages(e).join(' '));
      },
    });
  }
}
