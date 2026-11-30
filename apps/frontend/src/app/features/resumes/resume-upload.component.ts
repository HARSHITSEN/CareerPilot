import { HttpEventType } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ResumeDetail } from '@careerpilot/shared-types';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageModule } from 'primeng/message';
import { ProgressBarModule } from 'primeng/progressbar';
import { ResumesApi } from '../../core/api/profile.api';
import { errorMessage } from '../../core/http/api-error';

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

@Component({
  selector: 'cp-resume-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, CheckboxModule, MessageModule, ProgressBarModule],
  template: `
    <div
      class="relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors"
      [class]="dragging() ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface hover:border-accent/60'"
      (dragover)="$event.preventDefault(); dragging.set(true)"
      (dragleave)="dragging.set(false)"
      (drop)="onDrop($event)"
    >
      @if (progress() !== null) {
        <i class="pi pi-spin pi-spinner text-[22px] text-accent" aria-hidden="true"></i>
        <div class="mt-3 text-[13px] font-medium">{{ progress()! < 100 ? 'Uploading…' : 'Reading your resume…' }}</div>
        <p-progressbar [value]="progress()!" [showValue]="false" styleClass="mt-3 h-1.5 w-56" />
        <p class="mt-2 text-[12px] text-muted">Text is extracted locally - nothing leaves your computer.</p>
      } @else {
        <div class="grid size-11 place-items-center rounded-full bg-accent-soft text-accent" aria-hidden="true"><i class="pi pi-upload"></i></div>
        <div class="mt-3 text-[14px] font-medium">Drop your resume here</div>
        <p class="mt-1 text-[12.5px] text-muted">PDF or DOCX, up to 5 MB</p>
        <label class="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md bg-accent px-3.5 py-2 text-[13px] font-medium text-white hover:opacity-90 focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2">
          <i class="pi pi-folder-open text-[12px]" aria-hidden="true"></i> Choose file
          <input type="file" class="sr-only" [accept]="accept" (change)="onPick($event)" />
        </label>
      }
    </div>

    <label class="mt-3 flex items-start gap-2.5 rounded-lg border border-line bg-surface-2 p-3 text-[12.5px] text-ink-2">
      <p-checkbox [(ngModel)]="autofill" [binary]="true" inputId="resume-autofill" />
      <span>
        <span class="block font-medium text-ink">Fill my profile automatically</span>
        Name, phone, designation, company, experience, skills, education, projects and certifications are copied from the resume. Details you already entered are kept.
      </span>
    </label>

    <label class="mt-3 flex items-start gap-2.5 text-[12.5px] text-ink-2">
      <p-checkbox [(ngModel)]="consent" [binary]="true" inputId="resume-consent" />
      <span>I agree that CareerPilot may store and process this resume on this computer to build my profile and match jobs. I can delete it at any time.</span>
    </label>

    @if (error()) {
      <p-message severity="error" styleClass="mt-3 w-full" [text]="error()!" />
    }
  `,
})
export class ResumeUploadComponent {
  readonly uploaded = output<ResumeDetail>();
  private readonly api = inject(ResumesApi);
  protected readonly accept = ACCEPT;
  protected readonly dragging = signal(false);
  protected readonly progress = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected consent = false;
  /** On by default: the profile is filled straight from the resume. */
  protected autofill = true;

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) this.start(f);
  }

  onPick(e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) this.start(f);
  }

  private start(file: File): void {
    this.error.set(null);
    if (!this.consent) return this.error.set('Please tick the consent box to continue.');
    if (!/\.(pdf|docx)$/i.test(file.name)) return this.error.set('Only PDF and DOCX files are supported.');
    if (file.size > MAX_BYTES) return this.error.set('The file is larger than 5 MB.');
    this.progress.set(0);
    this.api.upload(file, this.consent, this.autofill ? 'fill-empty' : 'off').subscribe({
      next: (ev) => {
        if (ev.type === HttpEventType.UploadProgress && ev.total) this.progress.set(Math.round((ev.loaded / ev.total) * 100));
        if (ev.type === HttpEventType.Response && ev.body) {
          this.progress.set(null);
          this.uploaded.emit(ev.body);
        }
      },
      error: (e: unknown) => {
        this.progress.set(null);
        this.error.set(errorMessage(e, 'Upload failed.'));
      },
    });
  }
}
