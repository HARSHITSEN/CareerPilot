import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { CalendarConnectionInfo, InterviewInfo, InterviewStatus, InterviewType, InviteProposalInfo } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import type { Observable } from 'rxjs';
import { ApplicationsApi } from '../../core/api/applications.api';
import { COMMON_ZONES, formatInZone, INTERVIEW_TYPE_LABEL, InterviewsApi, utcToZoned, zonedToUtc } from '../../core/api/interviews.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

interface FormModel {
  title: string;
  companyName: string;
  type: InterviewType;
  start: string;
  end: string;
  timezone: string;
  meetingUrl: string;
  location: string;
  notes: string;
  applicationId: string | null;
  sourceEmailId: string | null;
}

const blank = (): FormModel => ({ title: '', companyName: '', type: 'TECHNICAL', start: '', end: '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata', meetingUrl: '', location: '', notes: '', applicationId: null, sourceEmailId: null });

@Component({
  selector: 'cp-interview-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ButtonModule, InputTextModule, MessageModule, SelectModule, TextareaModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent],
  template: `
    <cp-page-header title="Interview calendar" subtitle="Your interviews in their own time zone. Download an .ics file for any calendar app, or add events to Google Calendar after you approve each one." />

    @if (google() === 'connected') { <p-message severity="success" styleClass="mb-4 w-full" text="Google Calendar connected." /> }
    @if (google() === 'error') { <p-message severity="error" styleClass="mb-4 w-full" [text]="'Google Calendar was not connected: ' + (reason() || 'unknown error')" /> }

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div class="flex min-w-0 flex-col gap-6">
        @if (proposals().length) {
          <section class="cp-card" aria-labelledby="prop-title">
            <header class="border-b border-line px-5 py-3"><h2 id="prop-title" class="cp-section-title">Interview invitations from Gmail</h2><p class="text-[12px] text-muted">Details read from the email - check them before saving.</p></header>
            <ul class="divide-y divide-line">
              @for (p of proposals(); track p.emailId) {
                <li class="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[12.5px]">
                  <div class="min-w-0"><div class="font-medium">{{ p.subject }}</div>
                    <div class="text-muted">{{ p.start ? zoned(p.start, p.timezone) : 'Date/time not found - fill it in' }}{{ p.meetingUrl ? ' · meeting link found' : '' }}</div>
                    @if (p.evidence.length) { <div class="text-faint">Read from: {{ p.evidence.join(' · ') }}</div> }</div>
                  <p-button label="Use these details" size="small" (onClick)="useProposal(p)" />
                </li>
              }
            </ul>
          </section>
        }

        <section class="cp-card" aria-labelledby="up-title">
          <h2 id="up-title" class="cp-section-title border-b border-line px-5 py-4">Upcoming</h2>
          <ul class="divide-y divide-line">
            @for (i of upcoming(); track i.id) {
              <li class="px-5 py-3.5 text-[12.5px]">
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-[14px] font-medium">{{ i.title }} <span class="font-normal text-muted">· {{ i.companyName }}</span></div>
                    <div class="text-ink-2">{{ zoned(i.scheduledStart, i.timezone) }}@if (localDiffers(i)) { <span class="text-faint"> ({{ zoned(i.scheduledStart, localZone) }} your time)</span> }</div>
                    <div class="mt-1 flex flex-wrap items-center gap-1.5">
                      <cp-status-pill>{{ typeLabel(i.type) }}</cp-status-pill>
                      @if (i.status === 'RESCHEDULED') { <cp-status-pill tone="warning">Rescheduled</cp-status-pill> }
                      @if (i.calendar && i.calendar.status !== 'DELETED') { <cp-status-pill [tone]="i.calendar.status === 'SYNCED' ? 'success' : 'warning'">{{ calendarLabel(i.calendar.status) }}</cp-status-pill> }
                      @if (i.applicationId) { <a [routerLink]="['/applications', i.applicationId]" class="text-accent hover:underline">{{ i.applicationLabel }}</a> }
                    </div>
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    @if (i.meetingUrl) { <a [href]="i.meetingUrl" target="_blank" rel="noopener noreferrer" class="inline-flex h-[30px] items-center gap-1 rounded-md bg-accent px-2.5 text-[12px] font-medium text-white">Join <i class="pi pi-external-link text-[9px]" aria-hidden="true"></i></a> }
                    <a [href]="api.icsUrl(i.id)" download class="inline-flex h-[30px] items-center gap-1 rounded-md border border-line px-2.5 text-[12px] font-medium hover:bg-surface-hover"><i class="pi pi-calendar-plus text-[11px]" aria-hidden="true"></i>.ics</a>
                    @if (cal()?.connected) {
                      <p-button [label]="!i.calendar || i.calendar.status === 'DELETED' ? 'Add to Google' : i.calendar.status === 'SYNCED' ? 'Synced' : 'Update Google'" size="small" severity="secondary" [outlined]="true" [disabled]="i.calendar?.status === 'SYNCED'" (onClick)="confirmGoogle(i)" />
                    }
                    <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" [ariaLabel]="'Edit ' + i.title" (onClick)="edit(i)" />
                    <p-button label="Done" size="small" severity="secondary" [text]="true" (onClick)="status(i, 'COMPLETED')" />
                    <p-button label="Cancel" size="small" severity="danger" [text]="true" (onClick)="status(i, 'CANCELLED')" />
                  </div>
                </div>
              </li>
            } @empty {
              <li><cp-empty-state icon="pi pi-calendar" title="No upcoming interviews" message="Add one with the form, or use an invitation detected in your Gmail." /></li>
            }
          </ul>
        </section>

        @if (past().length) {
          <section class="cp-card" aria-labelledby="past-title">
            <h2 id="past-title" class="cp-section-title border-b border-line px-5 py-4">Past & cancelled</h2>
            <ul class="divide-y divide-line">
              @for (i of past(); track i.id) {
                <li class="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[12.5px]">
                  <span>{{ i.title }} · {{ i.companyName }} · {{ zoned(i.scheduledStart, i.timezone) }}</span>
                  <span class="flex items-center gap-1.5">
                    <cp-status-pill [tone]="i.status === 'COMPLETED' ? 'success' : i.status === 'CANCELLED' ? 'neutral' : 'warning'">{{ i.status.toLowerCase() }}</cp-status-pill>
                    @if (i.calendar?.status === 'NEEDS_REMOVAL') { <p-button label="Remove from Google" size="small" severity="danger" [text]="true" (onClick)="removeGoogle(i)" /> }
                    <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" ariaLabel="Delete" (onClick)="remove(i)" />
                  </span>
                </li>
              }
            </ul>
          </section>
        }
      </div>

      <div class="flex flex-col gap-6">
        <form class="cp-card cp-card-pad flex flex-col gap-3" (ngSubmit)="save()" novalidate aria-labelledby="form-title">
          <h2 id="form-title" class="cp-section-title">{{ editingId() ? 'Edit interview' : 'Add interview' }}</h2>
          <input pInputText name="title" [(ngModel)]="form.title" placeholder="Title (e.g. Technical round)" aria-label="Title" maxlength="200" />
          <input pInputText name="company" [(ngModel)]="form.companyName" placeholder="Company" aria-label="Company" maxlength="200" />
          <div class="grid grid-cols-2 gap-2">
            <p-select name="type" [options]="types" [(ngModel)]="form.type" optionLabel="label" optionValue="value" ariaLabel="Interview type" styleClass="w-full" />
            <p-select name="tz" [options]="zones" [(ngModel)]="form.timezone" [editable]="true" ariaLabel="Time zone" styleClass="w-full" />
          </div>
          <label class="flex flex-col gap-1"><span class="cp-label">Starts ({{ form.timezone }})</span><input pInputText type="datetime-local" name="start" [(ngModel)]="form.start" aria-label="Start time" /></label>
          <label class="flex flex-col gap-1"><span class="cp-label">Ends (optional)</span><input pInputText type="datetime-local" name="end" [(ngModel)]="form.end" aria-label="End time" /></label>
          <input pInputText name="url" [(ngModel)]="form.meetingUrl" placeholder="Meeting link (https://…)" aria-label="Meeting link" maxlength="1000" />
          <input pInputText name="location" [(ngModel)]="form.location" placeholder="Location (optional)" aria-label="Location" maxlength="300" />
          <p-select name="app" [options]="applications()" [(ngModel)]="form.applicationId" optionLabel="label" optionValue="id" [showClear]="true" placeholder="Link an application" ariaLabel="Application" styleClass="w-full" />
          <textarea pTextarea name="notes" [(ngModel)]="form.notes" rows="3" placeholder="Notes (interviewers, topics…)" aria-label="Notes"></textarea>
          <div class="flex justify-end gap-2">
            @if (editingId() || form.sourceEmailId) { <p-button label="Clear" size="small" severity="secondary" [text]="true" (onClick)="reset()" /> }
            <p-button type="submit" [label]="editingId() ? 'Save changes' : 'Add interview'" size="small" [disabled]="!form.title.trim() || !form.companyName.trim() || !form.start" [loading]="saving()" />
          </div>
        </form>

        <section class="cp-card cp-card-pad" aria-labelledby="gcal-title">
          <h2 id="gcal-title" class="cp-section-title mb-1 flex items-center gap-2">Google Calendar @if (cal()?.connected) { <cp-status-pill tone="success">Connected</cp-status-pill> }</h2>
          @if (cal(); as c) {
            @if (c.connected) {
              <p class="text-[12.5px] text-muted">Events are added or updated only when you click the button on an interview. Reminders: 1 day and 30 minutes before.</p>
              <p-button label="Disconnect" size="small" severity="secondary" [outlined]="true" styleClass="mt-3" (onClick)="disconnect()" />
            } @else if (c.clientConfigured) {
              <p class="text-[12.5px] text-muted">Uses the same Google OAuth client as Gmail. Enable the <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">Google Calendar API</a> in that project first. Access is limited to creating and editing events.</p>
              <p-button label="Connect Google Calendar" icon="pi pi-google" size="small" styleClass="mt-3" (onClick)="connect()" />
            } @else {
              <p class="text-[12.5px] text-muted">Optional. Set up your Google OAuth client on the <a routerLink="/email" class="text-accent hover:underline">Email Center</a> page first, or simply use the .ics downloads.</p>
            }
            @if (c.lastError) { <p class="mt-2 text-[12px] text-danger">{{ c.lastError }}</p> }
          }
        </section>
      </div>
    </div>
  `,
})
export class InterviewCalendarComponent implements OnInit {
  readonly google = input<string>();
  readonly reason = input<string>();

