import { ChangeDetectionStrategy, Component, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ImportSource, JobMatchResult } from '@careerpilot/shared-types';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TextareaModule } from 'primeng/textarea';
import { MatchingApi } from '../../core/api/ai.api';
import { DiscoveryApi } from '../../core/api/discovery.api';
import { errorMessages } from '../../core/http/api-error';

/** Import a job by public URL (structured data) or by pasting the description. */
@Component({
  selector: 'cp-import-job-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ButtonModule, DialogModule, InputTextModule, MessageModule, SelectButtonModule, TextareaModule],
  template: `
    <p-dialog header="Import a job" [visible]="visible()" (visibleChange)="visible.set($event)" [modal]="true" [style]="{ width: '640px' }" [draggable]="false" [dismissableMask]="true">
      <p-selectbutton [options]="modes" [(ngModel)]="mode" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" ariaLabel="Import method" />
      <div class="mt-4 flex flex-col gap-3">
        @if (mode === 'paste') {
          <textarea pTextarea [(ngModel)]="description" rows="9" placeholder="Paste the full job description or the recruiter's post…" aria-label="Job description" class="w-full text-[13px]"></textarea>
          <div class="grid gap-3 sm:grid-cols-2">
            <input pInputText [(ngModel)]="company" placeholder="Company (optional)" aria-label="Company" />
            <input pInputText [(ngModel)]="url" placeholder="Link to the post (optional)" aria-label="Link" />
          </div>
          <p class="text-[12px] text-faint">Works for LinkedIn posts, Naukri listings, recruiter emails - anything you can copy.</p>
        } @else {
          <input pInputText [(ngModel)]="url" placeholder="https://company.com/careers/angular-developer" aria-label="Job page URL" />
          <p class="text-[12px] text-faint">Reads the job data that company career sites and job boards publish for search engines. Sites that require sign-in (LinkedIn, Naukri, Indeed) can't be read automatically - use "Paste description".</p>
        }
        @if (error()) { <p-message severity="error" size="small" [text]="error()!" /> }
      </div>
      <ng-template #footer>
        <p-button label="Cancel" severity="secondary" [text]="true" size="small" (onClick)="visible.set(false)" />
        <p-button label="Import & score" icon="pi pi-sparkles" size="small" [loading]="busy()" [disabled]="mode === 'paste' ? description.trim().length < 80 : !url.trim().startsWith('http')" (onClick)="submit()" />
      </ng-template>
    </p-dialog>
  `,
})
export class ImportJobDialogComponent {
  readonly visible = model(false);
  /** Platform the user is importing from (LinkedIn/Naukri pages pass theirs). */
  readonly source = input<ImportSource>('manual');
  readonly imported = output<JobMatchResult>();

  private readonly matching = inject(MatchingApi);
  private readonly discovery = inject(DiscoveryApi);
  protected readonly modes = [
    { label: 'Paste description', value: 'paste' },
    { label: 'From URL', value: 'url' },
  ];
  protected mode: 'paste' | 'url' = 'paste';
  protected description = '';
  protected company = '';
  protected url = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  submit(): void {
    this.busy.set(true);
    this.error.set(null);
    const req =
      this.mode === 'url'
        ? this.discovery.importUrl(this.url.trim())
        : this.matching.analyze({ description: this.description, source: this.source(), ...(this.company.trim() ? { company: this.company.trim() } : {}), ...(/^https?:\/\//.test(this.url.trim()) ? { url: this.url.trim() } : {}) });
    req.subscribe({
      next: (m) => {
        this.busy.set(false);
        this.description = this.company = this.url = '';
        this.visible.set(false);
        this.imported.emit(m);
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.error.set(errorMessages(e).join(' '));
      },
    });
  }
}
