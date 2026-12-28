import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { CoinMarket, KlineUpdate, OrderBookSnapshot, OrderSide, OrderType } from '../../core/models/crypto.models';
import { AlertService } from '../../core/services/alert.service';
import { BinanceWsService } from '../../core/services/binance-ws.service';
import { CoinGeckoService } from '../../core/services/coingecko.service';
import { PortfolioService } from '../../core/services/portfolio.service';
import { FlashPriceComponent } from '../../shared/components/flash-price.component';
import {
  CompareOverlaySeries,
  TradingChartComponent,
} from '../../shared/components/trading-chart.component';
import { CompactNumberPipe } from '../../shared/pipes/compact-number.pipe';
import { CryptoAmountPipe } from '../../shared/pipes/crypto-amount.pipe';
import { PriceChangePipe } from '../../shared/pipes/price-change.pipe';

type TimeframeKey = '1D' | '7D' | '1M' | '1Y';

const TIMEFRAME_CONFIG: Record<
  TimeframeKey,
  { days: 1 | 7 | 30 | 365; kline: '15m' | '1h' | '4h' | '1d' }
> = {
  '1D': { days: 1, kline: '15m' },
  '7D': { days: 7, kline: '1h' },
  '1M': { days: 30, kline: '4h' },
  '1Y': { days: 365, kline: '1d' },
};

const COMPARE_CANDIDATES = [
  { id: 'bitcoin', symbol: 'BTC', color: '#f59e0b' },
  { id: 'ethereum', symbol: 'ETH', color: '#a855f7' },
  { id: 'solana', symbol: 'SOL', color: '#10b981' },
  { id: 'binancecoin', symbol: 'BNB', color: '#ec4899' },
];

