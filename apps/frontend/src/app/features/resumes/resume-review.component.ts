import { ChangeDetectionStrategy, Component, inject, input, OnInit, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { CandidateProfileUpdate, ResumeDetail } from '@careerpilot/shared-types';
import { forkJoin } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { ProfileApi, ResumesApi } from '../../core/api/profile.api';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { ProfileEditorComponent, ProfileEditorValue } from '../profile/profile-editor.component';
import { mergeParsedIntoProfile } from './merge';

/**
 * Review the data extracted from a resume, correct it, then save it to the profile.
 * Used as a page (/resume/:id/review) and embedded in the onboarding wizard.
 */
@Component({
  selector: 'cp-resume-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonModule, MessageModule, PageHeaderComponent, ProfileEditorComponent],
  template: `
    @if (!embedded()) {
      <cp-page-header title="Review extracted details" [subtitle]="resume() ? 'From ' + resume()!.fileName + '. Correct anything wrong, then save it to your profile.' : ''">
        <p-button label="Back to resumes" icon="pi pi-arrow-left" size="small" severity="secondary" [text]="true" routerLink="/resume" />
      </cp-page-header>
    }

    @if (error()) {
      <p-message severity="error" styleClass="mb-5 w-full" [text]="error()!" />
    }

    @if (draft(); as d) {
      @if (resume()?.parsed?.warnings?.length) {
        <p-message severity="warn" styleClass="mb-5 w-full">
          <div>
            <div class="font-medium">Some details couldn't be found - please check them:</div>
            <ul class="mt-1 list-disc pl-5 text-[12.5px]">
              @for (w of resume()!.parsed!.warnings; track w) { <li>{{ w }}</li> }
            </ul>
          </div>
        </p-message>
      }
      <p class="mb-4 text-[12.5px] text-muted">
        <i class="pi pi-info-circle mr-1" aria-hidden="true"></i>
        Saving replaces the experience, education, projects and certifications in your profile with what you see here. Skills already in your profile are kept.
      </p>
      <cp-profile-editor [value]="d" [saving]="saving()" submitLabel="Save to profile" hint="Everything here came from your document - edit freely." (submitted)="save($event)">
        @if (resume()?.textPreview) {
          <p-button editorActions label="View extracted text" size="small" severity="secondary" [text]="true" (onClick)="showText.set(!showText())" />
        }
      </cp-profile-editor>
      @if (showText()) {
        <section class="cp-card mt-6 p-5" aria-label="Extracted text">
          <h2 class="cp-section-title mb-2">Extracted text (first 4,000 characters)</h2>
          <pre class="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-surface-2 p-3 text-[12px] text-ink-2">{{ resume()!.textPreview }}</pre>
        </section>
      }
    } @else if (!error()) {
      <div class="space-y-4"><div class="cp-shimmer h-48"></div><div class="cp-shimmer h-72"></div></div>
    }
  `,
})
export class ResumeReviewComponent implements OnInit {
  /** Route param (component input binding) or set by the onboarding wizard. */
  readonly id = input.required<string>();
  readonly embedded = input(false);
  readonly saved = output<void>();

  private readonly resumes = inject(ResumesApi);
  private readonly profiles = inject(ProfileApi);
  private readonly toast = inject(MessageService);
  private readonly router = inject(Router);

  protected readonly resume = signal<ResumeDetail | null>(null);
  protected readonly draft = signal<ProfileEditorValue | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly showText = signal(false);

  ngOnInit(): void {
    forkJoin({ resume: this.resumes.get(this.id()), profile: this.profiles.get() }).subscribe({
      next: ({ resume, profile }) => {
        this.resume.set(resume);
        if (!resume.parsed) {
          this.error.set(resume.parseError ?? 'This resume has not been parsed.');
          return;
        }
        this.draft.set(mergeParsedIntoProfile(resume.parsed, profile));
      },
      error: (e: unknown) => this.error.set(errorMessage(e, 'Could not load the resume.')),
    });
  }

  save(update: CandidateProfileUpdate): void {
    this.saving.set(true);
    this.profiles.save({ ...update, sourceResumeId: this.id() }).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.add({ severity: 'success', summary: 'Profile updated from your resume' });
        this.saved.emit();
        if (!this.embedded()) void this.router.navigateByUrl('/profile');
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join('\n'), life: 8000 });
      },
    });
  }
}
