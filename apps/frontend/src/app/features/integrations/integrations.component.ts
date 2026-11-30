import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import type { IntegrationCategory, IntegrationInfo } from '@careerpilot/shared-types';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { IntegrationsApi } from '../../core/api/api.services';
import { errorMessage } from '../../core/http/api-error';
import { CURRENT_PHASE } from '../../core/navigation/nav.config';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { INTEGRATION_STATUS } from '../automation/automation-labels';

const GROUPS: { key: IntegrationCategory; label: string }[] = [
  { key: 'job_platform', label: 'Job platforms' },
  { key: 'communication', label: 'Communication' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'ai', label: 'Local AI' },
  { key: 'infrastructure', label: 'Infrastructure' },
];

@Component({
  selector: 'cp-integrations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ButtonModule, MessageModule, PageHeaderComponent, StatusPillComponent],
  template: `
    <cp-page-header title="Integrations" subtitle="Live connection status. Nothing is reported as connected unless it actually is.">
      <p-button label="Re-check" icon="pi pi-refresh" size="small" severity="secondary" [outlined]="true" [loading]="loading()" (onClick)="load()" />
    </cp-page-header>

    <p-message severity="secondary" styleClass="mb-6 w-full">
      <div class="text-[12.5px]">
        CareerPilot never bypasses logins, CAPTCHAs, rate limits or platform rules. Where a platform offers no permitted API,
        it uses assisted workflows: saved searches that open in your browser, job URL / description import, and official apply links.
      </div>
    </p-message>

    @if (error()) {
      <p-message severity="error" styleClass="mb-5 w-full" [text]="error()!" />
    }

    @for (g of grouped(); track g.key) {
      <section class="mb-8" [attr.aria-labelledby]="'grp-' + g.key">
        <h2 [id]="'grp-' + g.key" class="cp-section-title mb-3">{{ g.label }}</h2>
        <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          @for (i of g.items; track i.key) {
            <article class="cp-card cp-card-pad flex flex-col">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <h3 class="text-[14px] font-semibold">{{ i.name }}</h3>
                  <p class="mt-0.5 text-[12.5px] text-muted">{{ i.description }}</p>
                </div>
                <cp-status-pill [tone]="label(i).tone">{{ label(i).label }}</cp-status-pill>
              </div>
              <p class="mt-3 rounded-md bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-ink-2">{{ i.accessNote }}</p>
              <div class="mt-auto flex items-center justify-between pt-4 text-[11.5px] text-faint">
                <span>{{ i.availableFromPhase > currentPhase ? 'Ships in Phase ' + i.availableFromPhase : 'Available' }}</span>
                <span>{{ i.lastCheckedAt ? 'Checked ' + (i.lastCheckedAt | date: 'HH:mm') : 'Never checked' }}</span>
              </div>
            </article>
          }
        </div>
      </section>
    } @empty {
      @if (loading()) {
        <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          @for (n of [1, 2, 3, 4, 5, 6]; track n) {
            <div class="cp-shimmer h-40"></div>
          }
        </div>
      }
    }
  `,
})
export class IntegrationsComponent implements OnInit {
  private readonly api = inject(IntegrationsApi);
  protected readonly currentPhase = CURRENT_PHASE;
  protected readonly items = signal<IntegrationInfo[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly grouped = computed(() =>
    GROUPS.map((g) => ({ ...g, items: this.items().filter((i) => i.category === g.key) })).filter((g) => g.items.length),
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.list().subscribe({
      next: (x) => {
        this.items.set(x);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.error.set(errorMessage(e));
        this.loading.set(false);
      },
    });
  }

  protected label(i: IntegrationInfo) {
    return INTEGRATION_STATUS[i.status];
  }
}
