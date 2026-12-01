import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { JobListItem, ReferralInfo, ReferralSearchInfo, ReferralStatus } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { CareerApi, REFERRAL_STATUS } from '../../core/api/career.api';
import { DiscoveryApi } from '../../core/api/discovery.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

@Component({
  selector: 'cp-referrals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, ButtonModule, InputTextModule, SelectModule, TextareaModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent],
  template: `
    <cp-page-header title="Referrals" subtitle="Find people at a company through public searches in your own browser, record who you contact, and draft a polite request. Nothing is scraped and nothing is sent for you." />

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div class="flex min-w-0 flex-col gap-6">
        <section class="cp-card cp-card-pad" aria-labelledby="find-title">
          <h2 id="find-title" class="cp-section-title mb-3">Find people for a job</h2>
          <div class="flex flex-wrap gap-2">
            <p-select [options]="jobs()" [(ngModel)]="jobId" optionLabel="label" optionValue="id" [filter]="true" placeholder="Choose a job" styleClass="min-w-[260px]" ariaLabel="Job" (onChange)="search()" />
          </div>
          @if (links(); as l) {
            <ul class="mt-3 flex flex-col gap-1.5 text-[12.5px]">
              @for (x of l.links; track x.url) { <li><a [href]="x.url" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">{{ x.label }} <i class="pi pi-external-link text-[9px]" aria-hidden="true"></i></a></li> }
            </ul>
            <p class="mt-2 text-[11.5px] text-faint">Opens in your browser with your own login. Only use publicly visible information and respect each site's terms.</p>
          }
        </section>

        <section class="cp-card" aria-label="Referral contacts">
          <ul class="divide-y divide-line">
            @for (r of referrals(); track r.id) {
              <li class="px-5 py-3.5 text-[12.5px]">
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-[14px] font-medium">{{ r.contactName }} @if (r.profileUrl) { <a [href]="r.profileUrl" target="_blank" rel="noopener noreferrer" class="ml-1 text-[12px] font-normal text-accent hover:underline">profile</a> }</div>
                    <div class="text-muted">{{ [r.contactTitle, r.companyName].filter(present).join(' · ') }}{{ r.jobTitle ? ' · for ' + r.jobTitle : '' }}</div>
                    <div class="text-faint">Added {{ r.createdAt | date: 'd MMM' }}@if (r.sentAt) { · requested {{ r.sentAt | date: 'd MMM' }} }@if (r.respondedAt) { · responded {{ r.respondedAt | date: 'd MMM' }} }</div>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <p-select [options]="statuses" [ngModel]="r.status" (ngModelChange)="setStatus(r, $event)" optionLabel="label" optionValue="value" size="small" [ariaLabel]="'Status for ' + r.contactName" />
                    <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [ariaLabel]="'Delete ' + r.contactName" (onClick)="remove(r)" />
                  </div>
                </div>
                @if (r.messageDraft) {
                  <pre class="mt-2 whitespace-pre-wrap rounded-md bg-surface-2 p-2.5 font-sans text-ink-2">{{ r.messageDraft }}</pre>
                  <div class="mt-1.5 flex gap-2"><p-button label="Copy message" icon="pi pi-copy" size="small" severity="secondary" [text]="true" (onClick)="copy(r)" /><p-button label="Redraft" size="small" severity="secondary" [text]="true" (onClick)="draft(r)" /></div>
                } @else {
                  <p-button label="Draft request message" icon="pi pi-pencil" size="small" severity="secondary" [outlined]="true" styleClass="mt-2" (onClick)="draft(r)" />
                }
              </li>
            } @empty {
              <li><cp-empty-state icon="pi pi-share-alt" title="No referral contacts yet" message="Find people with the searches above, then record them here." /></li>
            }
          </ul>
        </section>
      </div>

      <form class="cp-card cp-card-pad flex flex-col gap-3 self-start" (ngSubmit)="add()" novalidate aria-labelledby="add-title">
        <h2 id="add-title" class="cp-section-title">Add a contact</h2>
        <input pInputText name="name" [(ngModel)]="form.contactName" placeholder="Name *" aria-label="Contact name" maxlength="120" />
        <input pInputText name="title" [(ngModel)]="form.contactTitle" placeholder="Title (e.g. Senior Engineer)" aria-label="Contact title" maxlength="160" />
        <input pInputText name="url" [(ngModel)]="form.profileUrl" placeholder="Public profile link (https://…)" aria-label="Profile link" maxlength="500" />
        <p-select name="job" [options]="jobs()" [(ngModel)]="form.jobId" optionLabel="label" optionValue="id" [showClear]="true" [filter]="true" placeholder="For job (optional)" ariaLabel="For job" styleClass="w-full" />
        <input pInputText name="company" [(ngModel)]="form.companyName" placeholder="Company (if no job chosen)" aria-label="Company" maxlength="160" />
        <input pInputText name="source" [(ngModel)]="form.source" placeholder="Where you found them (LinkedIn, alumni…)" aria-label="Source" maxlength="80" />
        <textarea pTextarea name="notes" [(ngModel)]="form.notes" rows="2" placeholder="Notes" aria-label="Notes"></textarea>
        <p-button type="submit" label="Add contact" size="small" [disabled]="!form.contactName.trim()" />
      </form>
    </div>
  `,
})
export class ReferralsComponent implements OnInit {
  private readonly api = inject(CareerApi);
  private readonly discovery = inject(DiscoveryApi);
  private readonly toast = inject(MessageService);
  protected readonly referrals = signal<ReferralInfo[]>([]);
  protected readonly jobs = signal<{ id: string; label: string }[]>([]);
  protected readonly links = signal<ReferralSearchInfo | null>(null);
  protected readonly statuses = (Object.keys(REFERRAL_STATUS) as ReferralStatus[]).map((s) => ({ label: REFERRAL_STATUS[s].label, value: s }));
  protected readonly present = (x: string | null) => !!x;
  protected jobId: string | null = null;
  protected form = { contactName: '', contactTitle: '', profileUrl: '', jobId: null as string | null, companyName: '', source: '', notes: '' };

