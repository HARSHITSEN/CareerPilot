import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { EmailCategory, EmailMessageInfo, EmailTemplateInfo, FollowUpInfo, GmailConnectionInfo } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { TabsModule } from 'primeng/tabs';
import { TextareaModule } from 'primeng/textarea';
import { CATEGORY_META, EmailApi } from '../../core/api/email.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { DraftEditorComponent } from './draft-editor.component';

@Component({
  selector: 'cp-email-center',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, InputTextModule, MessageModule, PasswordModule, SelectModule, TabsModule, TextareaModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent, DraftEditorComponent],
  template: `
    <cp-page-header title="Email Center" subtitle="Job-search email from your own Gmail. Replies update your applications; every email you send is drafted here and sent only after you confirm it." />

    @if (gmail() === 'connected') { <p-message severity="success" styleClass="mb-4 w-full" text="Gmail connected. Click Sync to read your recent job-related emails." /> }
    @if (gmail() === 'error') { <p-message severity="error" styleClass="mb-4 w-full" [text]="'Gmail was not connected: ' + (reason() || 'unknown error')" /> }

    @if (conn(); as c) {
      <!-- Connection -->
      <section class="cp-card cp-card-pad mb-6" aria-labelledby="gmail-title">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="gmail-title" class="cp-section-title flex items-center gap-2"><i class="pi pi-envelope" aria-hidden="true"></i> Gmail
              @if (c.connected) { <cp-status-pill tone="success">Connected</cp-status-pill> } @else if (c.status === 'AUTH_REQUIRED') { <cp-status-pill tone="warning">Reconnect needed</cp-status-pill> } @else if (c.status === 'ERROR') { <cp-status-pill tone="danger">Error</cp-status-pill> } @else { <cp-status-pill>Not connected</cp-status-pill> }
            </h2>
            @if (c.connected) {
              <p class="mt-1 text-[12.5px] text-muted">{{ c.email }} · last sync {{ c.lastSyncAt ? (c.lastSyncAt | date: 'd MMM, HH:mm') : 'never' }} · {{ c.sentToday }}/{{ c.dailySendLimit }} sent today</p>
            } @else {
              <p class="mt-1 text-[12.5px] text-muted">Optional. Without Gmail you can still draft emails here and send them from your own mail app.</p>
            }
            @if (c.lastError) { <p class="mt-1 text-[12px] text-danger">{{ c.lastError }}</p> }
          </div>
          <div class="flex flex-wrap gap-2">
            @if (c.connected) {
              <p-button label="Sync now" icon="pi pi-refresh" size="small" [loading]="busy() === 'sync'" (onClick)="sync()" />
              <p-button label="Disconnect" size="small" severity="secondary" [outlined]="true" (onClick)="disconnect()" />
            } @else if (c.clientConfigured) {
              <p-button [label]="c.status === 'AUTH_REQUIRED' ? 'Reconnect Gmail' : 'Connect Gmail'" icon="pi pi-google" size="small" [loading]="busy() === 'connect'" (onClick)="connect()" />
              <p-button label="Remove client" size="small" severity="secondary" [text]="true" (onClick)="removeClient()" />
            }
          </div>
        </div>

        @if (!c.connected) {
          <details class="mt-4 rounded-lg border border-line" [open]="!c.clientConfigured">
            <summary class="cursor-pointer px-4 py-2.5 text-[13px] font-medium">{{ c.clientConfigured ? 'Change OAuth client' : 'Set up Gmail (about 5 minutes, free)' }}</summary>
            <div class="grid gap-5 border-t border-line p-4 lg:grid-cols-2">
              <ol class="list-decimal space-y-1.5 pl-5 text-[12.5px] text-ink-2">
                <li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">Google Cloud Console</a> and create a project (free).</li>
                <li>Enable the <a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">Gmail API</a>.</li>
                <li>OAuth consent screen: choose <strong>External</strong>, add your own Gmail address as a <strong>test user</strong>.</li>
                <li>Credentials → Create credentials → OAuth client ID → <strong>Web application</strong>.</li>
                <li>Add this <strong>Authorized redirect URI</strong>:
                  <code class="mt-1 block break-all rounded bg-surface-2 px-2 py-1 text-[12px]">{{ c.redirectUri }}</code></li>
                <li>Paste the client ID and secret here, save, then click <strong>Connect Gmail</strong>.</li>
              </ol>
              <form class="flex flex-col gap-3" (ngSubmit)="saveClient()" novalidate>
                <label class="flex flex-col gap-1"><span class="cp-label">Client ID</span>
                  <input pInputText name="clientId" [(ngModel)]="clientId" [placeholder]="c.clientIdHint ?? '…apps.googleusercontent.com'" autocomplete="off" />
                </label>
                <label class="flex flex-col gap-1"><span class="cp-label">Client secret</span>
                  <p-password name="clientSecret" [(ngModel)]="clientSecret" [feedback]="false" [toggleMask]="true" styleClass="w-full" inputStyleClass="w-full" autocomplete="off" inputId="client-secret" />
                </label>
                <p class="text-[11.5px] text-faint">Stored encrypted on this computer and never shown again. CareerPilot asks only for "read" and "send" Gmail access - it can't delete or change your email.</p>
                <p-button type="submit" label="Save client" size="small" [disabled]="!clientId.trim() || !clientSecret.trim()" [loading]="busy() === 'client'" />
              </form>
            </div>
          </details>
        }
      </section>

      <p-tabs [value]="tab()" (valueChange)="tab.set($any($event))">
        <p-tablist>
          <p-tab value="drafts">Drafts & approvals @if (drafts().length) { ({{ drafts().length }}) }</p-tab>
          <p-tab value="inbox">Job emails</p-tab>
          <p-tab value="sent">Sent</p-tab>
          <p-tab value="followups">Follow-ups</p-tab>
          <p-tab value="templates">Templates</p-tab>
        </p-tablist>
        <p-tabpanels>
          <!-- Drafts -->
          <p-tabpanel value="drafts">
            <div class="mb-4 flex flex-wrap items-end gap-2">
              <p-select [options]="templates()" [(ngModel)]="newTemplateId" optionLabel="name" optionValue="id" placeholder="Start from a template" [showClear]="true" size="small" ariaLabel="Template" />
              <p-button label="New draft" icon="pi pi-plus" size="small" severity="secondary" [outlined]="true" (onClick)="newDraft()" />
            </div>
            <div class="flex flex-col gap-4">
              @for (d of drafts(); track d.id) {
                <article class="cp-card cp-card-pad">
                  <div class="mb-2 flex flex-wrap items-center gap-2">
                    @if (d.status === 'AWAITING_APPROVAL') { <cp-status-pill tone="warning">Prepared for your approval</cp-status-pill> } @else if (d.status === 'FAILED') { <cp-status-pill tone="danger">Failed</cp-status-pill> } @else { <cp-status-pill>Draft</cp-status-pill> }
                    <span class="text-[11.5px] text-faint">Created {{ d.createdAt | date: 'd MMM, HH:mm' }}</span>
                  </div>
                  <cp-draft-editor [draft]="d" [connected]="!!conn()?.connected" (changed)="onDraftChanged($event)" (removed)="onRemoved($event)" />
                </article>
              } @empty {
                <div class="cp-card"><cp-empty-state icon="pi pi-pencil" title="No drafts" message="Drafts you start and follow-ups prepared for you appear here. Nothing is sent without your confirmation." /></div>
              }
            </div>
          </p-tabpanel>

          <!-- Inbox -->
          <p-tabpanel value="inbox">
            <ul class="cp-card divide-y divide-line">
              @for (m of inbox(); track m.id) {
                <li class="px-5 py-3.5 text-[12.5px]">
                  <button type="button" class="w-full text-left" (click)="toggle(m.id)" [attr.aria-expanded]="open() === m.id">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="min-w-0 truncate text-[13.5px] font-medium">{{ m.subject }}</span>
                      <span class="text-faint">{{ m.receivedAt | date: 'd MMM, HH:mm' }}</span>
                    </div>
                    <div class="mt-0.5 flex flex-wrap items-center gap-2 text-muted">
                      <cp-status-pill [tone]="cat(m.category).tone">{{ cat(m.category).label }}</cp-status-pill>
                      <span class="truncate">{{ m.fromAddress }}</span>
                      @if (m.applicationLabel) { <span>· {{ m.applicationLabel }}</span> }
                    </div>
                  </button>
                  @if (open() === m.id) {
                    <div class="mt-3 rounded-lg bg-surface-2 p-3">
                      @if (m.classificationNote) { <p class="mb-2 text-[11.5px] text-faint">{{ m.classificationNote }}</p> }
                      <pre class="max-h-72 overflow-auto whitespace-pre-wrap font-sans text-[12.5px] text-ink-2">{{ m.bodyText }}</pre>
                      <div class="mt-3 flex flex-wrap items-center gap-2">
                        <p-select [options]="categoryOptions" [ngModel]="m.category" (ngModelChange)="reclassify(m, $event)" optionLabel="label" optionValue="value" size="small" ariaLabel="Category" />
                        @if (m.applicationId) {
                          <p-button label="Open application" size="small" severity="secondary" [text]="true" [routerLink]="['/applications', m.applicationId]" />
                          <p-button label="Reply" icon="pi pi-reply" size="small" (onClick)="reply(m)" />
                        }
                      </div>
                    </div>
                  }
                </li>
              } @empty {
                <li><cp-empty-state icon="pi pi-inbox" title="No job emails yet" [message]="conn()?.connected ? 'Click Sync now. Only job-related emails are kept; everything else is ignored and never stored.' : 'Connect Gmail to detect recruiter replies, interview invites, rejections and offers.'" /></li>
              }
            </ul>
          </p-tabpanel>

          <!-- Sent -->
          <p-tabpanel value="sent">
            <ul class="cp-card divide-y divide-line">
              @for (m of sent(); track m.id) {
                <li class="px-5 py-3 text-[12.5px]">
                  <div class="flex flex-wrap justify-between gap-2"><span class="font-medium">{{ m.subject }}</span><span class="text-faint">{{ (m.sentAt ?? m.createdAt) | date: 'd MMM, HH:mm' }}</span></div>
                  <div class="text-muted">To {{ m.toAddresses.join(', ') }}{{ m.applicationLabel ? ' · ' + m.applicationLabel : '' }}</div>
                </li>
              } @empty {
                <li><cp-empty-state icon="pi pi-send" title="Nothing sent yet" /></li>
              }
            </ul>
          </p-tabpanel>

          <!-- Follow-ups -->
          <p-tabpanel value="followups">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p class="text-[12.5px] text-muted">Seven days after you apply without a reply, a follow-up draft is prepared (at most two per application). You review and send each one.</p>
              <p-button label="Check now" icon="pi pi-search" size="small" severity="secondary" [outlined]="true" [loading]="busy() === 'followups'" (onClick)="generate()" />
            </div>
            <ul class="cp-card divide-y divide-line">
              @for (f of followUps(); track f.id) {
                <li class="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[12.5px]">
                  <div><a [routerLink]="['/applications', f.applicationId]" class="font-medium hover:text-accent">{{ f.applicationLabel }}</a>
                    <div class="text-faint">Follow-up #{{ f.attemptNumber }} · {{ f.scheduledFor | date: 'd MMM y' }}</div></div>
                  <div class="flex items-center gap-2">
                    <cp-status-pill [tone]="f.status === 'SENT' ? 'success' : f.status === 'AWAITING_APPROVAL' ? 'warning' : 'neutral'">{{ followUpLabel(f.status) }}</cp-status-pill>
                    @if (f.status === 'AWAITING_APPROVAL') {
                      <p-button label="Review draft" size="small" [text]="true" (onClick)="tab.set('drafts')" />
                      <p-button label="Skip" size="small" severity="secondary" [text]="true" (onClick)="skip(f)" />
                    }
                  </div>
                </li>
              } @empty {
                <li><cp-empty-state icon="pi pi-clock" title="No follow-ups" message="Applications marked as applied for a week without a reply get a follow-up draft." /></li>
              }
            </ul>
          </p-tabpanel>

          <!-- Templates -->
          <p-tabpanel value="templates">
            <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
              <ul class="cp-card divide-y divide-line self-start">
                @for (t of templates(); track t.id) {
                  <li class="flex items-start justify-between gap-2 px-5 py-3 text-[12.5px]">
                    <div class="min-w-0"><div class="font-medium">{{ t.name }}</div><div class="truncate text-muted">{{ t.subject }}</div></div>
                    <div class="flex gap-1">
                      <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" [ariaLabel]="'Edit ' + t.name" (onClick)="editTemplate(t)" />
                      <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [ariaLabel]="'Delete ' + t.name" (onClick)="deleteTemplate(t)" />
                    </div>
                  </li>
                }
              </ul>
              <form class="cp-card cp-card-pad flex flex-col gap-3 self-start" (ngSubmit)="saveTemplate()" novalidate aria-labelledby="tpl-title">
                <h3 id="tpl-title" class="cp-section-title">{{ editingTemplate() ? 'Edit template' : 'New template' }}</h3>
                <input pInputText name="tname" [(ngModel)]="tpl.name" placeholder="Name" aria-label="Template name" maxlength="80" />
                <input pInputText name="tsubject" [(ngModel)]="tpl.subject" placeholder="Subject" aria-label="Template subject" maxlength="300" />
                <textarea pTextarea name="tbody" [(ngModel)]="tpl.body" rows="9" placeholder="Message" aria-label="Template message"></textarea>
                <p class="text-[11.5px] text-faint">Placeholders: {{ placeholderHelp }}. Missing values are left blank, never invented.</p>
                <div class="flex justify-end gap-2">
                  @if (editingTemplate()) { <p-button label="Cancel" size="small" severity="secondary" [text]="true" (onClick)="resetTemplate()" /> }
                  <p-button type="submit" label="Save template" size="small" [disabled]="!tpl.name.trim() || !tpl.subject.trim() || !tpl.body.trim()" />
                </div>
              </form>
            </div>
          </p-tabpanel>
        </p-tabpanels>
      </p-tabs>
    } @else {
      <div class="cp-shimmer h-40 w-full"></div>
    }
  `,
})
export class EmailCenterComponent implements OnInit {
  /** Query params set by the OAuth callback redirect */
  readonly gmail = input<string>();
  readonly reason = input<string>();

