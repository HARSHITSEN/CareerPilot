import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { InterviewTopicInfo, MockInterviewInfo, QuestionDifficulty } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { DIFFICULTY_LABEL, InterviewsApi } from '../../core/api/interviews.api';
import { errorMessage } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

@Component({
  selector: 'cp-mock-interview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, ButtonModule, CheckboxModule, InputNumberModule, SelectModule, TextareaModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent],
  template: `
    <cp-page-header title="Mock interview" subtitle="Timed, text-based practice. Each answer is scored against the key points interviewers expect - the feedback shows exactly what you covered and missed." />

    @if (active(); as m) {
      <section class="cp-card cp-card-pad mb-6" aria-label="Mock interview in progress">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div class="text-[13px] text-muted">{{ m.topicLabel }} · question {{ currentIndex() + 1 }} of {{ m.questions.length }}</div>
          <div class="flex items-center gap-3">
            <span class="font-mono text-[14px] tabular-nums" aria-live="off" [class.text-warning]="elapsed() > 180">{{ clock() }}</span>
            <p-button label="Finish now" size="small" severity="secondary" [text]="true" (onClick)="finish(m)" />
          </div>
        </div>
        @if (current(); as q) {
          <h2 class="text-[16px] font-semibold">{{ q.question }}</h2>
          <div class="mt-1 flex gap-1.5"><cp-status-pill>{{ diff(q.difficulty) }}</cp-status-pill><cp-status-pill>{{ q.type.toLowerCase() }}</cp-status-pill></div>
          <textarea pTextarea [(ngModel)]="answerText" rows="9" class="mt-4 w-full" placeholder="Type your answer as you would say it…" aria-label="Your answer" maxlength="10000"></textarea>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
            <label class="flex items-center gap-2 text-[12.5px]"><p-checkbox [(ngModel)]="useAi" [binary]="true" inputId="mock-ai" /> <span>Also ask my local AI for feedback</span></label>
            <p-button label="Submit answer" icon="pi pi-check" size="small" [disabled]="!answerText.trim()" [loading]="busy()" (onClick)="submit(m, q.id)" />
          </div>
        }
      </section>
    } @else {
      <section class="cp-card cp-card-pad mb-6 flex flex-wrap items-end gap-3" aria-label="Start a mock interview">
        <label class="flex min-w-[220px] flex-col gap-1"><span class="cp-label">Topic</span>
          <p-select [options]="topics()" [(ngModel)]="topic" optionLabel="label" optionValue="key" placeholder="Choose a topic" styleClass="w-full" ariaLabel="Topic" />
        </label>
        <label class="flex flex-col gap-1"><span class="cp-label">Difficulty</span>
          <p-select [options]="difficulties" [(ngModel)]="difficulty" optionLabel="label" optionValue="value" [showClear]="true" placeholder="Mixed" ariaLabel="Difficulty" />
        </label>
        <label class="flex w-28 flex-col gap-1"><span class="cp-label">Questions</span>
          <p-inputnumber [(ngModel)]="count" [min]="1" [max]="10" [showButtons]="true" inputStyleClass="w-full" ariaLabel="Number of questions" />
        </label>
        <p-button label="Start interview" icon="pi pi-play" size="small" [disabled]="!topic" [loading]="busy()" (onClick)="start()" />
      </section>
    }

    @if (review(); as r) {
      <section class="cp-card mb-6" aria-labelledby="result-title">
        <header class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <h2 id="result-title" class="cp-section-title">{{ r.topicLabel }} · {{ r.status === 'COMPLETED' ? 'Result' : 'In progress' }}</h2>
          @if (r.overallScore !== null) { <span class="text-[14px]"><strong class="text-[20px] tabular-nums">{{ r.overallScore }}</strong>/100 · {{ r.level }}</span> }
        </header>
        @if (r.summary) { <p class="border-b border-line px-5 py-3 text-[13px] text-ink-2">{{ r.summary }}</p> }
        <ol class="divide-y divide-line">
          @for (q of r.questions; track q.id) {
            <li class="px-5 py-4 text-[12.5px]">
              <div class="flex justify-between gap-2"><span class="text-[13.5px] font-medium">{{ q.index + 1 }}. {{ q.question }}</span>
                @if (q.answer) { <span class="shrink-0 font-semibold tabular-nums" [class]="q.answer.score >= 70 ? 'text-success' : q.answer.score >= 40 ? 'text-warning' : 'text-danger'">{{ q.answer.score }}</span> }</div>
              @if (q.answer; as a) {
                <p class="mt-2 whitespace-pre-wrap rounded-md bg-surface-2 p-2.5 text-ink-2">{{ a.answerText }}</p>
                @for (s of a.strengths; track s) { <p class="mt-1.5 text-success"><i class="pi pi-check mr-1 text-[10px]" aria-hidden="true"></i>{{ s }}</p> }
                @for (s of a.suggestions; track s) { <p class="mt-1 text-ink-2"><i class="pi pi-arrow-right mr-1 text-[10px] text-accent" aria-hidden="true"></i>{{ s }}</p> }
                @if (a.aiFeedback) { <p class="mt-2 text-ink-2"><span class="font-medium">Local AI:</span> {{ a.aiFeedback }}</p> }
                <details class="mt-2"><summary class="cursor-pointer text-accent">Model answer</summary><p class="mt-1 text-ink-2">{{ a.modelAnswer }}</p></details>
              } @else {
                <p class="mt-1 text-faint">Not answered</p>
              }
            </li>
          }
        </ol>
      </section>
    }

    <section class="cp-card" aria-labelledby="history-title">
      <h2 id="history-title" class="cp-section-title border-b border-line px-5 py-4">History</h2>
      <ul class="divide-y divide-line">
        @for (h of history(); track h.id) {
          <li class="flex items-center justify-between gap-2 px-5 py-3 text-[12.5px]">
            <button type="button" class="text-left hover:text-accent" (click)="review.set(h)"><span class="font-medium">{{ h.topicLabel }}</span> · {{ h.startedAt | date: 'd MMM y, HH:mm' }}</button>
            <span class="flex items-center gap-2">
              @if (h.status === 'COMPLETED') { <span class="tabular-nums">{{ h.overallScore ?? '-' }}/100</span> } @else { <cp-status-pill tone="warning">In progress</cp-status-pill> }
              <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" ariaLabel="Delete" (onClick)="remove(h)" />
            </span>
          </li>
        } @empty {
          <li><cp-empty-state icon="pi pi-comments" title="No mock interviews yet" message="Start one above. Your scores are tracked here so you can see progress." /></li>
        }
      </ul>
    </section>
  `,
})
export class MockInterviewComponent implements OnInit {
  private readonly api = inject(InterviewsApi);
  private readonly toast = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly topics = signal<InterviewTopicInfo[]>([]);
  protected readonly history = signal<MockInterviewInfo[]>([]);
  protected readonly active = signal<MockInterviewInfo | null>(null);
  protected readonly review = signal<MockInterviewInfo | null>(null);
  protected readonly busy = signal(false);
  protected readonly elapsed = signal(0);
  protected readonly difficulties = (Object.keys(DIFFICULTY_LABEL) as QuestionDifficulty[]).map((d) => ({ label: DIFFICULTY_LABEL[d], value: d }));
  protected readonly currentIndex = computed(() => this.active()?.questions.findIndex((q) => !q.answer) ?? 0);
  protected readonly current = computed(() => this.active()?.questions[this.currentIndex()] ?? null);
  protected readonly clock = computed(() => `${Math.floor(this.elapsed() / 60)}:${String(this.elapsed() % 60).padStart(2, '0')}`);