@Component({
  selector: 'app-coin-detail',
  standalone: true,
  imports: [
    RouterLink,
    FlashPriceComponent,
    TradingChartComponent,
    CompactNumberPipe,
    CryptoAmountPipe,
    PriceChangePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (coin(); as asset) {
      <div class="space-y-4">
        <!-- Breadcrumb & Asset Header -->
        <section
          class="flex flex-col gap-4 rounded-xl border p-4 lg:flex-row lg:items-center lg:justify-between"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <div class="flex items-center gap-3.5">
            <a
              routerLink="/"
              class="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:border-sky-500/50"
              style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-secondary);"
            >
              ← Markets
            </a>
            <img [src]="asset.image" [alt]="asset.name" class="h-9 w-9 rounded-full" />
            <div>
              <div class="flex items-center gap-2">
                <h1 class="text-lg font-bold">{{ asset.name }}</h1>
                <span
                  class="rounded px-1.5 py-0.5 text-xs font-semibold uppercase"
                  style="background-color: var(--bg-elevated); color: var(--text-muted);"
                >
                  {{ asset.symbol }}/USDT
                </span>
                <button
                  type="button"
                  (click)="alertService.toggleWatchlist(asset.id, asset.name)"
                  class="text-base transition hover:scale-110"
                  [class.text-amber-400]="alertService.isWatchlisted(asset.id)"
                  [style.color]="alertService.isWatchlisted(asset.id) ? '' : 'var(--text-muted)'"
                  title="Toggle Watchlist"
                >
                  {{ alertService.isWatchlisted(asset.id) ? '★' : '☆' }}
                </button>
              </div>
              <p class="text-xs" style="color: var(--text-muted);">Rank #{{ asset.market_cap_rank || '-' }}</p>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-4 sm:flex sm:flex-wrap sm:items-center sm:gap-6">
            <div>
              <span class="block text-[11px] uppercase" style="color: var(--text-muted);">Live Price</span>
              <span class="text-lg font-bold">
                <app-flash-price [price]="livePrice()" />
              </span>
            </div>
            <div>
              <span class="block text-[11px] uppercase" style="color: var(--text-muted);">24h Change</span>
              <span
                class="font-mono-num text-sm font-semibold"
                [class.text-emerald-400]="liveChange24h() >= 0"
                [class.text-rose-400]="liveChange24h() < 0"
              >
                {{ liveChange24h() | priceChange }}
              </span>
            </div>
            <div>
              <span class="block text-[11px] uppercase" style="color: var(--text-muted);">24h Volume</span>
              <span class="font-mono-num text-sm font-semibold">
                {{ asset.total_volume | compactNumber }}
              </span>
            </div>
            <div>
              <span class="block text-[11px] uppercase" style="color: var(--text-muted);">Market Cap</span>
              <span class="font-mono-num text-sm font-semibold">
                {{ asset.market_cap | compactNumber }}
              </span>
            </div>
          </div>
        </section>

        <!-- Main Terminal Grid: Chart | Order Book | Paper Trading -->
        <div class="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px_330px]">
          <!-- Left: Interactive Chart -->
          <section
            class="flex flex-col rounded-xl border p-4"
            style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
          >
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1 rounded-lg p-1" style="background-color: var(--bg-elevated);">
                @for (tf of timeframes; track tf) {
                  <button
                    type="button"
                    (click)="timeframe.set(tf)"
                    class="rounded-md px-2.5 py-1 text-xs font-semibold transition"
                    [class.bg-sky-500]="timeframe() === tf"
                    [class.text-slate-950]="timeframe() === tf"
                    [style.color]="timeframe() === tf ? '' : 'var(--text-secondary)'"
                  >
                    {{ tf }}
                  </button>
                }
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <!-- Multi-Asset Compare Toggles -->
                <div class="flex items-center gap-1">
                  <span class="text-[11px] font-medium" style="color: var(--text-muted);">Compare:</span>
                  @for (cand of availableCompareCoins(); track cand.id) {
                    <button
                      type="button"
                      (click)="toggleCompare(cand.id)"
                      class="rounded-md border px-2 py-1 text-[11px] font-semibold transition"
                      [class.border-sky-400]="compareIds().includes(cand.id)"
                      [class.bg-sky-500/15]="compareIds().includes(cand.id)"
                      [class.text-sky-400]="compareIds().includes(cand.id)"
                      [style.border-color]="compareIds().includes(cand.id) ? '' : 'var(--border-subtle)'"
                      [style.color]="compareIds().includes(cand.id) ? '' : 'var(--text-secondary)'"
                    >
                      {{ cand.symbol }}
                    </button>
                  }
                </div>

                <!-- Candlestick / Line Toggle -->
                <div class="flex items-center gap-1 rounded-lg p-1" style="background-color: var(--bg-elevated);">
                  <button
                    type="button"
                    (click)="chartMode.set('candlestick')"
                    class="rounded-md px-2.5 py-1 text-xs font-semibold transition"
                    [class.bg-sky-500]="chartMode() === 'candlestick'"
                    [class.text-slate-950]="chartMode() === 'candlestick'"
                    [style.color]="chartMode() === 'candlestick' ? '' : 'var(--text-secondary)'"
                  >
                    Candles
                  </button>
                  <button
                    type="button"
                    (click)="chartMode.set('line')"
                    class="rounded-md px-2.5 py-1 text-xs font-semibold transition"
                    [class.bg-sky-500]="chartMode() === 'line'"
                    [class.text-slate-950]="chartMode() === 'line'"
                    [style.color]="chartMode() === 'line' ? '' : 'var(--text-secondary)'"
                  >
                    Line
                  </button>
                </div>
              </div>
            </div>

            @if (compareIds().length > 0) {
              <div class="mb-2 flex items-center gap-3 text-[11px]" style="color: var(--text-muted);">
                <span>Normalized % Performance:</span>
                <span class="font-semibold text-sky-400">{{ asset.symbol.toUpperCase() }}</span>
                @for (ov of compareOverlays(); track ov.label) {
                  <span class="font-semibold" [style.color]="ov.color">{{ ov.label }}</span>
                }
              </div>
            }

            <app-trading-chart
              [mode]="chartMode()"
              [ohlcData]="ohlcData()"
              [liveKline]="liveKline()"
              [compareOverlays]="compareOverlays()"
            />
          </section>

          <!-- Middle: Live Order Book Depth -->
          <section
            class="flex flex-col rounded-xl border p-4"
            style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
          >
            <div class="mb-3 flex items-center justify-between">
              <h2 class="text-sm font-bold">Order Book</h2>
              <span class="font-mono-num text-[11px]" style="color: var(--text-muted);">
                Spread {{ orderBook().spreadPct.toFixed(3) }}%
              </span>
            </div>

            <div class="mb-1.5 grid grid-cols-3 text-[11px] font-semibold uppercase" style="color: var(--text-muted);">
              <span>Price (USDT)</span>
              <span class="text-right">Size</span>
              <span class="text-right">Total</span>
            </div>

            <!-- Asks (Sells) - reversed so best ask is nearest spread -->
            <div class="space-y-0.5">
              @for (ask of reversedAsks(); track $index) {
                <button
                  type="button"
                  (click)="prefillLimitPrice(ask.price)"
                  class="relative grid w-full grid-cols-3 items-center overflow-hidden rounded px-1.5 py-0.5 text-left text-xs transition hover:brightness-125"
                >
                  <span
                    class="pointer-events-none absolute inset-y-0 right-0 bg-rose-500/15"
                    [style.width.%]="ask.depthPct"
                  ></span>
                  <span class="font-mono-num relative z-10 font-medium text-rose-400">
                    {{ ask.price | cryptoAmount }}
                  </span>
                  <span class="font-mono-num relative z-10 text-right" style="color: var(--text-secondary);">
                    {{ ask.quantity.toFixed(3) }}
                  </span>
                  <span class="font-mono-num relative z-10 text-right" style="color: var(--text-muted);">
                    {{ ask.total.toFixed(2) }}
                  </span>
                </button>
              } @empty {
                <p class="py-4 text-center text-xs" style="color: var(--text-muted);">
                  Connecting to Binance depth...
                </p>
              }
            </div>

            <!-- Mid Spread Divider -->
            <div
              class="my-2 flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              style="background-color: var(--bg-elevated);"
            >
              <span class="font-mono-num">{{ livePrice() | cryptoAmount: '$' }}</span>
              <span class="font-mono-num text-[11px]" style="color: var(--text-muted);">
                Δ {{ orderBook().spread | cryptoAmount: '$' }}
              </span>
            </div>

            <!-- Bids (Buys) -->
            <div class="space-y-0.5">
              @for (bid of orderBook().bids; track $index) {
                <button
                  type="button"
                  (click)="prefillLimitPrice(bid.price)"
                  class="relative grid w-full grid-cols-3 items-center overflow-hidden rounded px-1.5 py-0.5 text-left text-xs transition hover:brightness-125"
                >
                  <span
                    class="pointer-events-none absolute inset-y-0 right-0 bg-emerald-500/15"
                    [style.width.%]="bid.depthPct"
                  ></span>
                  <span class="font-mono-num relative z-10 font-medium text-emerald-400">
                    {{ bid.price | cryptoAmount }}
                  </span>
                  <span class="font-mono-num relative z-10 text-right" style="color: var(--text-secondary);">
                    {{ bid.quantity.toFixed(3) }}
                  </span>
                  <span class="font-mono-num relative z-10 text-right" style="color: var(--text-muted);">
                    {{ bid.total.toFixed(2) }}
                  </span>
                </button>
              }
            </div>
          </section>

          <!-- Right: Paper-Trading Ticket + Quick Alert -->
          <div class="space-y-4">
            <section
              class="rounded-xl border p-4"
              style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
            >
              <div class="mb-3 flex items-center justify-between">
                <h2 class="text-sm font-bold">Paper Trade</h2>
                <span class="text-[11px]" style="color: var(--text-muted);">Simulated USDT</span>
              </div>

              <!-- Buy / Sell Tabs -->
              <div class="mb-3 grid grid-cols-2 gap-1 rounded-lg p-1" style="background-color: var(--bg-elevated);">
                <button
                  type="button"
                  (click)="orderSide.set('buy')"
                  class="rounded-md py-1.5 text-xs font-bold transition"
                  [class.bg-emerald-500]="orderSide() === 'buy'"
                  [class.text-slate-950]="orderSide() === 'buy'"
                  [style.color]="orderSide() === 'buy' ? '' : 'var(--text-secondary)'"
                >
                  Buy {{ asset.symbol.toUpperCase() }}
                </button>
                <button
                  type="button"
                  (click)="orderSide.set('sell')"
                  class="rounded-md py-1.5 text-xs font-bold transition"
                  [class.bg-rose-500]="orderSide() === 'sell'"
                  [class.text-white]="orderSide() === 'sell'"
                  [style.color]="orderSide() === 'sell' ? '' : 'var(--text-secondary)'"
                >
                  Sell {{ asset.symbol.toUpperCase() }}
                </button>
              </div>

              <!-- Market / Limit Toggle -->
              <div class="mb-3 flex gap-2 text-xs font-semibold">
                <button
                  type="button"
                  (click)="orderType.set('market')"
                  class="border-b-2 pb-1 transition"
                  [class.border-sky-400]="orderType() === 'market'"
                  [class.text-sky-400]="orderType() === 'market'"
                  [class.border-transparent]="orderType() !== 'market'"
                >
                  Market
                </button>
                <button
                  type="button"
                  (click)="selectLimitMode()"
                  class="border-b-2 pb-1 transition"
                  [class.border-sky-400]="orderType() === 'limit'"
                  [class.text-sky-400]="orderType() === 'limit'"
                  [class.border-transparent]="orderType() !== 'limit'"
                >
                  Limit
                </button>
              </div>

              <div class="space-y-3">
                <div class="flex items-center justify-between text-xs" style="color: var(--text-muted);">
                  <span>Available</span>
                  @if (orderSide() === 'buy') {
                    <span class="font-mono-num font-semibold" style="color: var(--text-primary);">
                      {{ portfolio.availableCash() | cryptoAmount: '$' }} USDT
                    </span>
                  } @else {
                    <span class="font-mono-num font-semibold" style="color: var(--text-primary);">
                      {{ holdingQty().toFixed(6) }} {{ asset.symbol.toUpperCase() }}
                    </span>
                  }
                </div>

                @if (orderType() === 'limit') {
                  <div>
                    <label class="mb-1 block text-xs" style="color: var(--text-muted);">Limit Price (USDT)</label>
                    <input
                      type="number"
                      step="any"
                      [value]="limitPriceInput()"
                      (input)="onLimitPriceInput($event)"
                      class="font-mono-num w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-sky-500"
                      style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-primary);"
                    />
                  </div>
                }

                <div>
                  <label class="mb-1 block text-xs" style="color: var(--text-muted);">
                    Quantity ({{ asset.symbol.toUpperCase() }})
                  </label>
                  <input
                    type="number"
                    step="any"
                    [value]="quantityInput()"
                    (input)="onQuantityInput($event)"
                    placeholder="0.00"
                    class="font-mono-num w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-sky-500"
                    style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-primary);"
                  />
                </div>

                <!-- Quick % Allocation Buttons -->
                <div class="grid grid-cols-4 gap-1.5">
                  @for (pct of [0.25, 0.5, 0.75, 1]; track pct) {
                    <button
                      type="button"
                      (click)="applyPercent(pct)"
                      class="rounded border py-1 text-[11px] font-semibold transition hover:border-sky-500/50"
                      style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-secondary);"
                    >
                      {{ pct * 100 }}%
                    </button>
                  }
                </div>

                <div
                  class="flex items-center justify-between rounded-lg px-3 py-2 text-xs"
                  style="background-color: var(--bg-elevated);"
                >
                  <span style="color: var(--text-muted);">Est. Total</span>
                  <span class="font-mono-num font-bold">
                    {{ estimatedTotalUsd() | cryptoAmount: '$' }} USDT
                  </span>
                </div>

                @if (orderError()) {
                  <p class="text-xs font-medium text-rose-400">{{ orderError() }}</p>
                }

                <button
                  type="button"
                  (click)="submitOrder(asset)"
                  class="w-full rounded-xl py-2.5 text-sm font-bold transition hover:brightness-110"
                  [class.bg-emerald-500]="orderSide() === 'buy'"
                  [class.text-slate-950]="orderSide() === 'buy'"
                  [class.bg-rose-500]="orderSide() === 'sell'"
                  [class.text-white]="orderSide() === 'sell'"
                >
                  {{ orderSide() === 'buy' ? 'Buy' : 'Sell' }} {{ asset.symbol.toUpperCase() }}
                  ({{ orderType() === 'market' ? 'Market' : 'Limit' }})
                </button>
              </div>
            </section>

            <!-- Quick Price Alert Widget -->
            <section
              class="rounded-xl border p-4"
              style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
            >
              <h3 class="mb-2 text-xs font-bold uppercase tracking-wider" style="color: var(--text-muted);">
                Quick Price Alert
              </h3>
              <div class="flex gap-2">
                <input
                  type="number"
                  step="any"
                  [value]="alertPriceInput()"
                  (input)="onAlertPriceInput($event)"
                  [placeholder]="livePrice().toString()"
                  class="font-mono-num min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-sky-500"
                  style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-primary);"
                />
                <button
                  type="button"
                  (click)="createQuickAlert(asset)"
                  class="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-400 transition hover:bg-amber-500/30"
                >
                  Notify Me
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    } @else {
      <div class="rounded-xl border p-10 text-center" style="background-color: var(--bg-secondary); border-color: var(--border-subtle);">
        <p class="text-sm" style="color: var(--text-secondary);">Asset not found.</p>
        <a routerLink="/" class="mt-3 inline-block text-sm font-semibold text-sky-400 hover:underline">
          Return to Markets
        </a>
      </div>
    }
  `,
})
export class CoinDetailComponent {
  private readonly coingecko = inject(CoinGeckoService);
  private readonly binanceWs = inject(BinanceWsService);
  readonly portfolio = inject(PortfolioService);
  readonly alertService = inject(AlertService);

  /** Route param bound via withComponentInputBinding() */
  readonly symbol = input.required<string>();

  readonly timeframe = signal<TimeframeKey>('1D');
  readonly chartMode = signal<'candlestick' | 'line'>('candlestick');
  readonly timeframes: TimeframeKey[] = ['1D', '7D', '1M', '1Y'];
  readonly compareIds = signal<string[]>([]);

  readonly orderSide = signal<OrderSide>('buy');
  readonly orderType = signal<OrderType>('market');
  readonly quantityInput = signal<string>('0.1');
  readonly limitPriceInput = signal<string>('');
  readonly alertPriceInput = signal<string>('');
  readonly orderError = signal<string>('');

  readonly coin = computed(() => this.coingecko.findCoin(this.symbol()));

  readonly livePrice = computed(() => {
    const c = this.coin();
    if (!c) return 0;
    const ws = this.binanceWs.tickersMap().get(c.symbol.toUpperCase());
    return ws?.close ?? c.current_price;
  });

  readonly liveChange24h = computed(() => {
    const c = this.coin();
    if (!c) return 0;
    const ws = this.binanceWs.tickersMap().get(c.symbol.toUpperCase());
    return ws?.changePct ?? c.price_change_percentage_24h ?? 0;
  });

  readonly holdingQty = computed(() => {
    const c = this.coin();
    return c ? this.portfolio.getHoldingQuantity(c.id) : 0;
  });

  readonly availableCompareCoins = computed(() => {
    const currentId = this.coin()?.id;
    return COMPARE_CANDIDATES.filter((c) => c.id !== currentId);
  });

  readonly executionPrice = computed(() => {
    if (this.orderType() === 'limit') {
      const parsed = Number(this.limitPriceInput());
      return Number.isFinite(parsed) && parsed > 0 ? parsed : this.livePrice();
    }
    return this.livePrice();
  });

  readonly estimatedTotalUsd = computed(() => {
    const qty = Number(this.quantityInput());
    if (!Number.isFinite(qty) || qty <= 0) return 0;
    return qty * this.executionPrice();
  });

  // Reactive OHLC stream tied to coin + timeframe
  readonly ohlcData = toSignal(
    toObservable(computed(() => ({ coin: this.coin(), tf: this.timeframe() }))).pipe(
      switchMap(({ coin, tf }) => {
        if (!coin) return of([]);
        return this.coingecko.getCoinOhlc(coin.id, TIMEFRAME_CONFIG[tf].days, coin.current_price);
      }),
    ),
    { initialValue: [] },
  );

  // Live Binance Kline stream
  readonly liveKline = toSignal<KlineUpdate | null>(
    toObservable(computed(() => ({ sym: this.symbol(), tf: this.timeframe() }))).pipe(
      switchMap(({ sym, tf }) => this.binanceWs.getKline$(sym, TIMEFRAME_CONFIG[tf].kline)),
      catchError(() => of(null)),
    ),
    { initialValue: null },
  );

  // Live Binance @depth20@100ms order book stream
  readonly orderBook = toSignal(
    toObservable(this.symbol).pipe(
      switchMap((sym) => this.binanceWs.getOrderBook$(sym)),
    ),
    {
      initialValue: {
        bids: [],
        asks: [],
        spread: 0,
        spreadPct: 0,
        lastUpdateId: 0,
      } as OrderBookSnapshot,
    },
  );

  readonly reversedAsks = computed(() => [...this.orderBook().asks].reverse());

  // Multi-asset comparison overlays
  readonly compareOverlays = toSignal(
    toObservable(computed(() => ({ ids: this.compareIds(), tf: this.timeframe() }))).pipe(
      switchMap(({ ids, tf }) => {
        if (ids.length === 0) return of([] as CompareOverlaySeries[]);
        const days = TIMEFRAME_CONFIG[tf].days;
        return forkJoin(
          ids.map((id) => {
            const meta = COMPARE_CANDIDATES.find((c) => c.id === id);
            return this.coingecko.getMarketChart(id, days).pipe(
              map((points) => ({
                label: meta?.symbol ?? id.toUpperCase(),
                color: meta?.color ?? '#a855f7',
                points,
              })),
            );
          }),
        );
      }),
    ),
    { initialValue: [] as CompareOverlaySeries[] },
  );

  constructor() {
    effect(() => {
      // Clear error when switching symbol or side
      this.symbol();
      this.orderSide();
      this.orderError.set('');
    });
  }

  toggleCompare(coinId: string): void {
    this.compareIds.update((list) => {
      if (list.includes(coinId)) {
        return list.filter((id) => id !== coinId);
      }
      // Allow up to 2 overlay comparisons
      return [...list.slice(-1), coinId];
    });
  }

  selectLimitMode(): void {
    this.orderType.set('limit');
    if (!this.limitPriceInput()) {
      this.limitPriceInput.set(this.livePrice().toString());
    }
  }

  prefillLimitPrice(price: number): void {
    this.orderType.set('limit');
    this.limitPriceInput.set(price.toString());
  }

  onQuantityInput(event: Event): void {
    this.quantityInput.set((event.target as HTMLInputElement).value);
    this.orderError.set('');
  }

  onLimitPriceInput(event: Event): void {
    this.limitPriceInput.set((event.target as HTMLInputElement).value);
    this.orderError.set('');
  }

  onAlertPriceInput(event: Event): void {
    this.alertPriceInput.set((event.target as HTMLInputElement).value);
  }

  applyPercent(pct: number): void {
    const price = this.executionPrice();
    if (price <= 0) return;

    if (this.orderSide() === 'buy') {
      const spendUsd = this.portfolio.availableCash() * pct * 0.9999;
      const qty = spendUsd / price;
      this.quantityInput.set(qty.toFixed(6));
    } else {
      const qty = this.holdingQty() * pct;
      this.quantityInput.set(qty.toFixed(6));
    }
    this.orderError.set('');
  }

  submitOrder(asset: CoinMarket): void {
    const qty = Number(this.quantityInput());
    const result = this.portfolio.placeOrder({
      coin: asset,
      side: this.orderSide(),
      type: this.orderType(),
      quantity: qty,
      executionPrice: this.executionPrice(),
    });
    if (!result.ok) {
      this.orderError.set(result.error ?? 'Order failed.');
    } else {
      this.orderError.set('');
    }
  }

  createQuickAlert(asset: CoinMarket): void {
    const target = Number(this.alertPriceInput());
    if (!Number.isFinite(target) || target <= 0) return;
    const condition = target >= this.livePrice() ? 'above' : 'below';
    this.alertService.addAlert(asset, target, condition);
    this.alertPriceInput.set('');
  }
}
