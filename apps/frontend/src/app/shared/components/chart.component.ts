import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, effect, ElementRef, inject, input, viewChild } from '@angular/core';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import type { ComposeOption } from 'echarts/core';
import type { BarSeriesOption, LineSeriesOption } from 'echarts/charts';
import type { GridComponentOption, LegendComponentOption, TooltipComponentOption } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { ThemeService } from '../../core/theme/theme.service';

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);

export type ChartOption = ComposeOption<BarSeriesOption | LineSeriesOption | GridComponentOption | TooltipComponentOption | LegendComponentOption>;

export interface ChartPalette {
  ink: string;
  muted: string;
  faint: string;
  line: string;
  surface: string;
  accent: string;
  accentSoft: string;
  success: string;
}

/**
 * Thin, tree-shaken Apache ECharts wrapper. Colours come from the CSS design
 * tokens, so charts follow light/dark theme automatically.
 */
@Component({
  selector: 'cp-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<div #host class="h-full w-full" role="img" [attr.aria-label]="ariaLabel()"></div>`,
})
export class ChartComponent {
  readonly options = input.required<(p: ChartPalette) => ChartOption>();
  readonly ariaLabel = input('Chart');

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly theme = inject(ThemeService);
  private chart: echarts.ECharts | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.host().nativeElement;
      this.chart = echarts.init(el, undefined, { renderer: 'canvas' });
      const ro = new ResizeObserver(() => this.chart?.resize());
      ro.observe(el);
      this.render();
      destroyRef.onDestroy(() => {
        ro.disconnect();
        this.chart?.dispose();
        this.chart = null;
      });
    });
    effect(() => {
      this.theme.isDark(); // re-render on theme switch
      this.options();
      // tokens update synchronously with the class toggle; defer one frame to read them
      requestAnimationFrame(() => this.render());
    });
  }

  private render(): void {
    if (!this.chart) return;
    this.chart.setOption(this.options()(readPalette()), { notMerge: true });
  }
}

function readPalette(): ChartPalette {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return {
    ink: v('--cp-ink'),
    muted: v('--cp-muted'),
    faint: v('--cp-faint'),
    line: v('--cp-line'),
    surface: v('--cp-surface'),
    accent: v('--cp-accent'),
    accentSoft: v('--cp-accent-soft'),
    success: v('--cp-success'),
  };
}

/** Shared axis/tooltip styling. */
export function baseChart(p: ChartPalette): ChartOption {
  return {
    animationDuration: 300,
    textStyle: { fontFamily: 'Inter Variable, system-ui, sans-serif', color: p.muted },
    grid: { left: 8, right: 8, top: 16, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: p.surface,
      borderColor: p.line,
      textStyle: { color: p.ink, fontSize: 12 },
      axisPointer: { type: 'shadow', shadowStyle: { color: p.accentSoft } },
    },
  };
}
