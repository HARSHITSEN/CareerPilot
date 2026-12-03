import { ChangeDetectionStrategy, Component, inject, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { AdzunaKeyStatus, FeedProviderKey, JobFeedInfo } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { DiscoveryApi } from '../../core/api/discovery.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { RelativeTimePipe } from '../../shared/pipes/relative-time.pipe';

const PROVIDERS: { label: string; value: FeedProviderKey | null; hint: string }[] = [
  { label: 'Detect from link', value: null, hint: 'Paste a careers link: boards.greenhouse.io/…, jobs.lever.co/…, jobs.ashbyhq.com/…' },
  { label: 'Greenhouse board', value: 'GREENHOUSE', hint: 'Board name from boards.greenhouse.io/<name>' },
  { label: 'Lever board', value: 'LEVER', hint: 'Company name from jobs.lever.co/<name>' },
  { label: 'Ashby board', value: 'ASHBY', hint: 'Organisation from jobs.ashbyhq.com/<name>' },
  { label: 'Remotive (remote jobs)', value: 'REMOTIVE', hint: 'A short search, e.g. "angular"' },
  { label: 'Adzuna India (all job sites)', value: 'ADZUNA', hint: 'e.g. "angular developer" or "angular developer @ Delhi"' },
];

/** Automatic sources: official public job-board APIs that can be checked without logging in. */
@Component({
  selector: 'cp-job-feeds-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ButtonModule, InputTextModule, MessageModule, SelectModule, ToggleSwitchModule, RelativeTimePipe],
  template: `
    <section class="cp-card" aria-labelledby="feeds-title">
      <header class="border-b border-line px-5 py-4">
        <h2 id="feeds-title" class="cp-section-title">Automatic sources</h2>
        <p class="text-[12px] text-muted">Company career boards and remote-job feeds that publish official public APIs. Checked when you click "Find jobs now".</p>
      </header>
      <div class="flex flex-col gap-2.5 border-b border-line p-5">
        <p-select [options]="providers" [(ngModel)]="provider" optionLabel="label" optionValue="value" styleClass="w-full" ariaLabel="Source type" />
        @if (provider === 'ADZUNA' && !adzuna()?.configured) {
          <div class="flex flex-col gap-2 rounded-lg border border-line p-3" data-testid="adzuna-key-form">
            <p class="text-[12px] text-muted">
              Adzuna searches many Indian job sites through its official API. Create a free key at
              <a href="https://developer.adzuna.com/signup" target="_blank" rel="noopener noreferrer" class="text-primary underline">developer.adzuna.com</a>
              (Dashboard → API Access Details), then paste the app ID and key. The key is stored encrypted on this PC and never shown again.
            </p>
            <input pInputText [(ngModel)]="appId" placeholder="Application ID" aria-label="Adzuna application ID" class="w-full" autocomplete="off" />
            <input pInputText [(ngModel)]="appKey" placeholder="Application key" aria-label="Adzuna application key" class="w-full" type="password" autocomplete="off" />
            <p-button label="Save Adzuna key" icon="pi pi-key" size="small" styleClass="w-full" [loading]="savingKey()" [disabled]="appId.trim().length < 4 || appKey.trim().length < 8" (onClick)="saveKey()" />
          </div>
        } @else {
          @if (provider === 'ADZUNA') {
            <p class="flex items-center justify-between text-[11.5px] text-faint">
              <span>Adzuna key {{ adzuna()?.appIdHint }} saved</span>
              <button type="button" class="text-danger underline" (click)="removeKey()">Remove key</button>
            </p>
          }
          <input pInputText [(ngModel)]="token" [placeholder]="hint()" aria-label="Board link or name" class="w-full" (keydown.enter)="add()" />
        }
        @if (error()) { <p-message severity="error" size="small" [text]="error()!" /> }
        @if (provider !== 'ADZUNA' || adzuna()?.configured) {
          <p-button label="Add source" icon="pi pi-plus" size="small" styleClass="w-full" [loading]="adding()" [disabled]="token.trim().length < 2" (onClick)="add()" />
        }
      </div>
      <ul class="divide-y divide-line">
        @for (f of feeds(); track f.id) {
          <li class="px-5 py-3">
            <div class="flex items-center justify-between gap-2">
              <span class="min-w-0 truncate text-[13px] font-medium" [title]="f.label">{{ f.label }}</span>
              <div class="flex shrink-0 items-center gap-1">
                <p-toggleswitch [ngModel]="f.enabled" (ngModelChange)="toggle(f, $event)" [ariaLabel]="'Enable ' + f.label" />
                <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [ariaLabel]="'Remove ' + f.label" (onClick)="remove(f)" />
              </div>
            </div>
            <div class="text-[11.5px]" [class.text-danger]="f.lastError" [class.text-faint]="!f.lastError">
              @if (f.lastError) { {{ f.lastError }} } @else if (f.lastRunAt) { {{ f.lastFound ?? 0 }} relevant · checked {{ f.lastRunAt | relativeTime }} } @else { Not checked yet }
            </div>
          </li>
        } @empty {
          <li class="px-5 py-5 text-center text-[12.5px] text-muted">No automatic sources yet. Add the careers boards of companies you'd like to work for, an Adzuna India search, or a Remotive search for remote roles.</li>
        }
      </ul>
    </section>
  `,
})
export class JobFeedsPanelComponent implements OnInit {
  readonly changed = output<void>();
  private readonly api = inject(DiscoveryApi);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);
  protected readonly providers = PROVIDERS;
  protected readonly feeds = signal<JobFeedInfo[]>([]);
  protected readonly adding = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly adzuna = signal<AdzunaKeyStatus | null>(null);
  protected readonly savingKey = signal(false);
  protected provider: FeedProviderKey | null = null;
  protected token = '';
  protected appId = '';
  protected appKey = '';

  protected hint(): string {
    return PROVIDERS.find((p) => p.value === this.provider)?.hint ?? '';
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.feeds().subscribe({ next: (f) => this.feeds.set(f), error: () => undefined });
    this.api.adzunaKey().subscribe({ next: (k) => this.adzuna.set(k), error: () => undefined });
  }

  saveKey(): void {
    this.savingKey.set(true);
    this.error.set(null);
    this.api.saveAdzunaKey({ appId: this.appId.trim(), appKey: this.appKey.trim() }).subscribe({
      next: (k) => {
        this.savingKey.set(false);
        this.adzuna.set(k);
        this.appId = '';
        this.appKey = '';
        this.toast.add({ severity: 'success', summary: 'Adzuna key saved', detail: 'Now add a search such as "angular developer".' });
      },
      error: (e: unknown) => {
        this.savingKey.set(false);
        this.error.set(errorMessages(e).join(' '));
      },
    });
  }

  removeKey(): void {
    this.api.removeAdzunaKey().subscribe({ next: (k) => this.adzuna.set(k), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  add(): void {
    if (this.token.trim().length < 2) return;
    this.adding.set(true);
    this.error.set(null);
    this.api.addFeed({ token: this.token.trim(), ...(this.provider ? { provider: this.provider } : {}) }).subscribe({
      next: (f) => {
        this.adding.set(false);
        this.token = '';
        this.load();
        this.changed.emit();
        this.toast.add({ severity: 'success', summary: 'Source added', detail: `${f.label} - ${f.lastFound ?? 0} open job(s) right now.` });
      },
      error: (e: unknown) => {
        this.adding.set(false);
        this.error.set(errorMessages(e).join(' '));
      },
    });
  }

  toggle(f: JobFeedInfo, enabled: boolean): void {
    this.api.updateFeed(f.id, { enabled }).subscribe({ next: () => this.load(), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  remove(f: JobFeedInfo): void {
    this.confirm.confirm({
      header: 'Remove source?',
      message: `"${f.label}" will no longer be checked. Jobs already found are kept.`,
      acceptLabel: 'Remove',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger', size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () =>
        this.api.deleteFeed(f.id).subscribe({
          next: () => {
            this.load();
            this.changed.emit();
          },
          error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
        }),
    });
  }
}
