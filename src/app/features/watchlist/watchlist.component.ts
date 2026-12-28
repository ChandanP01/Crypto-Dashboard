import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../core/services/alert.service';
import { BinanceWsService } from '../../core/services/binance-ws.service';
import { CoinGeckoService } from '../../core/services/coingecko.service';
import { FlashPriceComponent } from '../../shared/components/flash-price.component';
import { CompactNumberPipe } from '../../shared/pipes/compact-number.pipe';
import { CryptoAmountPipe } from '../../shared/pipes/crypto-amount.pipe';
import { PriceChangePipe } from '../../shared/pipes/price-change.pipe';

@Component({
  selector: 'app-watchlist',
  standalone: true,
  imports: [
    RouterLink,
    DatePipe,
    FlashPriceComponent,
    CompactNumberPipe,
    CryptoAmountPipe,
    PriceChangePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <!-- Watchlist Header -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold">Watchlist &amp; Price Alerts</h1>
          <p class="text-xs" style="color: var(--text-muted);">
            Real-time WebSocket monitoring with Web Notifications &amp; in-app alerts
          </p>
        </div>

        <button
          type="button"
          (click)="enableBrowserNotifications()"
          class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:border-sky-500/50"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          Notification Status: {{ notificationStatus() }}
        </button>
      </div>

      <!-- Starred Coins Grid -->
      <section>
        <h2 class="mb-3 text-sm font-bold uppercase tracking-wider" style="color: var(--text-muted);">
          Pinned Assets ({{ watchlistedCoins().length }})
        </h2>
        @if (watchlistedCoins().length > 0) {
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            @for (coin of watchlistedCoins(); track coin.id) {
              <div
                class="flex flex-col justify-between rounded-xl border p-4 transition hover:border-sky-500/40"
                style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
              >
                <div class="flex items-start justify-between">
                  <a [routerLink]="['/coin', coin.symbol.toLowerCase()]" class="flex items-center gap-2.5">
                    <img [src]="coin.image" [alt]="coin.name" class="h-8 w-8 rounded-full" />
                    <div>
                      <div class="font-bold">{{ coin.name }}</div>
                      <div class="text-xs uppercase" style="color: var(--text-muted);">{{ coin.symbol }}/USDT</div>
                    </div>
                  </a>
                  <button
                    type="button"
                    (click)="alertService.toggleWatchlist(coin.id, coin.name)"
                    class="text-lg text-amber-400 transition hover:scale-110"
                    title="Remove from watchlist"
                  >
                    ★
                  </button>
                </div>

                <div class="mt-4 flex items-baseline justify-between">
                  <span class="text-lg font-bold">
                    <app-flash-price [price]="coin.livePrice" />
                  </span>
                  <span
                    class="font-mono-num rounded-md px-2 py-0.5 text-xs font-semibold"
                    [class.bg-emerald-500/15]="coin.liveChange24h >= 0"
                    [class.text-emerald-400]="coin.liveChange24h >= 0"
                    [class.bg-rose-500/15]="coin.liveChange24h < 0"
                    [class.text-rose-400]="coin.liveChange24h < 0"
                  >
                    {{ coin.liveChange24h | priceChange }}
                  </span>
                </div>

                <div class="mt-3 flex items-center justify-between border-t pt-2.5 text-xs" style="border-color: var(--border-subtle); color: var(--text-muted);">
                  <span>MCap {{ coin.market_cap | compactNumber }}</span>
                  <a [routerLink]="['/coin', coin.symbol.toLowerCase()]" class="font-semibold text-sky-400 hover:underline">
                    Open Terminal →
                  </a>
                </div>
              </div>
            }
          </div>
        } @else {
          <div
            class="rounded-xl border p-8 text-center"
            style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
          >
            <p class="text-sm" style="color: var(--text-secondary);">Your watchlist is empty.</p>
            <a routerLink="/" class="mt-2 inline-block text-xs font-semibold text-sky-400 hover:underline">
              Star coins from the Market Overview →
            </a>
          </div>
        }
      </section>

      <!-- Price Alerts Creator & List -->
      <section class="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <h2 class="mb-3 text-sm font-bold">Create Price Alert</h2>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs" style="color: var(--text-muted);">Asset</label>
              <select
                [value]="selectedCoinId()"
                (change)="onSelectCoin($event)"
                class="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-sky-500"
                style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-primary);"
              >
                @for (c of coingecko.coins().slice(0, 50); track c.id) {
                  <option [value]="c.id">{{ c.name }} ({{ c.symbol.toUpperCase() }})</option>
                }
              </select>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="mb-1 block text-xs" style="color: var(--text-muted);">Condition</label>
                <select
                  [value]="condition()"
                  (change)="onConditionChange($event)"
                  class="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-sky-500"
                  style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-primary);"
                >
                  <option value="above">Crosses Above</option>
                  <option value="below">Drops Below</option>
                </select>
              </div>
              <div>
                <label class="mb-1 block text-xs" style="color: var(--text-muted);">Target (USDT)</label>
                <input
                  type="number"
                  step="any"
                  [value]="targetPrice()"
                  (input)="onTargetPrice($event)"
                  placeholder="100000"
                  class="font-mono-num w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-sky-500"
                  style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-primary);"
                />
              </div>
            </div>

            <button
              type="button"
              (click)="createAlert()"
              class="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110"
            >
              Add Price Alert
            </button>
          </div>
        </div>

        <div
          class="overflow-hidden rounded-xl border"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <div
            class="flex items-center justify-between border-b px-4 py-3"
            style="border-color: var(--border-subtle);"
          >
            <h2 class="text-sm font-bold">Configured Alerts ({{ alertService.alerts().length }})</h2>
            <button
              type="button"
              (click)="alertService.clearTriggeredAlerts()"
              class="text-xs font-semibold text-sky-400 hover:underline"
            >
              Clear Triggered
            </button>
          </div>

          @if (alertService.alerts().length > 0) {
            <div class="divide-y" style="border-color: var(--border-subtle);">
              @for (a of alertService.alerts(); track a.id) {
                <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div class="flex items-center gap-3">
                    <span
                      class="rounded px-2 py-0.5 text-[11px] font-bold uppercase"
                      [class.bg-amber-500/20]="!a.triggered"
                      [class.text-amber-400]="!a.triggered"
                      [class.bg-emerald-500/20]="a.triggered"
                      [class.text-emerald-400]="a.triggered"
                    >
                      {{ a.triggered ? 'Triggered' : 'Watching' }}
                    </span>
                    <span class="font-bold">{{ a.symbol }}</span>
                    <span class="text-xs" style="color: var(--text-secondary);">
                      {{ a.condition === 'above' ? '≥' : '≤' }}
                      <span class="font-mono-num font-semibold">{{ a.targetPrice | cryptoAmount: '$' }}</span>
                    </span>
                  </div>

                  <div class="flex items-center gap-3">
                    <span class="text-xs" style="color: var(--text-muted);">
                      {{ (a.triggeredAt ?? a.createdAt) | date: 'short' }}
                    </span>
                    <button
                      type="button"
                      (click)="alertService.removeAlert(a.id)"
                      class="text-xs font-semibold text-rose-400 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              }
            </div>
          } @else {
            <p class="p-8 text-center text-xs" style="color: var(--text-muted);">
              No price alerts set. Add one to receive instant notifications on live WebSocket ticks.
            </p>
          }
        </div>
      </section>
    </div>
  `,
})
export class WatchlistComponent {
  readonly alertService = inject(AlertService);
  readonly coingecko = inject(CoinGeckoService);
  private readonly binanceWs = inject(BinanceWsService);

  readonly selectedCoinId = signal('bitcoin');
  readonly condition = signal<'above' | 'below'>('above');
  readonly targetPrice = signal('');
  readonly notificationStatus = signal<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  readonly watchlistedCoins = computed(() => {
    const ids = new Set(this.alertService.watchlistIds());
    const tickers = this.binanceWs.tickersMap();

    return this.coingecko
      .coins()
      .filter((c) => ids.has(c.id))
      .map((c) => {
        const ws = tickers.get(c.symbol.toUpperCase());
        return {
          ...c,
          livePrice: ws?.close ?? c.current_price,
          liveChange24h: ws?.changePct ?? c.price_change_percentage_24h ?? 0,
        };
      });
  });

  onSelectCoin(event: Event): void {
    this.selectedCoinId.set((event.target as HTMLSelectElement).value);
  }

  onConditionChange(event: Event): void {
    const val = (event.target as HTMLSelectElement).value;
    this.condition.set(val === 'below' ? 'below' : 'above');
  }

  onTargetPrice(event: Event): void {
    this.targetPrice.set((event.target as HTMLInputElement).value);
  }

  createAlert(): void {
    const price = Number(this.targetPrice());
    if (!Number.isFinite(price) || price <= 0) return;

    const coin = this.coingecko.coins().find((c) => c.id === this.selectedCoinId());
    if (!coin) return;

    this.alertService.addAlert(coin, price, this.condition());
    this.targetPrice.set('');
  }

  async enableBrowserNotifications(): Promise<void> {
    const perm = await this.alertService.requestNotificationPermission();
    this.notificationStatus.set(perm);
  }
}
