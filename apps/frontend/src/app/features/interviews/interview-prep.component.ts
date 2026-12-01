import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ApplicationListItem, InterviewTopicInfo, PrepPlan, PrepQuestion, QuestionDifficulty } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { ApplicationsApi } from '../../core/api/applications.api';
import { DIFFICULTY_LABEL, InterviewsApi } from '../../core/api/interviews.api';
import { errorMessage } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

@Component({
  selector: 'cp-interview-prep',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ButtonModule, CheckboxModule, MessageModule, MultiSelectModule, SelectModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent],
  template: `
    <cp-page-header title="Interview preparation" subtitle="Curated questions with the key points interviewers look for and a model answer. Pick an application to focus on its skills, or choose topics." />

    <section class="cp-card cp-card-pad mb-6 flex flex-wrap items-end gap-3" aria-label="Preparation options">
      <label class="flex min-w-[240px] flex-col gap-1"><span class="cp-label">For an application</span>
        <p-select [options]="applications()" [(ngModel)]="applicationId" optionLabel="label" optionValue="id" [showClear]="true" placeholder="Any (use my skills)" styleClass="w-full" ariaLabel="Application" />
      </label>
      <label class="flex min-w-[240px] flex-col gap-1"><span class="cp-label">Topics</span>
        <p-multiselect [options]="topics()" [(ngModel)]="selectedTopics" optionLabel="label" optionValue="key" placeholder="From the job / my skills" display="chip" styleClass="w-full" ariaLabel="Topics" />
      </label>
      <label class="flex flex-col gap-1"><span class="cp-label">Difficulty</span>
        <p-select [options]="difficulties" [(ngModel)]="difficulty" optionLabel="label" optionValue="value" [showClear]="true" placeholder="All levels" ariaLabel="Difficulty" />
      </label>
      <label class="flex items-center gap-2 pb-2 text-[12.5px]"><p-checkbox [(ngModel)]="useAi" [binary]="true" inputId="prep-ai" /> <span>Add AI questions (local model)</span></label>
      <p-button label="Prepare" icon="pi pi-book" size="small" [loading]="loading()" (onClick)="load()" />
    </section>

    @if (plan(); as p) {
      @if (p.jobTitle) { <p class="mb-3 text-[13px] text-muted">Focused on <strong class="text-ink">{{ p.jobTitle }}</strong> at {{ p.companyName }} · topics: {{ topicLabels(p.topics) }}</p> }
      @if (p.aiNote) { <p-message [severity]="p.aiQuestions.length ? 'info' : 'warn'" styleClass="mb-4 w-full" [text]="p.aiNote" /> }
      <div class="flex flex-col gap-3">
        @for (q of all(); track q.id) {
          <article class="cp-card">
            <button type="button" class="flex w-full items-start justify-between gap-3 px-5 py-4 text-left" (click)="toggle(q.id)" [attr.aria-expanded]="open().has(q.id)">
              <span class="min-w-0">
                <span class="block text-[14px] font-medium">{{ q.question }}</span>
                <span class="mt-1 flex flex-wrap gap-1.5">
                  <cp-status-pill [tone]="q.source === 'AI' ? 'info' : 'neutral'">{{ q.source === 'AI' ? 'AI-generated' : topicLabel(q.topic) }}</cp-status-pill>
                  <cp-status-pill>{{ diff(q.difficulty) }}</cp-status-pill>
                  <cp-status-pill>{{ q.type.toLowerCase() }}</cp-status-pill>
                </span>
              </span>
              <i class="pi mt-1 text-[12px] text-muted" [class]="open().has(q.id) ? 'pi-chevron-up' : 'pi-chevron-down'" aria-hidden="true"></i>
            </button>
            @if (open().has(q.id)) {
              <div class="border-t border-line px-5 py-4 text-[12.5px]">
                @if (q.keyPoints.length) {
                  <div class="cp-label mb-1">Key points to cover</div>
                  <ul class="mb-3 list-disc pl-5 text-ink-2">@for (k of q.keyPoints; track k) { <li>{{ k }}</li> }</ul>
                }
                @if (q.answer) { <div class="cp-label mb-1">Model answer</div><p class="leading-relaxed text-ink-2">{{ q.answer }}</p> }
              </div>
            }
          </article>
        } @empty {
          <div class="cp-card"><cp-empty-state icon="pi pi-book" title="No questions for this selection" message="Choose other topics or a different difficulty." /></div>
        }
      </div>
      <div class="mt-6 flex justify-end"><p-button label="Practise in a mock interview" icon="pi pi-comments" size="small" severity="secondary" [outlined]="true" routerLink="/interviews/mock" /></div>
    } @else if (loading()) {
      <div class="cp-shimmer h-64 w-full"></div>
    }
  `,
})
export class InterviewPrepComponent implements OnInit {
  private readonly api = inject(InterviewsApi);
  private readonly apps = inject(ApplicationsApi);
  private readonly toast = inject(MessageService);

  protected readonly topics = signal<InterviewTopicInfo[]>([]);
  protected readonly applications = signal<{ id: string; label: string }[]>([]);
  protected readonly plan = signal<PrepPlan | null>(null);
  protected readonly loading = signal(false);
  protected readonly open = signal(new Set<string>());
  protected readonly all = computed<PrepQuestion[]>(() => [...(this.plan()?.aiQuestions ?? []), ...(this.plan()?.questions ?? [])]);
  protected readonly difficulties = (Object.keys(DIFFICULTY_LABEL) as QuestionDifficulty[]).map((d) => ({ label: DIFFICULTY_LABEL[d], value: d }));

  protected applicationId: string | null = null;
  protected selectedTopics: string[] = [];
  protected difficulty: QuestionDifficulty | null = null;
  protected useAi = false;

  ngOnInit(): void {
    this.api.topics().subscribe({ next: (t) => this.topics.set(t), error: () => undefined });
    this.apps.list().subscribe({ next: (a: ApplicationListItem[]) => this.applications.set(a.filter((x) => !['REJECTED', 'WITHDRAWN'].includes(x.stage)).map((x) => ({ id: x.id, label: `${x.jobTitle} · ${x.companyName}` }))), error: () => undefined });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.prep({ applicationId: this.applicationId ?? undefined, topics: this.selectedTopics.length ? this.selectedTopics : undefined, difficulty: this.difficulty ?? undefined, useAi: this.useAi }).subscribe({
      next: (p) => {
        this.loading.set(false);
        this.plan.set(p);
        this.open.set(new Set());
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  toggle(id: string): void {
    const s = new Set(this.open());
    if (s.has(id)) s.delete(id);
    else s.add(id);
    this.open.set(s);
  }

  topicLabel(key: string): string {
    return this.topics().find((t) => t.key === key)?.label ?? key;
  }
  topicLabels(keys: string[]): string {
    return keys.map((k) => this.topicLabel(k)).join(', ');
  }
  diff(d: QuestionDifficulty): string {
    return DIFFICULTY_LABEL[d];
  }
}
