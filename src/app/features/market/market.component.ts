import { ScrollingModule } from '@angular/cdk/scrolling';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { FALLBACK_GLOBAL_DATA } from '../../core/data/fallback-coins';
import { CoinCategory, CoinMarket } from '../../core/models/crypto.models';
import { AlertService } from '../../core/services/alert.service';
import { BinanceWsService } from '../../core/services/binance-ws.service';
import { CoinGeckoService } from '../../core/services/coingecko.service';
import { FlashPriceComponent } from '../../shared/components/flash-price.component';
import { CompactNumberPipe } from '../../shared/pipes/compact-number.pipe';
import { CryptoAmountPipe } from '../../shared/pipes/crypto-amount.pipe';
import { PriceChangePipe } from '../../shared/pipes/price-change.pipe';

interface LiveCoinRow extends CoinMarket {
  livePrice: number;
  liveChange24h: number;
  isLiveWs: boolean;
}

type SortKey = 'rank' | 'name' | 'price' | 'change24h' | 'volume' | 'marketCap';

const MARQUEE_SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'];

@Component({
  selector: 'app-market',
  standalone: true,
  imports: [
    ScrollingModule,
    RouterLink,
    FlashPriceComponent,
    CompactNumberPipe,
    PriceChangePipe,
    CryptoAmountPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-5">
      <!-- Top Live Ticker Marquee Bar -->
      <section
        class="relative overflow-hidden rounded-xl border py-2"
        style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
      >
        <div class="animate-marquee items-center gap-6 px-4">
          @for (item of marqueeRepeated(); track $index) {
            <a
              [routerLink]="['/coin', item.symbol.toLowerCase()]"
              class="flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-1 transition hover:bg-sky-500/10"
            >
              <span class="text-xs font-bold uppercase" style="color: var(--text-primary);">
                {{ item.symbol }}/USDT
              </span>
              <span class="font-mono-num text-xs font-semibold" style="color: var(--text-primary);">
                {{ item.price | cryptoAmount: '$' }}
              </span>
              <span
                class="font-mono-num text-[11px] font-semibold"
                [class.text-emerald-400]="item.changePct >= 0"
                [class.text-rose-400]="item.changePct < 0"
              >
                {{ item.changePct | priceChange }}
              </span>
            </a>
          }
        </div>
      </section>

      <!-- Global Market Summary Cards -->
      <section class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <p class="text-xs font-medium" style="color: var(--text-muted);">Global Market Cap</p>
          <div class="mt-1.5 flex items-baseline justify-between gap-2">
            <span class="font-mono-num text-xl font-bold">
              {{ globalData().totalMarketCapUsd | compactNumber }}
            </span>
            <span
              class="font-mono-num rounded-md px-1.5 py-0.5 text-xs font-semibold"
              [class.bg-emerald-500/15]="globalData().marketCapChange24hPct >= 0"
              [class.text-emerald-400]="globalData().marketCapChange24hPct >= 0"
              [class.bg-rose-500/15]="globalData().marketCapChange24hPct < 0"
              [class.text-rose-400]="globalData().marketCapChange24hPct < 0"
            >
              {{ globalData().marketCapChange24hPct | priceChange }}
            </span>
          </div>
        </div>

        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <p class="text-xs font-medium" style="color: var(--text-muted);">24h Trading Volume</p>
          <div class="mt-1.5 flex items-baseline justify-between gap-2">
            <span class="font-mono-num text-xl font-bold">
              {{ globalData().totalVolume24hUsd | compactNumber }}
            </span>
            <span class="text-xs" style="color: var(--text-secondary);">Spot &amp; Perps</span>
          </div>
        </div>

        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <p class="text-xs font-medium" style="color: var(--text-muted);">BTC Dominance</p>
          <div class="mt-1.5 flex items-baseline justify-between gap-2">
            <span class="font-mono-num text-xl font-bold text-amber-400">
              {{ globalData().btcDominance.toFixed(1) }}%
            </span>
            <span class="text-xs" style="color: var(--text-secondary);">
              {{ liveCoins().length }} Assets
            </span>
          </div>
        </div>

        <div
          class="rounded-xl border p-4"
          style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
        >
          <p class="text-xs font-medium" style="color: var(--text-muted);">24h Top Mover</p>
          @if (topGainer(); as gainer) {
            <a
              [routerLink]="['/coin', gainer.symbol.toLowerCase()]"
              class="mt-1.5 flex items-center justify-between gap-2 transition hover:opacity-80"
            >
              <div class="flex items-center gap-2 min-w-0">
                <img [src]="gainer.image" [alt]="gainer.name" class="h-5 w-5 rounded-full" />
                <span class="truncate text-sm font-bold uppercase">{{ gainer.symbol }}</span>
              </div>
              <span class="font-mono-num rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-xs font-semibold text-emerald-400">
                {{ gainer.liveChange24h | priceChange }}
              </span>
            </a>
          }
        </div>
      </section>

      <!-- Filters & Search -->
      <section
        class="flex flex-col gap-3 rounded-xl border p-3.5 lg:flex-row lg:items-center lg:justify-between"
        style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
      >
        <div class="flex flex-wrap items-center gap-1.5">
          @for (cat of categories; track cat.id) {
            <button
              type="button"
              (click)="activeCategory.set(cat.id)"
              class="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
              [class.bg-sky-500]="activeCategory() === cat.id"
              [class.text-slate-950]="activeCategory() === cat.id"
              [style.background-color]="activeCategory() === cat.id ? '' : 'var(--bg-elevated)'"
              [style.color]="activeCategory() === cat.id ? '' : 'var(--text-secondary)'"
            >
              {{ cat.label }}
            </button>
          }
        </div>

        <div class="relative w-full lg:w-80">
          <svg
            class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 opacity-50"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="text"
            (input)="onSearchInput($event)"
            placeholder="Filter by coin name or symbol..."
            class="w-full rounded-lg border py-2 pr-3 pl-9 text-sm outline-none transition focus:border-sky-500"
            style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-primary);"
          />
        </div>
      </section>

      <!-- Virtualized Coin Table -->
      <section
        class="overflow-hidden rounded-xl border"
        style="background-color: var(--bg-secondary); border-color: var(--border-subtle);"
      >
        <!-- Table Header -->
        <div
          class="grid grid-cols-[44px_minmax(150px,1.5fr)_minmax(110px,1fr)_96px_minmax(110px,1fr)_minmax(110px,1fr)_44px] items-center gap-2 border-b px-4 py-2.5 text-xs font-semibold uppercase tracking-wider"
          style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-muted);"
        >
          <button type="button" (click)="toggleSort('rank')" class="text-left hover:text-sky-400">
            # {{ sortIndicator('rank') }}
          </button>
          <button type="button" (click)="toggleSort('name')" class="text-left hover:text-sky-400">
            Asset {{ sortIndicator('name') }}
          </button>
          <button type="button" (click)="toggleSort('price')" class="text-right hover:text-sky-400">
            Price {{ sortIndicator('price') }}
          </button>
          <button type="button" (click)="toggleSort('change24h')" class="text-right hover:text-sky-400">
            24h % {{ sortIndicator('change24h') }}
          </button>
          <button type="button" (click)="toggleSort('volume')" class="hidden text-right hover:text-sky-400 sm:block">
            24h Vol {{ sortIndicator('volume') }}
          </button>
          <button type="button" (click)="toggleSort('marketCap')" class="hidden text-right hover:text-sky-400 md:block">
            Mkt Cap {{ sortIndicator('marketCap') }}
          </button>
          <span class="text-center">Fav</span>
        </div>

        <cdk-virtual-scroll-viewport itemSize="58" class="h-[600px] w-full">
          <div
            *cdkVirtualFor="let coin of filteredAndSortedCoins(); trackBy: trackByCoinId"
            (click)="openCoin(coin.symbol)"
            class="grid h-[58px] cursor-pointer grid-cols-[44px_minmax(150px,1.5fr)_minmax(110px,1fr)_96px_minmax(110px,1fr)_minmax(110px,1fr)_44px] items-center gap-2 border-b px-4 text-sm transition hover:bg-sky-500/5"
            style="border-color: var(--border-subtle);"
          >
            <span class="font-mono-num text-xs" style="color: var(--text-muted);">
              {{ coin.market_cap_rank || '-' }}
            </span>

            <div class="flex min-w-0 items-center gap-2.5">
              <img
                [src]="coin.image"
                [alt]="coin.name"
                class="h-7 w-7 shrink-0 rounded-full bg-slate-800"
                loading="lazy"
              />
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="truncate font-semibold">{{ coin.name }}</span>
                  @if (coin.isLiveWs) {
                    <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" title="Live Binance WebSocket"></span>
                  }
                </div>
                <span class="text-xs uppercase" style="color: var(--text-muted);">
                  {{ coin.symbol }}
                </span>
              </div>
            </div>

            <div class="text-right font-medium">
              <app-flash-price [price]="coin.livePrice" />
            </div>

            <div class="text-right">
              <span
                class="font-mono-num inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold"
                [class.bg-emerald-500/15]="coin.liveChange24h >= 0"
                [class.text-emerald-400]="coin.liveChange24h >= 0"
                [class.bg-rose-500/15]="coin.liveChange24h < 0"
                [class.text-rose-400]="coin.liveChange24h < 0"
              >
                {{ coin.liveChange24h | priceChange }}
              </span>
            </div>

            <div class="font-mono-num hidden text-right text-xs sm:block" style="color: var(--text-secondary);">
              {{ coin.total_volume | compactNumber }}
            </div>

            <div class="font-mono-num hidden text-right text-xs md:block" style="color: var(--text-secondary);">
              {{ coin.market_cap | compactNumber }}
            </div>

            <div class="flex justify-center">
              <button
                type="button"
                (click)="toggleStar($event, coin)"
                class="rounded-md p-1.5 transition hover:bg-amber-500/15"
                [class.text-amber-400]="alertService.isWatchlisted(coin.id)"
                [style.color]="alertService.isWatchlisted(coin.id) ? '' : 'var(--text-muted)'"
                aria-label="Toggle watchlist"
              >
                {{ alertService.isWatchlisted(coin.id) ? '★' : '☆' }}
              </button>
            </div>
          </div>
        </cdk-virtual-scroll-viewport>
      </section>
    </div>
  `,
})
export class MarketComponent implements OnInit {
  private readonly coingecko = inject(CoinGeckoService);
  private readonly binanceWs = inject(BinanceWsService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly alertService = inject(AlertService);

  private readonly searchInput$ = new Subject<string>();
  readonly searchQuery = signal('');
  readonly activeCategory = signal<CoinCategory>('all');
  readonly sortKey = signal<SortKey>('rank');
  readonly sortDir = signal<'asc' | 'desc'>('asc');

  readonly globalData = toSignal(this.coingecko.getGlobalData(), {
    initialValue: FALLBACK_GLOBAL_DATA,
  });

  readonly categories: { id: CoinCategory; label: string }[] = [
    { id: 'all', label: 'All Assets' },
    { id: 'gainers', label: 'Top Gainers' },
    { id: 'losers', label: 'Top Losers' },
    { id: 'layer1', label: 'Layer 1' },
    { id: 'defi', label: 'DeFi' },
    { id: 'layer2', label: 'Layer 2' },
    { id: 'meme', label: 'Meme' },
  ];

  /** Merge CoinGecko catalog with live Binance WebSocket prices */
  readonly liveCoins = computed<LiveCoinRow[]>(() => {
    const coins = this.coingecko.coins();
    const tickers = this.binanceWs.tickersMap();

    return coins.map((c) => {
      const ws = tickers.get(c.symbol.toUpperCase());
      return {
        ...c,
        livePrice: ws?.close ?? c.current_price,
        liveChange24h: ws?.changePct ?? c.price_change_percentage_24h ?? 0,
        isLiveWs: Boolean(ws),
      };
    });
  });

  readonly topGainer = computed(() => {
    const list = this.liveCoins();
    if (list.length === 0) return null;
    return [...list].sort((a, b) => b.liveChange24h - a.liveChange24h)[0];
  });

  readonly marqueeItems = computed(() => {
    const tickers = this.binanceWs.tickersMap();
    const coins = this.coingecko.coins();

    return MARQUEE_SYMBOLS.map((sym) => {
      const ws = tickers.get(sym);
      const cg = coins.find((c) => c.symbol.toUpperCase() === sym);
      return {
        symbol: sym,
        price: ws?.close ?? cg?.current_price ?? 0,
        changePct: ws?.changePct ?? cg?.price_change_percentage_24h ?? 0,
      };
    });
  });

  readonly marqueeRepeated = computed(() => [...this.marqueeItems(), ...this.marqueeItems()]);

  readonly filteredAndSortedCoins = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.activeCategory();
    const key = this.sortKey();
    const dir = this.sortDir() === 'asc' ? 1 : -1;

    let list = this.liveCoins();

    if (q) {
      list = list.filter(
        (c) => c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q),
      );
    }

    if (cat === 'gainers') {
      list = list.filter((c) => c.liveChange24h > 0);
    } else if (cat === 'losers') {
      list = list.filter((c) => c.liveChange24h < 0);
    } else if (cat !== 'all') {
      list = list.filter((c) => c.category === cat);
    }

    return [...list].sort((a, b) => {
      switch (key) {
        case 'rank':
          return ((a.market_cap_rank || 9999) - (b.market_cap_rank || 9999)) * dir;
        case 'name':
          return a.name.localeCompare(b.name) * dir;
        case 'price':
          return (a.livePrice - b.livePrice) * dir;
        case 'change24h':
          return (a.liveChange24h - b.liveChange24h) * dir;
        case 'volume':
          return (a.total_volume - b.total_volume) * dir;
        case 'marketCap':
          return (a.market_cap - b.market_cap) * dir;
      }
    });
  });

  ngOnInit(): void {
    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((term) => this.searchQuery.set(term));
  }

  onSearchInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.searchInput$.next(val);
  }

  toggleSort(key: SortKey): void {
    if (this.sortKey() === key) {
      this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(key);
      this.sortDir.set(key === 'rank' || key === 'name' ? 'asc' : 'desc');
    }
  }

  sortIndicator(key: SortKey): string {
    if (this.sortKey() !== key) return '';
    return this.sortDir() === 'asc' ? '▲' : '▼';
  }

  toggleStar(event: Event, coin: LiveCoinRow): void {
    event.stopPropagation();
    this.alertService.toggleWatchlist(coin.id, coin.name);
  }

  openCoin(symbol: string): void {
    void this.router.navigate(['/coin', symbol.toLowerCase()]);
  }

  trackByCoinId(_index: number, coin: LiveCoinRow): string {
    return coin.id;
  }
}
