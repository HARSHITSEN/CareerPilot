import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CURRENT_PHASE, NavItem } from '../../core/navigation/nav.config';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

const PHASE_NAMES: Record<number, string> = {
  2: 'Resume & candidate profile',
  3: 'AI foundation',
  4: 'Job discovery',
  5: 'Job intelligence',
  6: 'Application automation',
  7: 'Communication',
  8: 'Interview management',
  9: 'Advanced career intelligence',
  10: 'Reliability & deployment',
};

/**
 * Honest placeholder for features scheduled in later phases. It is a real page
 * (no dead links) that states plainly what is not built yet.
 */
@Component({
  selector: 'cp-planned-feature',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonModule, PageHeaderComponent, StatusPillComponent],
  template: `
    @let f = feature();
    <cp-page-header [title]="f.label" [subtitle]="f.summary">
      <cp-status-pill tone="info">Planned · Phase {{ f.phase }}</cp-status-pill>
    </cp-page-header>

    <section class="cp-card cp-enter overflow-hidden">
      <div class="grid md:grid-cols-[1fr_280px]">
        <div class="p-6 md:p-8">
          <div class="grid size-10 place-items-center rounded-lg bg-accent-soft text-accent" aria-hidden="true"><i [class]="f.icon"></i></div>
          <h2 class="mt-4 text-[15px] font-semibold">Not built yet</h2>
          <p class="mt-1 max-w-xl text-[13px] text-muted">
            This page is part of <strong class="font-medium text-ink-2">Phase {{ f.phase }} · {{ phaseName() }}</strong>.
            No data is shown here until the feature is implemented and connected to real sources.
          </p>
          @if (f.planned?.length) {
            <h3 class="mt-6 cp-label">What this page will do</h3>
            <ul class="mt-2 space-y-2">
              @for (p of f.planned; track p) {
                <li class="flex gap-2.5 text-[13px] text-ink-2"><i class="pi pi-circle mt-1 text-[8px] text-faint" aria-hidden="true"></i>{{ p }}</li>
              }
            </ul>
          }
          <div class="mt-8 flex flex-wrap gap-2">
            <p-button label="Back to dashboard" icon="pi pi-arrow-left" size="small" severity="secondary" [outlined]="true" routerLink="/dashboard" />
            <p-button label="Integration status" icon="pi pi-link" size="small" severity="secondary" [text]="true" routerLink="/integrations" />
          </div>
        </div>
        <aside class="border-t border-line bg-surface-2 p-6 md:border-l md:border-t-0" aria-label="Roadmap">
          <div class="cp-label mb-3">Roadmap</div>
          <ol class="space-y-2.5">
            @for (n of phases; track n) {
              <li class="flex items-center gap-2.5 text-[12.5px]" [class.text-ink]="n === f.phase" [class.font-medium]="n === f.phase" [class.text-muted]="n !== f.phase">
                <span class="grid size-5 shrink-0 place-items-center rounded-full border text-[10px]" [class]="n <= current ? 'border-success bg-success-soft text-success' : n === f.phase ? 'border-accent text-accent' : 'border-line'">
                  @if (n <= current) { <i class="pi pi-check text-[9px]"></i> } @else { {{ n }} }
                </span>
                {{ n === 1 ? 'Foundation' : phaseNames[n] }}
              </li>
            }
          </ol>
        </aside>
      </div>
    </section>
  `,
})
export class PlannedFeatureComponent {
  /** Provided via route data. */
  readonly feature = input.required<NavItem>();
  protected readonly current = CURRENT_PHASE;
  protected readonly phases = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  protected readonly phaseNames = PHASE_NAMES;
  protected readonly phaseName = computed(() => PHASE_NAMES[this.feature().phase] ?? '');
}
