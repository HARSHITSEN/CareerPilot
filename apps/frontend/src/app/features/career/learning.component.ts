import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { LearningWeekInfo } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { CareerApi } from '../../core/api/career.api';
import { errorMessage } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

@Component({
  selector: 'cp-learning',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, CheckboxModule, InputTextModule, PageHeaderComponent, EmptyStateComponent, StatusPillComponent],
  template: `
    <cp-page-header title="Learning roadmap" subtitle="One skill per week: official documentation, practice and a small project. Tick items off as you go." />

    <section class="cp-card cp-card-pad mb-6 flex flex-wrap items-end gap-3" aria-label="Add skills">
      <label class="flex min-w-[260px] flex-1 flex-col gap-1"><span class="cp-label">Add skills (comma-separated)</span>
        <input pInputText [(ngModel)]="skills" placeholder="e.g. Docker, GraphQL" aria-label="Skills to learn" />
      </label>
      <p-button label="Add to roadmap" icon="pi pi-plus" size="small" [disabled]="!skills.trim()" (onClick)="add()" />
      <a routerLink="/skills" class="text-[12.5px] text-accent hover:underline">Pick from your skill gaps</a>
    </section>

    @if (weeks().length) {
      <p class="mb-3 text-[12.5px] text-muted">Overall progress: <strong class="text-ink">{{ overall() }}%</strong></p>
      <div class="grid gap-4 lg:grid-cols-2">
        @for (w of weeks(); track w.id) {
          <article class="cp-card cp-card-pad">
            <header class="mb-2 flex items-start justify-between gap-2">
              <div><h2 class="text-[14px] font-semibold">{{ w.title }}</h2><div class="text-[12px] text-faint">Week of {{ w.weekStart | date: 'd MMM y' : 'UTC' }}</div></div>
              <div class="flex items-center gap-1">
                <cp-status-pill [tone]="w.status === 'COMPLETED' ? 'success' : w.progress ? 'accent' : 'neutral'">{{ w.progress }}%</cp-status-pill>
                <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [ariaLabel]="'Remove ' + w.title" (onClick)="remove(w)" />
              </div>
            </header>
            <ul class="flex flex-col gap-2 text-[12.5px]">
              @for (it of w.items; track it.id) {
                <li class="flex items-start gap-2">
                  <p-checkbox [binary]="true" [ngModel]="it.done" (ngModelChange)="toggle(w, it.id, $event)" [inputId]="it.id + w.id" />
                  <label [for]="it.id + w.id" [class.line-through]="it.done" [class.text-faint]="it.done">{{ it.title }}</label>
                  @if (it.url) { <a [href]="it.url" target="_blank" rel="noopener noreferrer" class="ml-auto shrink-0 text-accent hover:underline" [attr.aria-label]="'Open ' + it.title">Open</a> }
                </li>
              }
            </ul>
          </article>
        }
      </div>
    } @else {
      <div class="cp-card"><cp-empty-state icon="pi pi-map" title="No roadmap yet" message="Add skills above or build one from your skill gaps." /></div>
    }
  `,
})
export class LearningComponent implements OnInit {
  private readonly api = inject(CareerApi);
  private readonly toast = inject(MessageService);
  protected readonly weeks = signal<LearningWeekInfo[]>([]);
  protected readonly overall = computed(() => {
    const items = this.weeks().flatMap((w) => w.items);
    return items.length ? Math.round((items.filter((i) => i.done).length / items.length) * 100) : 0;
  });
  protected skills = '';

  ngOnInit(): void {
    this.api.roadmap().subscribe({ next: (w) => this.weeks.set(w), error: () => undefined });
  }

  add(): void {
    this.api.createRoadmap(this.skills.split(',').map((s) => s.trim()).filter(Boolean)).subscribe({
      next: (w) => {
        this.weeks.set(w);
        this.skills = '';
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }

  toggle(w: LearningWeekInfo, itemId: string, done: boolean): void {
    this.api.toggleItem(w.id, itemId, done).subscribe({ next: (u) => this.weeks.update((l) => l.map((x) => (x.id === u.id ? u : x))), error: () => undefined });
  }

  remove(w: LearningWeekInfo): void {
    if (!confirm(`Remove "${w.title}"?`)) return;
    this.api.deleteWeek(w.id).subscribe({ next: () => this.weeks.update((l) => l.filter((x) => x.id !== w.id)), error: () => undefined });
  }
}
