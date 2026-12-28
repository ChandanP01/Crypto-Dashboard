import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PortfolioService } from '../../core/services/portfolio.service';
import { FlashPriceComponent } from '../../shared/components/flash-price.component';
import { CryptoAmountPipe } from '../../shared/pipes/crypto-amount.pipe';
import { PriceChangePipe } from '../../shared/pipes/price-change.pipe';

const ALLOCATION_COLORS = ['#38bdf8', '#10b981', '#f59e0b', '#a855f7', '#ec4899', '#64748b'];

@Component({
  selector: 'app-portfolio',
  standalone: true,
  imports: [RouterLink, DatePipe, FlashPriceComponent, CryptoAmountPipe, PriceChangePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-5">
      <!-- Header & Reset Action -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold">Paper-Trading Portfolio</h1>
          <p class="text-xs" style="color: var(--text-muted);">
            Live valuation powered by Binance WebSocket ticks · Persisted in browser localStorage
          </p>
        </div>

        @if (!confirmReset()) {
          <button
            type="button"
            (click)="confirmReset.set(true)"
            class="rounded-lg border px-3 py-1.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/10"
            style="border-color: var(--border-subtle);"
          >
            Reset Portfolio
          </button>
        } @else {
          <div class="flex items-center gap-2">
            <span class="text-xs text-rose-400">Reset to $100,000?</span>
            <button
              type="button"
              (click)="doReset()"
              class="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white"
            >
              Confirm
            </button>
            <button
              type="button"
              (click)="confirmReset.set(false)"
              class="rounded-lg border px-3 py-1.5 text-xs font-semibold"
              style="border-color: var(--border-subtle);"
            >
              Cancel
            </button>
          </div>
        }
      </div>

      <!-- KPI Summary Cards -->
      <section class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <p class="text-xs font-medium" style="color: var(--text-muted);">Total Portfolio Value</p>
          <div class="mt-1.5 flex items-baseline justify-between gap-2">
            <span class="font-mono-num text-xl font-bold">
              {{ portfolio.totalPortfolioValue() | cryptoAmount: '$' }}
            </span>
            <span
              class="font-mono-num text-xs font-semibold"
              [class.text-emerald-400]="portfolio.totalReturnPct() >= 0"
              [class.text-rose-400]="portfolio.totalReturnPct() < 0"
            >
              {{ portfolio.totalReturnPct() | priceChange }}
            </span>
          </div>
        </div>

        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <p class="text-xs font-medium" style="color: var(--text-muted);">Available Cash (USDT)</p>
          <p class="font-mono-num mt-1.5 text-xl font-bold text-sky-400">
            {{ portfolio.availableCash() | cryptoAmount: '$' }}
          </p>
        </div>

        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <p class="text-xs font-medium" style="color: var(--text-muted);">Unrealized P&amp;L</p>
          <div class="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              class="font-mono-num text-xl font-bold"
              [class.text-emerald-400]="portfolio.unrealizedPnl() >= 0"
              [class.text-rose-400]="portfolio.unrealizedPnl() < 0"
            >
              {{ portfolio.unrealizedPnl() >= 0 ? '+' : '' }}{{ portfolio.unrealizedPnl() | cryptoAmount: '$' }}
            </span>
            <span
              class="font-mono-num text-xs font-semibold"
              [class.text-emerald-400]="portfolio.unrealizedPnlPct() >= 0"
              [class.text-rose-400]="portfolio.unrealizedPnlPct() < 0"
            >
              {{ portfolio.unrealizedPnlPct() | priceChange }}
            </span>
          </div>
        </div>

        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <p class="text-xs font-medium" style="color: var(--text-muted);">Closed Trade Win Rate</p>
          <div class="mt-1.5 flex items-baseline justify-between gap-2">
            <span class="font-mono-num text-xl font-bold text-amber-400">
              {{ portfolio.winRate().toFixed(1) }}%
            </span>
            <span class="text-xs" style="color: var(--text-secondary);">
              {{ portfolio.trades().length }} Trades
            </span>
          </div>
        </div>
      </section>

      <!-- Allocation Donut + Holdings Table -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <!-- Allocation Donut Chart -->
        <section
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <h2 class="mb-4 text-sm font-bold">Asset Allocation</h2>
          <div class="flex flex-col items-center gap-4">
            <div
              class="relative h-44 w-44 rounded-full"
              [style.background]="donutGradient()"
            >
              <div
                class="absolute inset-6 flex flex-col items-center justify-center rounded-full"
                style="background-color: var(--bg-secondary);"
              >
                <span class="text-[11px]" style="color: var(--text-muted);">Equity</span>
                <span class="font-mono-num text-sm font-bold">
                  {{ portfolio.totalPortfolioValue() | cryptoAmount: '$' }}
                </span>
              </div>
            </div>

            <div class="w-full space-y-2">
              @for (slice of allocationSlices(); track slice.label) {
                <div class="flex items-center justify-between text-xs">
                  <div class="flex items-center gap-2">
                    <span class="h-2.5 w-2.5 rounded-full" [style.background-color]="slice.color"></span>
                    <span class="font-medium">{{ slice.label }}</span>
                  </div>
                  <span class="font-mono-num font-semibold" style="color: var(--text-secondary);">
                    {{ slice.pct.toFixed(1) }}%
                  </span>
                </div>
              }
            </div>
          </div>
        </section>

        <!-- Current Holdings -->
        <section
          class="overflow-hidden rounded-xl border"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <div class="border-b px-4 py-3" style="border-color: var(--border-subtle);">
            <h2 class="text-sm font-bold">Current Holdings</h2>
          </div>

          @if (portfolio.holdingsWithLivePnl().length > 0) {
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead
                  class="text-xs uppercase"
                  style="background-color: var(--bg-elevated); color: var(--text-muted);"
                >
                  <tr>
                    <th class="px-4 py-2.5">Asset</th>
                    <th class="px-4 py-2.5 text-right">Qty</th>
                    <th class="px-4 py-2.5 text-right">Avg Entry</th>
                    <th class="px-4 py-2.5 text-right">Live Price</th>
                    <th class="px-4 py-2.5 text-right">Value</th>
                    <th class="px-4 py-2.5 text-right">Unrealized P&amp;L</th>
                    <th class="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y" style="border-color: var(--border-subtle);">
                  @for (h of portfolio.holdingsWithLivePnl(); track h.coinId) {
                    <tr class="hover:bg-sky-500/5">
                      <td class="px-4 py-3">
                        <div class="flex items-center gap-2">
                          <img [src]="h.image" [alt]="h.name" class="h-6 w-6 rounded-full" />
                          <div>
                            <div class="font-semibold">{{ h.name }}</div>
                            <div class="text-xs uppercase" style="color: var(--text-muted);">{{ h.symbol }}</div>
                          </div>
                        </div>
                      </td>
                      <td class="font-mono-num px-4 py-3 text-right">{{ h.quantity.toFixed(5) }}</td>
                      <td class="font-mono-num px-4 py-3 text-right">{{ h.avgEntryPrice | cryptoAmount: '$' }}</td>
                      <td class="px-4 py-3 text-right">
                        <app-flash-price [price]="h.currentPrice" />
                      </td>
                      <td class="font-mono-num px-4 py-3 text-right font-semibold">
                        {{ h.marketValue | cryptoAmount: '$' }}
                      </td>
                      <td class="font-mono-num px-4 py-3 text-right">
                        <div
                          class="font-semibold"
                          [class.text-emerald-400]="h.unrealizedPnl >= 0"
                          [class.text-rose-400]="h.unrealizedPnl < 0"
                        >
                          {{ h.unrealizedPnl >= 0 ? '+' : '' }}{{ h.unrealizedPnl | cryptoAmount: '$' }}
                        </div>
                        <div
                          class="text-xs"
                          [class.text-emerald-400]="h.unrealizedPnlPct >= 0"
                          [class.text-rose-400]="h.unrealizedPnlPct < 0"
                        >
                          {{ h.unrealizedPnlPct | priceChange }}
                        </div>
                      </td>
                      <td class="px-4 py-3 text-right">
                        <a
                          [routerLink]="['/coin', h.symbol.toLowerCase()]"
                          class="rounded-md bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-400 hover:bg-sky-500/25"
                        >
                          Trade
                        </a>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <div class="p-8 text-center">
              <p class="text-sm" style="color: var(--text-secondary);">No open crypto positions yet.</p>
              <a routerLink="/coin/btc" class="mt-2 inline-block text-xs font-semibold text-sky-400 hover:underline">
                Open BTC Terminal to place your first paper trade →
              </a>
            </div>
          }
        </section>
      </div>

      <!-- Open Limit Orders -->
      @if (portfolio.openOrders().length > 0) {
        <section
          class="overflow-hidden rounded-xl border"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <div class="border-b px-4 py-3" style="border-color: var(--border-subtle);">
            <h2 class="text-sm font-bold">Open Limit Orders ({{ portfolio.openOrders().length }})</h2>
          </div>
          <div class="divide-y" style="border-color: var(--border-subtle);">
            @for (ord of portfolio.openOrders(); track ord.id) {
              <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div class="flex items-center gap-3">
                  <span
                    class="rounded px-2 py-0.5 text-xs font-bold uppercase"
                    [class.bg-emerald-500/15]="ord.side === 'buy'"
                    [class.text-emerald-400]="ord.side === 'buy'"
                    [class.bg-rose-500/15]="ord.side === 'sell'"
                    [class.text-rose-400]="ord.side === 'sell'"
                  >
                    {{ ord.side }}
                  </span>
                  <span class="font-semibold">{{ ord.symbol }}</span>
                  <span class="font-mono-num text-xs" style="color: var(--text-secondary);">
                    {{ ord.quantity }} @ {{ ord.limitPrice | cryptoAmount: '$' }}
                  </span>
                </div>
                <button
                  type="button"
                  (click)="portfolio.cancelLimitOrder(ord.id)"
                  class="rounded border px-2.5 py-1 text-xs font-semibold text-rose-400 hover:bg-rose-500/10"
                  style="border-color: var(--border-subtle);"
                >
                  Cancel
                </button>
              </div>
            }
          </div>
        </section>
      }

      <!-- Searchable Trade History Ledger -->
      <section
        class="overflow-hidden rounded-xl border"
        style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
      >
        <div
          class="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          style="border-color: var(--border-subtle);"
        >
          <h2 class="text-sm font-bold">Trade History Ledger</h2>
          <input
            type="text"
            [value]="tradeFilter()"
            (input)="onTradeFilter($event)"
            placeholder="Search symbol or side (buy/sell)..."
            class="rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-sky-500 sm:w-64"
            style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-primary);"
          />
        </div>

        @if (filteredTrades().length > 0) {
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead
                class="uppercase"
                style="background-color: var(--bg-elevated); color: var(--text-muted);"
              >
                <tr>
                  <th class="px-4 py-2.5">Time</th>
                  <th class="px-4 py-2.5">Asset</th>
                  <th class="px-4 py-2.5">Side / Type</th>
                  <th class="px-4 py-2.5 text-right">Quantity</th>
                  <th class="px-4 py-2.5 text-right">Fill Price</th>
                  <th class="px-4 py-2.5 text-right">Total (USDT)</th>
                  <th class="px-4 py-2.5 text-right">Realized P&amp;L</th>
                </tr>
              </thead>
              <tbody class="divide-y" style="border-color: var(--border-subtle);">
                @for (t of filteredTrades(); track t.id) {
                  <tr>
                    <td class="px-4 py-2.5" style="color: var(--text-muted);">
                      {{ t.timestamp | date: 'short' }}
                    </td>
                    <td class="px-4 py-2.5 font-semibold">{{ t.symbol }}</td>
                    <td class="px-4 py-2.5">
                      <span
                        class="rounded px-1.5 py-0.5 font-bold uppercase"
                        [class.bg-emerald-500/15]="t.side === 'buy'"
                        [class.text-emerald-400]="t.side === 'buy'"
                        [class.bg-rose-500/15]="t.side === 'sell'"
                        [class.text-rose-400]="t.side === 'sell'"
                      >
                        {{ t.side }} · {{ t.type }}
                      </span>
                    </td>
                    <td class="font-mono-num px-4 py-2.5 text-right">{{ t.quantity.toFixed(5) }}</td>
                    <td class="font-mono-num px-4 py-2.5 text-right">{{ t.price | cryptoAmount: '$' }}</td>
                    <td class="font-mono-num px-4 py-2.5 text-right font-semibold">
                      {{ t.totalUsd | cryptoAmount: '$' }}
                    </td>
                    <td class="font-mono-num px-4 py-2.5 text-right">
                      @if (t.realizedPnl !== undefined) {
                        <span
                          class="font-semibold"
                          [class.text-emerald-400]="t.realizedPnl >= 0"
                          [class.text-rose-400]="t.realizedPnl < 0"
                        >
                          {{ t.realizedPnl >= 0 ? '+' : '' }}{{ t.realizedPnl | cryptoAmount: '$' }}
                        </span>
                      } @else {
                        <span style="color: var(--text-muted);">—</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p class="p-6 text-center text-xs" style="color: var(--text-muted);">
            No trades recorded yet.
          </p>
        }
      </section>
    </div>
  `,
})
export class PortfolioComponent {
  readonly portfolio = inject(PortfolioService);

  readonly confirmReset = signal(false);
  readonly tradeFilter = signal('');

  readonly filteredTrades = computed(() => {
    const q = this.tradeFilter().trim().toLowerCase();
    const list = this.portfolio.trades();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.symbol.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.side.toLowerCase().includes(q),
    );
  });

  readonly allocationSlices = computed(() => {
    const total = this.portfolio.totalPortfolioValue();
    if (total <= 0) return [{ label: 'USDT Cash', pct: 100, color: '#334155' }];

    const slices = this.portfolio.holdingsWithLivePnl().map((h, i) => ({
      label: h.symbol,
      pct: h.allocationPct,
      color: ALLOCATION_COLORS[i % ALLOCATION_COLORS.length],
    }));

    const cashPct = (this.portfolio.availableCash() / total) * 100;
    slices.push({ label: 'USDT Cash', pct: cashPct, color: '#334155' });
    return slices.filter((s) => s.pct > 0.1);
  });

  readonly donutGradient = computed(() => {
    let cursor = 0;
    const stops = this.allocationSlices().map((s) => {
      const start = cursor;
      cursor += s.pct;
      return `${s.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
    });
    return `conic-gradient(${stops.join(', ')})`;
  });

  onTradeFilter(event: Event): void {
    this.tradeFilter.set((event.target as HTMLInputElement).value);
  }

  doReset(): void {
    this.portfolio.resetPortfolio();
    this.confirmReset.set(false);
  }
}
