import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  input,
} from '@angular/core';
import {
  CandlestickSeries,
  ColorType,
  IChartApi,
  ISeriesApi,
  LineSeries,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import { KlineUpdate, LinePoint, OhlcPoint } from '../../core/models/crypto.models';
import { ThemeService } from '../../core/services/theme.service';

export interface CompareOverlaySeries {
  label: string;
  color: string;
  points: LinePoint[];
}

@Component({
  selector: 'app-trading-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #chartHost class="h-[380px] w-full sm:h-[430px]"></div>
  `,
})
export class TradingChartComponent implements AfterViewInit, OnDestroy {
  private readonly themeService = inject(ThemeService);

  @ViewChild('chartHost', { static: true }) chartHost!: ElementRef<HTMLDivElement>;

  readonly mode = input<'candlestick' | 'line'>('candlestick');
  readonly ohlcData = input<OhlcPoint[]>([]);
  readonly liveKline = input<KlineUpdate | null>(null);
  readonly compareOverlays = input<CompareOverlaySeries[]>([]);

  private chart?: IChartApi;
  private candleSeries?: ISeriesApi<'Candlestick'>;
  private lineSeries?: ISeriesApi<'Line'>;
  private overlaySeriesList: ISeriesApi<'Line'>[] = [];
  private resizeObserver?: ResizeObserver;

  constructor() {
    // Re-apply theme colors when Dark/Light mode toggles
    effect(() => {
      const mode = this.themeService.theme();
      if (!this.chart) return;
      this.applyChartTheme(mode === 'dark');
    });

    // Rebuild series data when mode, ohlcData, or compareOverlays change
    effect(() => {
      const chartMode = this.mode();
      const data = this.ohlcData();
      const overlays = this.compareOverlays();
      if (!this.chart) return;
      this.renderSeries(chartMode, data, overlays);
    });

    // Stream real-time kline updates directly into the active series
    effect(() => {
      const kline = this.liveKline();
      if (!kline || !this.chart || this.compareOverlays().length > 0) return;

      const t = kline.time as UTCTimestamp;
      if (this.mode() === 'candlestick' && this.candleSeries) {
        this.candleSeries.update({
          time: t,
          open: kline.open,
          high: kline.high,
          low: kline.low,
          close: kline.close,
        });
      } else if (this.mode() === 'line' && this.lineSeries) {
        this.lineSeries.update({
          time: t,
          value: kline.close,
        });
      }
    });
  }

  ngAfterViewInit(): void {
    const el = this.chartHost.nativeElement;
    this.chart = createChart(el, {
      width: el.clientWidth || 600,
      height: el.clientHeight || 400,
      rightPriceScale: {
        borderVisible: false,
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        mode: 1,
      },
    });

    this.applyChartTheme(this.themeService.theme() === 'dark');
    this.renderSeries(this.mode(), this.ohlcData(), this.compareOverlays());

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (this.chart && entry.contentRect.width > 0) {
            this.chart.applyOptions({
              width: entry.contentRect.width,
              height: entry.contentRect.height,
            });
          }
        }
      });
      this.resizeObserver.observe(el);
    }
  }

  private applyChartTheme(isDark: boolean): void {
    this.chart?.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: isDark ? '#94a3b8' : '#475569',
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(226, 232, 240, 0.8)' },
        horzLines: { color: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(226, 232, 240, 0.8)' },
      },
    });
  }

  private renderSeries(
    chartMode: 'candlestick' | 'line',
    data: OhlcPoint[],
    overlays: CompareOverlaySeries[],
  ): void {
    if (!this.chart) return;

    // Clear previous series cleanly
    if (this.candleSeries) {
      this.chart.removeSeries(this.candleSeries);
      this.candleSeries = undefined;
    }
    if (this.lineSeries) {
      this.chart.removeSeries(this.lineSeries);
      this.lineSeries = undefined;
    }
    for (const s of this.overlaySeriesList) {
      this.chart.removeSeries(s);
    }
    this.overlaySeriesList = [];

    const isCompareMode = overlays.length > 0;

    // When comparing multiple assets, normalize primary & overlays to % change from start
    if (isCompareMode && data.length > 0) {
      const baseClose = data[0].close || 1;
      this.lineSeries = this.chart.addSeries(LineSeries, {
        color: '#38bdf8',
        lineWidth: 2,
        priceFormat: {
          type: 'custom',
          formatter: (val: number) => `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`,
        },
      });
      this.lineSeries.setData(
        data.map((d) => ({
          time: d.time as UTCTimestamp,
          value: ((d.close - baseClose) / baseClose) * 100,
        })),
      );

      for (const ov of overlays) {
        if (ov.points.length === 0) continue;
        const ovBase = ov.points[0].value || 1;
        const ovSeries = this.chart.addSeries(LineSeries, {
          color: ov.color,
          lineWidth: 2,
          title: ov.label,
        });
        ovSeries.setData(
          ov.points.map((p) => ({
            time: p.time as UTCTimestamp,
            value: ((p.value - ovBase) / ovBase) * 100,
          })),
        );
        this.overlaySeriesList.push(ovSeries);
      }

      this.chart.timeScale().fitContent();
      return;
    }

    if (chartMode === 'candlestick') {
      this.candleSeries = this.chart.addSeries(CandlestickSeries, {
        upColor: '#10b981',
        downColor: '#f43f5e',
        borderVisible: false,
        wickUpColor: '#10b981',
        wickDownColor: '#f43f5e',
      });
      this.candleSeries.setData(
        data.map((d) => ({
          time: d.time as UTCTimestamp,
          open: d.open,
          high: d.high,
          low: d.low,
          close: d.close,
        })),
      );
    } else {
      this.lineSeries = this.chart.addSeries(LineSeries, {
        color: '#38bdf8',
        lineWidth: 2,
      });
      this.lineSeries.setData(
        data.map((d) => ({
          time: d.time as UTCTimestamp,
          value: d.close,
        })),
      );
    }

    this.chart.timeScale().fitContent();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.chart?.remove();
  }
}
