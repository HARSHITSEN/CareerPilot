import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import type { AnalyticsReport, RateRow } from '@careerpilot/shared-types';
import { CareerApi } from '../../core/api/career.api';
import { errorMessage } from '../../core/http/api-error';
import { baseChart, ChartComponent, ChartOption, ChartPalette } from '../../shared/components/chart.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';

const axis = (p: ChartPalette) => ({ axisLine: { lineStyle: { color: p.line } }, axisTick: { show: false }, axisLabel: { color: p.muted, fontSize: 11 } });
const valueAxis = (p: ChartPalette) => ({ type: 'value' as const, minInterval: 1, splitLine: { lineStyle: { color: p.line, type: 'dashed' as const } }, axisLabel: { color: p.faint, fontSize: 11 } });

@Component({
  selector: 'cp-analytics',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ChartComponent, EmptyStateComponent, PageHeaderComponent, StatCardComponent],
  template: `
    <cp-page-header title="Analytics" subtitle="How your search is performing, computed only from your own records. Rates appear once a group has enough applications.">
      <a [href]="api.reportCsvUrl" download class="inline-flex h-[30px] items-center gap-1.5 rounded-md border border-line px-3 text-[12.5px] font-medium hover:bg-surface-hover"><i class="pi pi-download text-[11px]" aria-hidden="true"></i>Export CSV</a>
    </cp-page-header>

    @if (error()) {
      <p class="text-danger">{{ error() }}</p>
    } @else if (r(); as r) {
      <section class="cp-card cp-card-pad mb-6" aria-labelledby="weekly-title">
        <h2 id="weekly-title" class="cp-section-title mb-2">Weekly report</h2>
        <ul class="list-disc space-y-1 pl-5 text-[13px] text-ink-2">@for (l of r.weeklyReport; track l) { <li>{{ l }}</li> }</ul>
        <p class="mt-2 text-[11.5px] text-faint">Generated {{ r.generatedAt | date: 'd MMM y, HH:mm' }} from your data - no estimates.</p>
      </section>

      <div class="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <cp-stat-card label="Applied" [value]="r.funnel.applied" icon="pi pi-send" />
        <cp-stat-card label="Response rate" [value]="pct(r.funnel.responseRate)" icon="pi pi-reply" [hint]="r.funnel.responded + ' responded'" />
        <cp-stat-card label="Interview rate" [value]="pct(r.funnel.interviewRate)" icon="pi pi-comments" [hint]="r.funnel.interviewing + ' interviewing'" />
        <cp-stat-card label="Offers" [value]="r.funnel.offers" icon="pi pi-star" [hint]="pct(r.funnel.offerRate) + ' of applied'" />
        <cp-stat-card label="Median days to reply" [value]="r.medianDaysToResponse ?? '–'" icon="pi pi-clock" />
      </div>

      <div class="mb-6 grid gap-6 xl:grid-cols-2">
        <section class="cp-card cp-card-pad" aria-labelledby="act-title">
          <h2 id="act-title" class="cp-section-title mb-2">Activity (12 weeks)</h2>
          <cp-chart class="h-64" [options]="weeklyChart()" ariaLabel="Jobs discovered, applications and responses per week" />
        </section>
        <section class="cp-card cp-card-pad" aria-labelledby="match-title">
          <h2 id="match-title" class="cp-section-title mb-2">Match score distribution</h2>
          <cp-chart class="h-64" [options]="barChart(r.matchScoreDistribution, 'Jobs')" ariaLabel="Match score distribution" />
        </section>
      </div>

      <div class="mb-6 grid gap-6 xl:grid-cols-3">
        @for (t of tables(); track t.title) {
          <section class="cp-card overflow-x-auto" [attr.aria-label]="t.title">
            <h2 class="cp-section-title border-b border-line px-5 py-3">{{ t.title }}</h2>
            @if (t.rows.length) {
              <table class="w-full text-left text-[12.5px]">
                <thead class="text-[11.5px] text-muted"><tr><th class="px-4 py-2 font-medium">Group</th><th class="px-4 py-2 font-medium">Applied</th><th class="px-4 py-2 font-medium">Response</th><th class="px-4 py-2 font-medium">Interview</th></tr></thead>
                <tbody class="divide-y divide-line">
                  @for (row of t.rows; track row.key) {
                    <tr><td class="px-4 py-2">{{ row.label }}</td><td class="px-4 py-2 tabular-nums">{{ row.applications }}</td><td class="px-4 py-2 tabular-nums">{{ pct(row.responseRate) }}</td><td class="px-4 py-2 tabular-nums">{{ pct(row.interviewRate) }}</td></tr>
                  }
                </tbody>
              </table>
            } @else {
              <cp-empty-state compact icon="pi pi-table" title="No applications yet" />
            }
          </section>
        }
      </div>

      <div class="grid gap-6 xl:grid-cols-2">
        <section class="cp-card cp-card-pad" aria-labelledby="sal-title">
          <h2 id="sal-title" class="cp-section-title mb-2">Salaries in collected jobs</h2>
          @if (r.salaryDistribution.length) { <cp-chart class="h-56" [options]="barChart(r.salaryDistribution, 'Jobs')" ariaLabel="Salary distribution" /> } @else { <cp-empty-state compact icon="pi pi-indian-rupee" title="Insufficient data" message="None of your collected jobs state a salary yet." /> }
        </section>
        <section class="cp-card cp-card-pad" aria-labelledby="mock-title">
          <h2 id="mock-title" class="cp-section-title mb-2">Mock interview scores</h2>
          @if (r.mockScores.length) { <cp-chart class="h-56" [options]="mockChart()" ariaLabel="Mock interview score trend" /> } @else { <cp-empty-state compact icon="pi pi-comments" title="No mock interviews yet" /> }
        </section>
      </div>
      <ul class="mt-4 text-[11.5px] text-faint">@for (n of r.notes; track n) { <li>{{ n }}</li> }</ul>
    } @else {
      <div class="cp-shimmer h-64 w-full"></div>
    }
  `,
})
export class AnalyticsComponent implements OnInit {
  protected readonly api = inject(CareerApi);
  protected readonly r = signal<AnalyticsReport | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly tables = computed<{ title: string; rows: RateRow[] }[]>(() => {
    const r = this.r();
    return r ? [{ title: 'By platform', rows: r.byPlatform }, { title: 'By resume version', rows: r.byResumeVersion }, { title: 'Prepared by', rows: r.bySource }] : [];
  });