  private readonly api = inject(EmailApi);
  private readonly toast = inject(MessageService);

  protected readonly conn = signal<GmailConnectionInfo | null>(null);
  protected readonly messages = signal<EmailMessageInfo[]>([]);
  protected readonly templates = signal<EmailTemplateInfo[]>([]);
  protected readonly followUps = signal<FollowUpInfo[]>([]);
  protected readonly busy = signal<string | null>(null);
  protected readonly open = signal<string | null>(null);
  protected readonly tab = signal<string>('drafts');
  protected readonly editingTemplate = signal<string | null>(null);

  protected readonly drafts = computed(() => this.messages().filter((m) => m.direction === 'OUTBOUND' && ['DRAFT', 'AWAITING_APPROVAL', 'FAILED'].includes(m.status)));
  protected readonly inbox = computed(() => this.messages().filter((m) => m.direction === 'INBOUND'));
  protected readonly sent = computed(() => this.messages().filter((m) => m.direction === 'OUTBOUND' && m.status === 'SENT'));
  protected readonly categoryOptions = (Object.keys(CATEGORY_META) as EmailCategory[]).map((k) => ({ label: CATEGORY_META[k].label, value: k }));
  protected readonly placeholderHelp = ['candidateName', 'jobTitle', 'companyName', 'recruiterName', 'appliedDate', 'candidateEmail', 'candidatePhone'].map((p) => `{{${p}}}`).join(', ');

