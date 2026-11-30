import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { ApplicationDetail, ApplicationDocumentInfo, ApplicationStage, EmailMessageInfo, RecruiterInfo } from '@careerpilot/shared-types';
import { EmailApi } from '../../core/api/email.api';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import type { Observable } from 'rxjs';
import { ApplicationsApi, MANUAL_STAGES, PLATFORM_LABEL, STAGE_META } from '../../core/api/applications.api';
import { errorMessage } from '../../core/http/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

@Component({
  selector: 'cp-application-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, DatePickerModule, MessageModule, SelectModule, TextareaModule, PageHeaderComponent, StatusPillComponent],
  template: `
    @if (error()) {
      <p-message severity="error" styleClass="w-full" [text]="error()!" />
      <p-button label="Back to applications" icon="pi pi-arrow-left" size="small" severity="secondary" [text]="true" routerLink="/applications" styleClass="mt-3" />
    } @else if (app(); as a) {
      <cp-page-header [title]="a.jobTitle" [subtitle]="a.companyName + (a.location ? ' · ' + a.location : '')" [eyebrow]="platform(a.platform)">
        <cp-status-pill [tone]="stage(a.stage).tone">{{ stage(a.stage).label }}</cp-status-pill>
        <p-button label="Job details" icon="pi pi-briefcase" size="small" severity="secondary" [outlined]="true" [routerLink]="['/jobs', a.jobId]" />
      </cp-page-header>

      <p-message severity="info" styleClass="mb-5 w-full" [text]="a.submissionNote" />

      <div class="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div class="flex min-w-0 flex-col gap-6">
          <!-- Next step -->
          <section class="cp-card cp-card-pad" aria-labelledby="next-title">
            <h2 id="next-title" class="cp-section-title mb-3">Next step</h2>
            @switch (a.stage) {
              @case ('AWAITING_APPROVAL') {
                <p class="text-[13px] text-ink-2">Review the tailored resume and cover letter below. Approve to move it to "Ready to apply", or skip it.</p>
                <div class="mt-3 flex flex-wrap gap-2">
                  <p-button label="Approve" icon="pi pi-check" size="small" [loading]="busy()" (onClick)="run(api.approve(a.id), 'Approved')" />
                  <p-button label="Not interested" size="small" severity="secondary" [outlined]="true" [disabled]="busy()" (onClick)="run(api.reject(a.id), 'Skipped')" />
                </div>
              }
              @case ('READY_TO_APPLY') {
                <p class="text-[13px] text-ink-2">Open the official application page, apply with the documents below, then confirm here.</p>
                <div class="mt-3 flex flex-wrap gap-2">
                  @if (a.applicationUrl) {
                    <a [href]="a.applicationUrl" target="_blank" rel="noopener noreferrer" class="inline-flex h-[30px] items-center gap-1.5 rounded-md bg-accent px-3 text-[12.5px] font-medium text-white hover:opacity-90">Open official page <i class="pi pi-external-link text-[10px]" aria-hidden="true"></i></a>
                  }
                  <p-button label="I've applied" icon="pi pi-send" size="small" severity="secondary" [outlined]="true" [loading]="busy()" (onClick)="run(api.markApplied(a.id), 'Marked as applied')" />
                  <p-button label="Not interested" size="small" severity="secondary" [text]="true" [disabled]="busy()" (onClick)="run(api.reject(a.id), 'Withdrawn')" />
                </div>
              }
              @default {
                <div class="flex flex-wrap items-center gap-2">
                  <label for="stage-select" class="text-[12.5px] text-muted">Stage</label>
                  <p-select inputId="stage-select" [options]="stageOptions" [ngModel]="a.stage" (ngModelChange)="setStage(a.id, $event)" optionLabel="label" optionValue="value" size="small" [disabled]="busy()" />
                  @if (a.appliedAt) { <span class="text-[12px] text-faint">Applied {{ a.appliedAt | date: 'd MMM y' }}</span> }
                </div>
              }
            }
          </section>

          <!-- Documents -->
          @for (d of a.documents; track d.id) {
            <section class="cp-card" [attr.aria-labelledby]="'doc-' + d.id">
              <header class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                <h2 [id]="'doc-' + d.id" class="cp-section-title">{{ d.type === 'RESUME' ? 'Tailored resume' : d.type === 'COVER_LETTER' ? 'Cover letter' : 'Document' }}</h2>
                <div class="flex gap-2">
                  <p-button label="Copy" icon="pi pi-copy" size="small" severity="secondary" [text]="true" (onClick)="copy(d)" />
                  <a [href]="api.docxUrl(a.id, d.id)" download class="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-line px-3 text-[12.5px] font-medium hover:bg-surface-hover"><i class="pi pi-download text-[11px]" aria-hidden="true"></i>DOCX</a>
                </div>
              </header>
              <pre class="max-h-[420px] overflow-auto whitespace-pre-wrap px-5 py-4 font-sans text-[12.5px] leading-relaxed text-ink-2">{{ d.content }}</pre>
              @if (d.type !== 'OTHER') { <p class="border-t border-line px-5 py-2 text-[11.5px] text-faint">Built only from your verified profile - review before using it.</p> }
            </section>
          } @empty {
            <section class="cp-card cp-card-pad text-[13px] text-muted">No documents - this application was tracked manually.</section>
          }
        </div>

        <div class="flex min-w-0 flex-col gap-6">
          <!-- CRM -->
          <section class="cp-card cp-card-pad flex flex-col gap-4" aria-labelledby="crm-title">
            <h2 id="crm-title" class="cp-section-title">Tracking</h2>
            <label class="flex flex-col gap-1.5">
              <span class="cp-label">Recruiter</span>
              <p-select [options]="recruiters()" [ngModel]="a.recruiter?.id ?? null" (ngModelChange)="save({ recruiterId: $event })" optionLabel="name" optionValue="id" [showClear]="true" placeholder="Link a recruiter" styleClass="w-full" ariaLabel="Recruiter" />
              <a routerLink="/recruiters" class="text-[11.5px] text-accent hover:underline">Manage recruiters</a>
            </label>
            <label class="flex flex-col gap-1.5">
              <span class="cp-label">Follow-up date</span>
              <p-datepicker [ngModel]="followUp()" (ngModelChange)="setFollowUp($event)" [showClear]="true" dateFormat="d M yy" styleClass="w-full" inputStyleClass="w-full" ariaLabel="Follow-up date" appendTo="body" />
            </label>
            <label class="flex flex-col gap-1.5">
              <span class="cp-label">Notes</span>
              <textarea pTextarea [(ngModel)]="notes" rows="4" maxlength="4000" aria-label="Notes"></textarea>
            </label>
            <div class="flex justify-between gap-2">
              <p-button label="Delete" icon="pi pi-trash" size="small" severity="danger" [text]="true" (onClick)="remove(a)" />
              <p-button label="Save notes" size="small" [disabled]="notes === (a.notes ?? '')" (onClick)="save({ notes })" />
            </div>
          </section>

          <!-- Emails -->
          <section class="cp-card" aria-labelledby="mail-title">
            <header class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
              <h2 id="mail-title" class="cp-section-title">Emails</h2>
              <p-button label="Write email" icon="pi pi-pencil" size="small" severity="secondary" [outlined]="true" [loading]="drafting()" (onClick)="writeEmail(a)" />
            </header>
            <ul class="divide-y divide-line">
              @for (m of emails(); track m.id) {
                <li class="px-5 py-2.5 text-[12.5px]">
                  <div class="flex justify-between gap-2"><span class="min-w-0 truncate font-medium">{{ m.direction === 'INBOUND' ? '← ' : '→ ' }}{{ m.subject }}</span><span class="shrink-0 text-faint">{{ (m.receivedAt ?? m.sentAt ?? m.createdAt) | date: 'd MMM' }}</span></div>
                  <div class="text-muted">{{ m.direction === 'INBOUND' ? m.fromAddress : (m.status === 'SENT' ? 'Sent' : 'Draft') + (m.toAddresses.length ? ' to ' + m.toAddresses.join(', ') : '') }}</div>
                </li>
              } @empty {
                <li class="px-5 py-3 text-[12.5px] text-faint">No emails yet. Replies are linked here automatically when Gmail is connected.</li>
              }
            </ul>
          </section>

          <!-- Timeline -->
          <section class="cp-card" aria-labelledby="tl-title">
            <h2 id="tl-title" class="cp-section-title border-b border-line px-5 py-4">Timeline</h2>
            <ol class="flex flex-col gap-0 px-5 py-3">
              @for (e of a.events; track e.id) {
                <li class="relative border-l border-line pb-4 pl-4 last:pb-0">
                  <span class="absolute -left-[5px] top-1 size-2.5 rounded-full bg-accent" aria-hidden="true"></span>
                  <div class="text-[12.5px] font-medium">{{ stage(e.toStage).label }}</div>
                  @if (e.note) { <div class="text-[12px] text-ink-2">{{ e.note }}</div> }
                  <div class="text-[11.5px] text-faint">{{ e.createdAt | date: 'd MMM y, HH:mm' }} · {{ e.source === 'AUTOMATION' ? 'Automation' : e.source === 'USER' ? 'You' : e.source }}</div>
                </li>
              }
            </ol>
          </section>
        </div>
      </div>
    } @else {
      <div class="cp-shimmer h-64 w-full"></div>
    }
  `,
})
export class ApplicationDetailComponent implements OnInit {
  readonly id = input.required<string>();
  protected readonly api = inject(ApplicationsApi);
  private readonly toast = inject(MessageService);
  private readonly router = inject(Router);
  protected readonly app = signal<ApplicationDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly recruiters = signal<RecruiterInfo[]>([]);
  private readonly email = inject(EmailApi);
  protected readonly emails = signal<EmailMessageInfo[]>([]);
  protected readonly drafting = signal(false);
  protected readonly followUp = signal<Date | null>(null);
  protected readonly stageOptions = MANUAL_STAGES.map((s) => ({ label: STAGE_META[s].label, value: s }));
  protected notes = '';