  protected readonly weeklyChart = computed(() => {
    const w = this.r()?.weekly ?? [];
    return (p: ChartPalette): ChartOption => ({
      ...baseChart(p),
      legend: { bottom: 0, textStyle: { color: p.muted, fontSize: 11 } },
      xAxis: { type: 'category', data: w.map((x) => x.weekStart.slice(5)), ...axis(p) },
      yAxis: valueAxis(p),
      series: [
        { type: 'bar', name: 'Discovered', data: w.map((x) => x.discovered), itemStyle: { color: p.accentSoft } },
        { type: 'bar', name: 'Applied', data: w.map((x) => x.applied), itemStyle: { color: p.accent } },
        { type: 'line', name: 'Responses', data: w.map((x) => x.responses), itemStyle: { color: p.success } },
      ],
    });
  });

  protected readonly mockChart = computed(() => {
    const m = this.r()?.mockScores ?? [];
    return (p: ChartPalette): ChartOption => ({
      ...baseChart(p),
      xAxis: { type: 'category', data: m.map((x) => x.date.slice(5, 10)), ...axis(p) },
      yAxis: { ...valueAxis(p), max: 100 },
      series: [{ type: 'line', name: 'Score', data: m.map((x) => x.score), itemStyle: { color: p.accent } }],
    });
  });

  ngOnInit(): void {
    this.api.report().subscribe({ next: (r) => this.r.set(r), error: (e: unknown) => this.error.set(errorMessage(e, 'Could not load analytics.')) });
  }

  barChart(b: { label: string; count: number }[], name: string): (p: ChartPalette) => ChartOption {
    return (p) => ({ ...baseChart(p), xAxis: { type: 'category', data: b.map((x) => x.label), ...axis(p) }, yAxis: valueAxis(p), series: [{ type: 'bar', name, data: b.map((x) => x.count), barMaxWidth: 32, itemStyle: { color: p.accent, borderRadius: [4, 4, 0, 0] } }] });
  }

  pct(v: number | null): string {
    return v === null ? '–' : `${v}%`;
  }
}
