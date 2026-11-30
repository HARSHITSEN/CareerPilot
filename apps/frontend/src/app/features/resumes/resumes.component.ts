import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { ResumeDetail, ResumeInfo } from '@careerpilot/shared-types';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { TooltipModule } from 'primeng/tooltip';
import { ResumesApi } from '../../core/api/profile.api';
import { errorMessage } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { ResumeUploadComponent } from './resume-upload.component';

@Component({
  selector: 'cp-resumes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, DecimalPipe, RouterLink, ButtonModule, MessageModule, TooltipModule, PageHeaderComponent, StatusPillComponent, EmptyStateComponent, ResumeUploadComponent],
  template: `
    <cp-page-header title="Resumes" subtitle="Upload once, review what was extracted, and keep one master resume. Tailored versions arrive with the Resume Optimizer (Phase 3)." />

    <div class="grid gap-6 xl:grid-cols-[1fr_380px]">
      <section class="cp-card" aria-labelledby="rl-title">
        <header class="border-b border-line px-5 py-4">
          <h2 id="rl-title" class="cp-section-title">Your resumes</h2>
          <p class="text-[12px] text-muted">The master resume is used for matching and as the base for tailored versions.</p>
        </header>
        @if (loading() && !items().length) {
          <div class="space-y-3 p-5">@for (n of [1, 2]; track n) { <div class="cp-shimmer h-14"></div> }</div>
        } @else {
          <ul class="divide-y divide-line">
            @for (r of items(); track r.id) {
              <li class="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                <div class="flex min-w-0 flex-1 items-center gap-3">
                  <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted" aria-hidden="true">
                    <i class="pi" [class]="r.mimeType === 'application/pdf' ? 'pi-file-pdf' : 'pi-file-word'"></i>
                  </div>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="truncate text-[13.5px] font-medium">{{ r.fileName }}</span>
                      @if (r.isMaster) { <cp-status-pill tone="accent">Master</cp-status-pill> }
                      @switch (r.parseStatus) {
                        @case ('PARSED') { <cp-status-pill tone="success">Parsed</cp-status-pill> }
                        @case ('FAILED') { <cp-status-pill tone="danger">Could not read</cp-status-pill> }
                        @default { <cp-status-pill tone="neutral">Pending</cp-status-pill> }
                      }
                    </div>
                    <div class="text-[12px] text-faint">{{ r.sizeBytes / 1024 | number: '1.0-0' }} KB · uploaded {{ r.createdAt | date: 'd MMM y, HH:mm' }}</div>
                    @if (r.parseError) { <div class="mt-0.5 text-[12px] text-danger">{{ r.parseError }}</div> }
                  </div>
                </div>
                <div class="flex flex-wrap items-center gap-1">
                  @if (r.parseStatus === 'PARSED') {
                    <p-button label="Auto-fill profile" icon="pi pi-bolt" size="small" [loading]="busy() === r.id" (onClick)="autofill(r)" />
                    <p-button label="Review" size="small" severity="secondary" [outlined]="true" [routerLink]="['/resume', r.id, 'review']" />
                  } @else {
                    <p-button label="Retry" icon="pi pi-refresh" size="small" severity="secondary" [outlined]="true" [loading]="busy() === r.id" (onClick)="reparse(r)" />
                  }
                  @if (!r.isMaster) {
                    <p-button icon="pi pi-star" size="small" severity="secondary" [text]="true" pTooltip="Make master" ariaLabel="Make master" (onClick)="setMaster(r)" />
                  }
                  <p-button icon="pi pi-download" size="small" severity="secondary" [text]="true" pTooltip="Download" ariaLabel="Download" (onClick)="download(r)" />
                  <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" pTooltip="Delete" ariaLabel="Delete" (onClick)="remove(r)" />
                </div>
              </li>
            } @empty {
              <li><cp-empty-state icon="pi pi-file" title="No resume yet" message="Upload your resume to build your candidate profile automatically." /></li>
            }
          </ul>
        }
      </section>

      <aside class="flex flex-col gap-4">
        <section class="cp-card cp-card-pad" aria-labelledby="up-title">
          <h2 id="up-title" class="cp-section-title mb-3">Upload a resume</h2>
          <cp-resume-upload (uploaded)="onUploaded($event)" />
        </section>
        <section class="cp-card cp-card-pad text-[12.5px] text-muted">
          <h3 class="mb-2 text-[13px] font-medium text-ink">How parsing works</h3>
          <ul class="list-disc space-y-1 pl-4">
            <li>Text is extracted in an isolated local process - nothing is uploaded anywhere.</li>
            <li>Only information found in your document is extracted. Nothing is invented.</li>
            <li>You review and correct everything before it is saved to your profile.</li>
            <li>Scanned (image-only) PDFs can't be read yet; use a text-based PDF or DOCX.</li>
          </ul>
        </section>
      </aside>
    </div>
  `,
})
export class ResumesComponent implements OnInit {
  private readonly api = inject(ResumesApi);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);
  private readonly router = inject(Router);
  protected readonly items = signal<ResumeInfo[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.list().subscribe({
      next: (x) => {
        this.items.set(x);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  onUploaded(r: ResumeDetail): void {
    this.load();
    if (r.parseStatus === 'PARSED' && r.autofilled) {
      this.toast.add({ severity: 'success', summary: 'Profile filled from your resume', detail: 'Check the details on your profile page.' });
      void this.router.navigateByUrl('/profile');
    } else if (r.parseStatus === 'PARSED') {
      this.toast.add({ severity: 'success', summary: 'Resume read', detail: 'Review the extracted details before saving.' });
      void this.router.navigate(['/resume', r.id, 'review']);
    } else {
      this.toast.add({ severity: 'warn', summary: 'Could not read the resume', detail: r.parseError ?? undefined, life: 8000 });
    }
  }

  autofill(r: ResumeInfo): void {
    this.busy.set(r.id);
    this.api.autofill('fill-empty', r.id).subscribe({
      next: () => {
        this.busy.set(null);
        this.toast.add({ severity: 'success', summary: 'Profile filled from your resume' });
        void this.router.navigateByUrl('/profile');
      },
      error: (e: unknown) => {
        this.busy.set(null);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  reparse(r: ResumeInfo): void {
    this.busy.set(r.id);
    this.api.reparse(r.id).subscribe({
      next: () => {
        this.busy.set(null);
        this.load();
      },
      error: (e: unknown) => {
        this.busy.set(null);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  setMaster(r: ResumeInfo): void {
    this.api.setMaster(r.id).subscribe({
      next: (x) => {
        this.items.set(x);
        this.toast.add({ severity: 'success', summary: `"${r.fileName}" is now your master resume` });
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  download(r: ResumeInfo): void {
    this.api.download(r.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = r.fileName;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  remove(r: ResumeInfo): void {
    this.confirm.confirm({
      header: 'Delete this resume?',
      message: `"${r.fileName}" and its extracted text will be permanently deleted. Your saved profile is not changed.`,
      icon: 'pi pi-trash',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger', size: 'small' },
      rejectButtonProps: { severity: 'secondary', outlined: true, size: 'small' },
      accept: () =>
        this.api.remove(r.id).subscribe({
          next: (x) => {
            this.items.set(x);
            this.toast.add({ severity: 'success', summary: 'Resume deleted' });
          },
          error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
        }),
    });
  }
}
