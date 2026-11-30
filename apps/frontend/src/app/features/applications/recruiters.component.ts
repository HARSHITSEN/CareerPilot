import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { RecruiterInfo } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { ApplicationsApi, RecruiterInput } from '../../core/api/applications.api';
import { errorMessages } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';

const EMPTY: Required<RecruiterInput> = { name: '', title: '', email: '', phone: '', profileUrl: '', companyName: '', source: '', notes: '' };

@Component({
  selector: 'cp-recruiters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, ButtonModule, InputTextModule, TextareaModule, PageHeaderComponent, EmptyStateComponent],
  template: `
    <cp-page-header title="Recruiters" subtitle="Recruiter contacts you record yourself, linked to your applications. Nothing is scraped or guessed." />

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section class="cp-card" aria-label="Recruiters">
        <ul class="divide-y divide-line">
          @for (r of recruiters(); track r.id) {
            <li class="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
              <div class="min-w-0 text-[12.5px]">
                <div class="text-[14px] font-semibold">{{ r.name }}</div>
                <div class="text-muted">{{ [r.title, r.companyName].filter(present).join(' · ') || 'No title or company' }}</div>
                <div class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                  @if (r.email) { <a [href]="'mailto:' + r.email" class="text-accent hover:underline">{{ r.email }}</a> }
                  @if (r.phone) { <span>{{ r.phone }}</span> }
                  @if (r.profileUrl) { <a [href]="r.profileUrl" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">Profile</a> }
                </div>
                @if (r.notes) { <div class="mt-1 text-ink-2">{{ r.notes }}</div> }
                <div class="mt-1 text-faint">{{ r.applicationCount }} linked application{{ r.applicationCount === 1 ? '' : 's' }}{{ r.source ? ' · via ' + r.source : '' }} · added {{ r.createdAt | date: 'd MMM y' }}</div>
              </div>
              <div class="flex gap-1">
                <p-button icon="pi pi-pencil" size="small" severity="secondary" [text]="true" [ariaLabel]="'Edit ' + r.name" (onClick)="edit(r)" />
                <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [ariaLabel]="'Delete ' + r.name" (onClick)="remove(r)" />
              </div>
            </li>
          } @empty {
            <li><cp-empty-state icon="pi pi-users" title="No recruiters yet" message="Add recruiters you are in touch with, then link them to applications." /></li>
          }
        </ul>
      </section>

      <section class="cp-card cp-card-pad self-start" aria-labelledby="rec-form-title">
        <h2 id="rec-form-title" class="cp-section-title mb-3">{{ editingId() ? 'Edit recruiter' : 'Add recruiter' }}</h2>
        <form class="flex flex-col gap-3" (ngSubmit)="submit()" novalidate>
          <input pInputText name="name" [(ngModel)]="form.name" placeholder="Name *" aria-label="Name" required maxlength="120" />
          <input pInputText name="title" [(ngModel)]="form.title" placeholder="Title (e.g. Talent Partner)" aria-label="Title" maxlength="120" />
          <input pInputText name="company" [(ngModel)]="form.companyName" placeholder="Company" aria-label="Company" maxlength="120" />
          <input pInputText name="email" type="email" [(ngModel)]="form.email" placeholder="Email" aria-label="Email" maxlength="200" />
          <input pInputText name="phone" [(ngModel)]="form.phone" placeholder="Phone" aria-label="Phone" maxlength="40" />
          <input pInputText name="profile" [(ngModel)]="form.profileUrl" placeholder="Profile link (https://…)" aria-label="Profile link" maxlength="500" />
          <input pInputText name="source" [(ngModel)]="form.source" placeholder="Where you met (LinkedIn, referral…)" aria-label="Source" maxlength="80" />
          <textarea pTextarea name="notes" [(ngModel)]="form.notes" rows="3" placeholder="Notes" aria-label="Notes" maxlength="2000"></textarea>
          <div class="flex justify-end gap-2">
            @if (editingId()) { <p-button label="Cancel" size="small" severity="secondary" [text]="true" (onClick)="reset()" /> }
            <p-button type="submit" [label]="editingId() ? 'Save' : 'Add recruiter'" size="small" [disabled]="!form.name.trim()" [loading]="saving()" />
          </div>
        </form>
      </section>
    </div>
  `,
})
export class RecruitersComponent implements OnInit {
  private readonly api = inject(ApplicationsApi);
  private readonly toast = inject(MessageService);
  protected readonly recruiters = signal<RecruiterInfo[]>([]);
  protected readonly editingId = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected form: Required<RecruiterInput> = { ...EMPTY };
  protected readonly present = (x: string | null) => !!x;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.recruiters().subscribe({ next: (r) => this.recruiters.set(r), error: () => undefined });
  }

  edit(r: RecruiterInfo): void {
    this.editingId.set(r.id);
    this.form = { name: r.name, title: r.title ?? '', email: r.email ?? '', phone: r.phone ?? '', profileUrl: r.profileUrl ?? '', companyName: r.companyName ?? '', source: r.source ?? '', notes: r.notes ?? '' };
  }

  reset(): void {
    this.editingId.set(null);
    this.form = { ...EMPTY };
  }

  submit(): void {
    if (!this.form.name.trim()) return;
    const id = this.editingId();
    this.saving.set(true);
    (id ? this.api.updateRecruiter(id, this.form) : this.api.createRecruiter(this.form)).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.add({ severity: 'success', summary: id ? 'Recruiter updated' : 'Recruiter added' });
        this.reset();
        this.load();
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join(' ') });
      },
    });
  }

  remove(r: RecruiterInfo): void {
    if (!confirm(`Delete ${r.name}? Linked applications are kept.`)) return;
    this.api.deleteRecruiter(r.id).subscribe({ next: () => this.load(), error: () => undefined });
  }
}