  protected clientId = '';
  protected clientSecret = '';
  protected newTemplateId: string | null = null;
  protected tpl = { name: '', subject: '', body: '' };

  ngOnInit(): void {
    this.loadConnection();
    this.loadMessages();
    this.api.templates().subscribe({ next: (t) => this.templates.set(t), error: () => undefined });
    this.api.followUps().subscribe({ next: (f) => this.followUps.set(f), error: () => undefined });
    if (this.gmail() === 'connected') this.tab.set('inbox');
  }

  cat(c: EmailCategory) {
    return CATEGORY_META[c];
  }
  followUpLabel(s: string): string {
    return ({ AWAITING_APPROVAL: 'Awaiting your review', SENT: 'Sent', SKIPPED: 'Skipped', CANCELLED: 'Cancelled - they replied', SCHEDULED: 'Scheduled' } as Record<string, string>)[s] ?? s;
  }

  loadConnection(): void {
    this.api.connection().subscribe({ next: (c) => this.conn.set(c), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }
  loadMessages(): void {
    this.api.messages().subscribe({ next: (m) => this.messages.set(m), error: () => undefined });
  }

  private run<T>(key: string, obs: import('rxjs').Observable<T>, next: (v: T) => void): void {
    this.busy.set(key);
    obs.subscribe({
      next: (v) => {
        this.busy.set(null);
        next(v);
      },
      error: (e: unknown) => {
        this.busy.set(null);
        this.toast.add({ severity: 'error', summary: errorMessages(e).join(' '), life: 8000 });
      },
    });
  }

  saveClient(): void {
    this.run('client', this.api.saveClient(this.clientId, this.clientSecret), (c) => {
      this.conn.set(c);
      this.clientSecret = '';
      this.clientId = '';
      this.toast.add({ severity: 'success', summary: 'OAuth client saved', detail: 'Now click Connect Gmail.' });
    });
  }
  removeClient(): void {
    if (!confirm('Remove your Google OAuth client from CareerPilot?')) return;
    this.run('client', this.api.removeClient(), (c) => this.conn.set(c));
  }
  connect(): void {
    this.run('connect', this.api.startOAuth(), (r) => (window.location.href = r.url));
  }
  disconnect(): void {
    if (!confirm('Disconnect Gmail? Access is revoked at Google. Stored emails stay in CareerPilot.')) return;
    this.run('disconnect', this.api.disconnect(), (c) => this.conn.set(c));
  }
  sync(): void {
    this.run('sync', this.api.sync(), (r) => {
      this.toast.add({ severity: 'success', summary: `${r.stored} job email${r.stored === 1 ? '' : 's'} found`, detail: `${r.checked} checked · ${r.skippedUnrelated} unrelated ignored · ${r.stageUpdates} application update(s)` });
      this.loadMessages();
      this.loadConnection();
      this.tab.set('inbox');
    });
  }

  toggle(id: string): void {
    this.open.set(this.open() === id ? null : id);
  }
  reclassify(m: EmailMessageInfo, category: EmailCategory): void {
    this.api.reclassify(m.id, { category }).subscribe({ next: (u) => this.replace(u), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }
  reply(m: EmailMessageInfo): void {
    const tpl = this.templates().find((t) => t.purpose === 'RECRUITER_REPLY');
    this.run('draft', this.api.createDraft({ applicationId: m.applicationId, templateId: tpl?.id ?? null }), (r) => this.addDraft(r.draft, r.missing));
  }
  newDraft(): void {
    this.run('draft', this.api.createDraft({ templateId: this.newTemplateId, ...(this.newTemplateId ? {} : { subject: '', body: '' }) }), (r) => this.addDraft(r.draft, r.missing));
  }
  private addDraft(d: EmailMessageInfo, missing: string[]): void {
    this.messages.update((list) => [d, ...list]);
    this.tab.set('drafts');
    if (missing.length) this.toast.add({ severity: 'warn', summary: 'Some details are missing', detail: `Left blank: ${missing.join(', ')}. Fill them in before sending.`, life: 8000 });
  }
  onDraftChanged(d: EmailMessageInfo): void {
    this.replace(d);
    if (d.status === 'SENT') {
      this.loadConnection();
      this.api.followUps().subscribe({ next: (f) => this.followUps.set(f), error: () => undefined });
    }
  }
  onRemoved(id: string): void {
    this.messages.update((list) => list.filter((m) => m.id !== id));
    this.api.followUps().subscribe({ next: (f) => this.followUps.set(f), error: () => undefined });
  }
  private replace(u: EmailMessageInfo): void {
    this.messages.update((list) => list.map((m) => (m.id === u.id ? u : m)));
  }

  generate(): void {
    this.run('followups', this.api.generateFollowUps(), (r) => {
      this.toast.add({ severity: r.created ? 'success' : 'info', summary: r.created ? `${r.created} follow-up draft(s) prepared` : 'No follow-ups due right now' });
      this.api.followUps().subscribe({ next: (f) => this.followUps.set(f), error: () => undefined });
      this.loadMessages();
    });
  }
  skip(f: FollowUpInfo): void {
    this.api.skipFollowUp(f.id).subscribe({
      next: (list) => {
        this.followUps.set(list);
        this.loadMessages();
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  editTemplate(t: EmailTemplateInfo): void {
    this.editingTemplate.set(t.id);
    this.tpl = { name: t.name, subject: t.subject, body: t.body };
  }
  resetTemplate(): void {
    this.editingTemplate.set(null);
    this.tpl = { name: '', subject: '', body: '' };
  }
  saveTemplate(): void {
    const id = this.editingTemplate();
    this.run('tpl', id ? this.api.updateTemplate(id, this.tpl) : this.api.createTemplate(this.tpl), (list) => {
      this.templates.set(list);
      this.resetTemplate();
      this.toast.add({ severity: 'success', summary: 'Template saved' });
    });
  }
  deleteTemplate(t: EmailTemplateInfo): void {
    if (!confirm(`Delete the template "${t.name}"?`)) return;
    this.api.deleteTemplate(t.id).subscribe({ next: () => this.templates.update((l) => l.filter((x) => x.id !== t.id)), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }
}