  protected readonly api = inject(InterviewsApi);
  private readonly apps = inject(ApplicationsApi);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);

  protected readonly interviews = signal<InterviewInfo[]>([]);
  protected readonly proposals = signal<InviteProposalInfo[]>([]);
  protected readonly applications = signal<{ id: string; label: string }[]>([]);
  protected readonly cal = signal<CalendarConnectionInfo | null>(null);
  protected readonly editingId = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly upcoming = computed(() => this.interviews().filter((i) => (i.status === 'SCHEDULED' || i.status === 'RESCHEDULED') && new Date(i.scheduledEnd ?? i.scheduledStart).getTime() > Date.now() - 2 * 3_600_000));
  protected readonly past = computed(() => this.interviews().filter((i) => !this.upcoming().includes(i)).reverse());
  protected readonly types = (Object.keys(INTERVIEW_TYPE_LABEL) as InterviewType[]).map((t) => ({ label: INTERVIEW_TYPE_LABEL[t], value: t }));
  protected readonly zones = COMMON_ZONES;
  protected readonly localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  protected form: FormModel = blank();

  ngOnInit(): void {
    this.load();
    this.api.calendar().subscribe({ next: (c) => this.cal.set(c), error: () => undefined });
    this.apps.list().subscribe({ next: (a) => this.applications.set(a.map((x) => ({ id: x.id, label: `${x.jobTitle} · ${x.companyName}` }))), error: () => undefined });
  }

  load(): void {
    this.api.list().subscribe({ next: (i) => this.interviews.set(i), error: () => undefined });
    this.api.proposals().subscribe({ next: (p) => this.proposals.set(p), error: () => undefined });
  }

  zoned(iso: string, tz: string): string {
    return formatInZone(iso, tz);
  }
  localDiffers(i: InterviewInfo): boolean {
    return i.timezone !== this.localZone && formatInZone(i.scheduledStart, i.timezone) !== formatInZone(i.scheduledStart, this.localZone);
  }
  typeLabel(t: InterviewType): string {
    return INTERVIEW_TYPE_LABEL[t];
  }
  calendarLabel(s: string): string {
    return ({ SYNCED: 'In Google Calendar', NEEDS_UPDATE: 'Google event out of date', NEEDS_REMOVAL: 'Remove from Google' } as Record<string, string>)[s] ?? s;
  }

  useProposal(p: InviteProposalInfo): void {
    this.editingId.set(null);
    this.form = { ...blank(), title: p.title, companyName: p.companyName ?? '', type: p.type, timezone: p.timezone, start: p.start ? utcToZoned(p.start, p.timezone) : '', end: p.end ? utcToZoned(p.end, p.timezone) : '', meetingUrl: p.meetingUrl ?? '', applicationId: p.applicationId, sourceEmailId: p.emailId };
  }

  edit(i: InterviewInfo): void {
    this.editingId.set(i.id);
    this.form = { title: i.title, companyName: i.companyName, type: i.type, timezone: i.timezone, start: utcToZoned(i.scheduledStart, i.timezone), end: i.scheduledEnd ? utcToZoned(i.scheduledEnd, i.timezone) : '', meetingUrl: i.meetingUrl ?? '', location: i.location ?? '', notes: i.notes ?? '', applicationId: i.applicationId, sourceEmailId: i.sourceEmailId };
  }

  reset(): void {
    this.editingId.set(null);
    this.form = blank();
  }

  save(): void {
    const f = this.form;
    let start: string;
    let end: string | null;
    try {
      start = zonedToUtc(f.start, f.timezone);
      end = f.end ? zonedToUtc(f.end, f.timezone) : null;
    } catch {
      this.toast.add({ severity: 'error', summary: `Unknown time zone "${f.timezone}"` });
      return;
    }
    const body = { title: f.title, companyName: f.companyName, type: f.type, scheduledStart: start, scheduledEnd: end, timezone: f.timezone, meetingUrl: f.meetingUrl.trim() || null, location: f.location.trim() || null, notes: f.notes.trim() || null, applicationId: f.applicationId };
    const id = this.editingId();
    this.saving.set(true);
    const req: Observable<InterviewInfo> = id ? this.api.update(id, body) : this.api.create({ ...body, sourceEmailId: f.sourceEmailId });
    req.subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.add({ severity: 'success', summary: id ? 'Interview updated' : 'Interview added' });
        this.reset();
        this.load();
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join(' ') });
      },
    });
  }

  status(i: InterviewInfo, s: InterviewStatus): void {
    if (s === 'CANCELLED' && !confirm(`Mark "${i.title}" as cancelled?`)) return;
    this.api.setStatus(i.id, s).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  remove(i: InterviewInfo): void {
    if (!confirm(`Delete "${i.title}"?`)) return;
    this.api.remove(i.id).subscribe({ next: () => this.load(), error: () => undefined });
  }

  confirmGoogle(i: InterviewInfo): void {
    this.confirm.confirm({
      header: i.calendar && i.calendar.status !== 'DELETED' ? 'Update Google Calendar event?' : 'Add to Google Calendar?',
      message: `"${i.title} - ${i.companyName}" on ${formatInZone(i.scheduledStart, i.timezone)} with reminders 1 day and 30 minutes before.`,
      icon: 'pi pi-calendar-plus',
      acceptLabel: 'Yes, add it',
      rejectLabel: 'Cancel',
      acceptButtonProps: { size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () =>
        this.api.syncToGoogle(i.id).subscribe({
          next: () => {
            this.toast.add({ severity: 'success', summary: 'Added to Google Calendar' });
            this.load();
          },
          error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e), life: 8000 }),
        }),
    });
  }

  removeGoogle(i: InterviewInfo): void {
    this.api.removeFromGoogle(i.id).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  connect(): void {
    this.api.connectCalendar().subscribe({ next: (r) => (window.location.href = r.url), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  disconnect(): void {
    if (!confirm('Disconnect Google Calendar? Existing events stay in your calendar.')) return;
    this.api.disconnectCalendar().subscribe({ next: (c) => this.cal.set(c), error: () => undefined });
  }
}