  ngOnInit(): void {
    this.api.get(this.id()).subscribe({ next: (a) => this.set(a), error: (e: unknown) => this.error.set(errorMessage(e, 'Application not found.')) });
    this.api.recruiters().subscribe({ next: (r) => this.recruiters.set(r), error: () => undefined });
    this.email.messages({ applicationId: this.id() }).subscribe({ next: (m) => this.emails.set(m), error: () => undefined });
  }

  /** Starts a draft from the most fitting template and opens it in the Email Center. */
  writeEmail(a: ApplicationDetail): void {
    this.drafting.set(true);
    this.email.templates().subscribe({
      next: (templates) => {
        const purpose = a.stage === 'INTERVIEW_COMPLETED' ? 'THANK_YOU' : ['RESPONSE_RECEIVED', 'RECRUITER_CONTACTED', 'ASSESSMENT'].includes(a.stage) ? 'RECRUITER_REPLY' : 'FOLLOW_UP';
        const tpl = templates.find((t) => t.purpose === purpose);
        this.email.createDraft({ applicationId: a.id, templateId: tpl?.id ?? null }).subscribe({
          next: () => {
            this.drafting.set(false);
            void this.router.navigate(['/email']);
          },
          error: (e: unknown) => {
            this.drafting.set(false);
            this.toast.add({ severity: 'error', summary: errorMessage(e) });
          },
        });
      },
      error: () => this.drafting.set(false),
    });
  }

