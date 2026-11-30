import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CandidateProfile, CandidateProfileUpdate } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { TabsModule } from 'primeng/tabs';
import { MenuModule } from 'primeng/menu';
import type { MenuItem } from 'primeng/api';
import type { AutofillMode } from '@careerpilot/shared-types';
import { ResumesApi } from '../../core/api/profile.api';
import { ProfileApi } from '../../core/api/profile.api';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage, errorMessages } from '../../core/http/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { PreferencesFormComponent } from './preferences-form.component';
import { ProfileEditorComponent, ProfileEditorValue } from './profile-editor.component';
import { SearchPresetsComponent } from './search-presets.component';

@Component({
  selector: 'cp-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonModule, MessageModule, TabsModule, MenuModule, PageHeaderComponent, ProfileEditorComponent, PreferencesFormComponent, SearchPresetsComponent],
  template: `
    <cp-page-header title="Candidate profile" subtitle="The verified facts every match, tailored resume and application is built from.">
      <p-button label="Upload resume" icon="pi pi-upload" size="small" severity="secondary" [outlined]="true" routerLink="/resume" />
      <p-button label="Auto-fill from resume" icon="pi pi-bolt" size="small" [loading]="autofilling()" (onClick)="autofillMenu.toggle($event)" />
      <p-menu #autofillMenu [model]="autofillItems" [popup]="true" appendTo="body" />
    </cp-page-header>

    @if (error()) {
      <p-message severity="error" styleClass="mb-5 w-full" [text]="error()!" />
    }

    @if (data(); as d) {
      <section class="cp-card cp-card-pad mb-6 flex flex-col gap-3 sm:flex-row sm:items-center" aria-label="Profile completeness">
        <div class="flex items-center gap-4">
          <div class="relative grid size-14 place-items-center" role="img" [attr.aria-label]="'Profile ' + d.completeness.score + '% complete'">
            <svg viewBox="0 0 36 36" class="size-14 -rotate-90"><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--cp-line)" stroke-width="3" /><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--cp-accent)" stroke-width="3" stroke-linecap="round" [attr.stroke-dasharray]="d.completeness.score * 0.974 + ' 100'" /></svg>
            <span class="absolute text-[13px] font-semibold tabular-nums">{{ d.completeness.score }}%</span>
          </div>
          <div>
            <div class="text-[14px] font-medium">{{ d.completeness.score >= 90 ? 'Profile looks complete' : 'Complete your profile for better matches' }}</div>
            @if (d.completeness.missing.length) {
              <div class="text-[12.5px] text-muted">Missing: {{ d.completeness.missing.join(', ') }}</div>
            }
          </div>
        </div>
      </section>

      <p-tabs [value]="tab()" (valueChange)="tab.set($any($event))">
        <p-tablist>
          <p-tab value="profile">Profile</p-tab>
          <p-tab value="preferences">Job preferences</p-tab>
          <p-tab value="presets">Search strategies</p-tab>
        </p-tablist>
        <p-tabpanels styleClass="!bg-transparent !px-0 !pt-6">
          <p-tabpanel value="profile">
            <cp-profile-editor [value]="editorValue()!" [saving]="saving()" (submitted)="save($event)" />
          </p-tabpanel>
          <p-tabpanel value="preferences">
            @if (tab() === 'preferences') { <cp-preferences-form /> }
          </p-tabpanel>
          <p-tabpanel value="presets">
            @if (tab() === 'presets') { <cp-search-presets /> }
          </p-tabpanel>
        </p-tabpanels>
      </p-tabs>
    } @else if (!error()) {
      <div class="space-y-4"><div class="cp-shimmer h-20"></div><div class="cp-shimmer h-96"></div></div>
    }
  `,
})
export class ProfileComponent implements OnInit {
  /** ?tab=preferences|presets via component input binding */
  readonly initialTab = input<string | undefined>(undefined, { alias: 'tab' });

  private readonly api = inject(ProfileApi);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);
  protected readonly data = signal<CandidateProfile | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly tab = signal('profile');
  protected readonly autofilling = signal(false);
  private readonly resumes = inject(ResumesApi);
  protected readonly autofillItems: MenuItem[] = [
    { label: 'Fill empty fields only', icon: 'pi pi-plus-circle', command: () => this.autofill('fill-empty') },
    { label: 'Replace with resume values', icon: 'pi pi-sync', command: () => this.autofill('overwrite') },
  ];

  protected readonly editorValue = computed<ProfileEditorValue | null>(() => {
    const d = this.data();
    return d ? { profile: d.profile, skills: d.skills.map((s) => s.name), experiences: d.experiences, educations: d.educations, projects: d.projects, certifications: d.certifications } : null;
  });

  ngOnInit(): void {
    const t = this.initialTab();
    if (t === 'preferences' || t === 'presets') this.tab.set(t);
    this.api.get().subscribe({ next: (d) => this.data.set(d), error: (e: unknown) => this.error.set(errorMessage(e, 'Could not load your profile.')) });
  }

  /** Fills the profile straight from the master resume, then reloads it. */
  autofill(mode: AutofillMode): void {
    this.autofilling.set(true);
    this.resumes.autofill(mode).subscribe({
      next: () =>
        this.api.get().subscribe((d) => {
          this.autofilling.set(false);
          this.data.set(d);
          this.auth.updateLocalUser({ fullName: d.profile.fullName });
          this.toast.add({ severity: 'success', summary: 'Profile filled from your resume', detail: mode === 'overwrite' ? 'Resume values replaced your existing details.' : 'Only empty fields were filled.' });
        }),
      error: (e: unknown) => {
        this.autofilling.set(false);
        this.toast.add({ severity: 'warn', summary: errorMessage(e) });
      },
    });
  }

  save(update: CandidateProfileUpdate): void {
    this.saving.set(true);
    this.api.save(update).subscribe({
      next: (d) => {
        this.saving.set(false);
        this.data.set(d);
        this.auth.updateLocalUser({ fullName: d.profile.fullName });
        this.toast.add({ severity: 'success', summary: 'Profile saved' });
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: errorMessages(e).join('\n'), life: 8000 });
      },
    });
  }
}
