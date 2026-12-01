import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { SkillGapReport } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageModule } from 'primeng/message';
import { CareerApi } from '../../core/api/career.api';
import { errorMessage } from '../../core/http/api-error';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';

@Component({
  selector: 'cp-skill-gaps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ButtonModule, CheckboxModule, MessageModule, PageHeaderComponent, EmptyStateComponent],
  template: `
    <cp-page-header title="Skill gaps" subtitle="Skills the jobs you collected ask for that your verified profile doesn't list yet - counted from the job descriptions themselves.">
      <p-button label="Re-analyse" icon="pi pi-refresh" size="small" severity="secondary" [outlined]="true" [loading]="loading()" (onClick)="load()" />
    </cp-page-header>

    @if (report(); as r) {
      @if (r.insufficientData) {
        <div class="cp-card"><cp-empty-state icon="pi pi-chart-bar" title="Insufficient data" [message]="'Skill gaps need at least ' + r.minimumJobs + ' jobs with listed skills (you have ' + r.analyzedJobs + '). Discover or import more jobs first.'" /></div>
      } @else {
        <p class="mb-4 text-[12.5px] text-muted">Based on {{ r.analyzedJobs }} job(s) from the last 120 days. Already have a skill? Add it to your <a routerLink="/profile" class="text-accent hover:underline">profile</a> and re-analyse.</p>
        <section class="cp-card overflow-x-auto" aria-label="Skill gaps">
          <table class="w-full text-left text-[12.5px]">
            <thead class="border-b border-line text-[11.5px] text-muted"><tr><th class="w-10 px-4 py-2.5"><span class="sr-only">Select</span></th><th class="px-4 py-2.5 font-medium">Skill</th><th class="px-4 py-2.5 font-medium">Jobs asking</th><th class="px-4 py-2.5 font-medium">Required in</th><th class="px-4 py-2.5 font-medium">Demand</th><th class="px-4 py-2.5 font-medium">Examples</th></tr></thead>
            <tbody class="divide-y divide-line">
              @for (g of r.gaps; track g.skill; let i = $index) {
                <tr>
                  <td class="px-4 py-2.5"><p-checkbox [binary]="true" [ngModel]="selected().has(g.skill)" (ngModelChange)="toggle(g.skill)" [inputId]="'gap-' + i" [ariaLabel]="'Select ' + g.skill" /></td>
                  <td class="px-4 py-2.5 font-medium"><label [for]="'gap-' + i">{{ g.skill }}</label></td>
                  <td class="px-4 py-2.5 tabular-nums">{{ g.jobCount }} ({{ g.share }}%)</td>
                  <td class="px-4 py-2.5 tabular-nums">{{ g.requiredIn }}</td>
                  <td class="px-4 py-2.5"><div class="h-1.5 w-28 overflow-hidden rounded-full bg-surface-2"><div class="h-full rounded-full bg-accent" [style.width.%]="(g.priority / maxPriority()) * 100"></div></div></td>
                  <td class="px-4 py-2.5 text-muted">@for (j of g.exampleJobs.slice(0, 2); track j.id) { <a [routerLink]="['/jobs', j.id]" class="mr-2 hover:text-accent">{{ j.companyName }}</a> }</td>
                </tr>
              } @empty {
                <tr><td colspan="6"><cp-empty-state compact icon="pi pi-check-circle" title="No gaps found" message="Your profile covers the skills these jobs ask for repeatedly." /></td></tr>
              }
            </tbody>
          </table>
        </section>
        @if (r.gaps.length) {
          <div class="mt-4 flex flex-wrap items-center justify-end gap-3">
            <span class="text-[12.5px] text-muted">{{ selected().size }} selected</span>
            <p-button label="Build learning roadmap" icon="pi pi-map" size="small" [disabled]="!selected().size" [loading]="building()" (onClick)="build()" />
          </div>
        }
      }
    } @else {
      <div class="cp-shimmer h-64 w-full"></div>
    }
  `,
})
export class SkillGapsComponent implements OnInit {
  private readonly api = inject(CareerApi);
  private readonly toast = inject(MessageService);
  private readonly router = inject(Router);
  protected readonly report = signal<SkillGapReport | null>(null);
  protected readonly loading = signal(false);
  protected readonly building = signal(false);
  protected readonly selected = signal(new Set<string>());
  protected readonly maxPriority = () => Math.max(1, ...(this.report()?.gaps.map((g) => g.priority) ?? [1]));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.skillGaps().subscribe({
      next: (r) => {
        this.loading.set(false);
        this.report.set(r);
        this.selected.set(new Set(r.gaps.slice(0, 3).map((g) => g.skill)));
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  toggle(skill: string): void {
    const s = new Set(this.selected());
    if (s.has(skill)) s.delete(skill);
    else s.add(skill);
    this.selected.set(s);
  }

  build(): void {
    const order = this.report()!.gaps.map((g) => g.skill).filter((s) => this.selected().has(s));
    this.building.set(true);
    this.api.createRoadmap(order).subscribe({
      next: () => {
        this.building.set(false);
        void this.router.navigate(['/learning']);
      },
      error: (e: unknown) => {
        this.building.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }
}