  stage(s: ApplicationStage) {
    return STAGE_META[s];
  }
  platform(p: string): string {
    return PLATFORM_LABEL[p] ?? p;
  }

  private set(a: ApplicationDetail): void {
    this.app.set(a);
    this.notes = a.notes ?? '';
    this.followUp.set(a.followUpAt ? new Date(a.followUpAt) : null);
  }

  run(req: Observable<ApplicationDetail>, done: string): void {
    this.busy.set(true);
    req.subscribe({
      next: (a) => {
        this.busy.set(false);
        this.set(a);
        this.toast.add({ severity: 'success', summary: done });
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  setStage(id: string, stage: ApplicationStage): void {
    this.run(this.api.setStage(id, stage), `Moved to ${STAGE_META[stage].label}`);
  }

  setFollowUp(d: Date | null): void {
    this.save({ followUpAt: d ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 9)).toISOString() : null });
  }

  save(patch: { notes?: string | null; followUpAt?: string | null; recruiterId?: string | null }): void {
    this.run(this.api.update(this.id(), patch), 'Saved');
  }

  copy(d: ApplicationDocumentInfo): void {
    void navigator.clipboard?.writeText(d.content ?? '').then(
      () => this.toast.add({ severity: 'success', summary: 'Copied to clipboard' }),
      () => this.toast.add({ severity: 'error', summary: 'Could not copy' }),
    );
  }

  remove(a: ApplicationDetail): void {
    if (!confirm(`Delete the application for "${a.jobTitle}"? Its timeline and documents are removed.`)) return;
    this.api.remove(a.id).subscribe({
      next: () => {
        this.toast.add({ severity: 'success', summary: 'Application deleted' });
        void this.router.navigate(['/applications']);
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }
}