  protected topic: string | null = null;
  protected difficulty: QuestionDifficulty | null = null;
  protected count = 5;
  protected answerText = '';
  protected useAi = false;
  private questionStartedAt = Date.now();

  ngOnInit(): void {
    this.api.topics().subscribe({ next: (t) => this.topics.set(t), error: () => undefined });
    this.loadHistory();
    const timer = setInterval(() => {
      if (this.active()) this.elapsed.set(Math.floor((Date.now() - this.questionStartedAt) / 1000));
    }, 1000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  loadHistory(): void {
    this.api.mocks().subscribe({
      next: (h) => {
        this.history.set(h);
        const running = h.find((x) => x.status === 'IN_PROGRESS');
        if (running && !this.active()) this.resume(running);
      },
      error: () => undefined,
    });
  }

  private resume(m: MockInterviewInfo): void {
    this.active.set(m);
    this.review.set(m.questions.some((q) => q.answer) ? m : null);
    this.questionStartedAt = Date.now();
    this.elapsed.set(0);
  }

  start(): void {
    if (!this.topic) return;
    this.busy.set(true);
    this.api.startMock({ topic: this.topic, count: this.count, difficulty: this.difficulty }).subscribe({
      next: (m) => {
        this.busy.set(false);
        this.resume(m);
        this.review.set(null);
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  submit(m: MockInterviewInfo, questionId: string): void {
    this.busy.set(true);
    this.api.answer(m.id, { questionId, answerText: this.answerText, timeTakenSec: Math.floor((Date.now() - this.questionStartedAt) / 1000), useAi: this.useAi }).subscribe({
      next: (u) => this.after(u),
      error: (e: unknown) => {
        this.busy.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  finish(m: MockInterviewInfo): void {
    this.busy.set(true);
    this.api.finishMock(m.id).subscribe({ next: (u) => this.after(u), error: () => this.busy.set(false) });
  }

  private after(u: MockInterviewInfo): void {
    this.busy.set(false);
    this.answerText = '';
    this.review.set(u);
    this.questionStartedAt = Date.now();
    this.elapsed.set(0);
    if (u.status === 'COMPLETED') {
      this.active.set(null);
      this.toast.add({ severity: 'success', summary: `Interview complete: ${u.overallScore ?? 0}/100` });
      this.loadHistory();
    } else {
      this.active.set(u);
    }
  }

  remove(h: MockInterviewInfo): void {
    if (!confirm('Delete this mock interview?')) return;
    this.api.deleteMock(h.id).subscribe({
      next: () => {
        if (this.active()?.id === h.id) this.active.set(null);
        if (this.review()?.id === h.id) this.review.set(null);
        this.loadHistory();
      },
      error: () => undefined,
    });
  }

  diff(d: QuestionDifficulty): string {
    return DIFFICULTY_LABEL[d];
  }
}