  ngOnInit(): void {
    this.load();
    this.discovery.jobs({ pageSize: 100, sort: 'recent' }).subscribe({ next: (p) => this.jobs.set(p.items.map((j: JobListItem) => ({ id: j.id, label: `${j.title} · ${j.companyName}` }))), error: () => undefined });
  }

  load(): void {
    this.api.referrals().subscribe({ next: (r) => this.referrals.set(r), error: () => undefined });
  }

  search(): void {
    if (!this.jobId) return this.links.set(null);
    this.api.referralSearch(this.jobId).subscribe({ next: (l) => this.links.set(l), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  add(): void {
    const f = this.form;
    this.api.createReferral({ contactName: f.contactName, contactTitle: f.contactTitle || null, profileUrl: f.profileUrl || null, jobId: f.jobId, companyName: f.jobId ? undefined : f.companyName || null, source: f.source || null, notes: f.notes || null }).subscribe({
      next: () => {
        this.form = { contactName: '', contactTitle: '', profileUrl: '', jobId: null, companyName: '', source: '', notes: '' };
        this.toast.add({ severity: 'success', summary: 'Contact added' });
        this.load();
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: 'Could not add', detail: errorMessages(e).join(' ') }),
    });
  }

  draft(r: ReferralInfo): void {
    this.api.draftReferral(r.id).subscribe({ next: (u) => this.replace(u), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }) });
  }

  setStatus(r: ReferralInfo, status: ReferralStatus): void {
    this.api.updateReferral(r.id, { status }).subscribe({ next: (u) => this.replace(u), error: () => undefined });
  }

  copy(r: ReferralInfo): void {
    void navigator.clipboard?.writeText(r.messageDraft ?? '').then(() => this.toast.add({ severity: 'success', summary: 'Copied - paste it into your message' }));
  }

  remove(r: ReferralInfo): void {
    if (!confirm(`Delete ${r.contactName}?`)) return;
    this.api.deleteReferral(r.id).subscribe({ next: () => this.load(), error: () => undefined });
  }

  private replace(u: ReferralInfo): void {
    this.referrals.update((l) => l.map((x) => (x.id === u.id ? u : x)));
  }
}
