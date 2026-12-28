import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, shareReplay, tap } from 'rxjs';
import {
  FALLBACK_COINS,
  FALLBACK_GLOBAL_DATA,
  generateSyntheticOhlc,
  inferCategory,
} from '../data/fallback-coins';
import { CoinMarket, GlobalMarketData, LinePoint, OhlcPoint } from '../models/crypto.models';

interface CoinGeckoGlobalResponse {
  data: {
    total_market_cap: Record<string, number>;
    total_volume: Record<string, number>;
    market_cap_percentage: Record<string, number>;
    market_cap_change_percentage_24h_usd: number;
    active_cryptocurrencies: number;
  };
}

interface CoinGeckoMarketChartResponse {
  prices: [number, number][];
}

const COINGECKO_BASE = 'https://api.coingecko.com/api/v3';

@Injectable({ providedIn: 'root' })
export class CoinGeckoService {
  private readonly http = inject(HttpClient);

  /** Reactive catalog of coins, seeded immediately with fallback data for instant first paint. */
  readonly coins = signal<CoinMarket[]>(FALLBACK_COINS);
  readonly isUsingFallback = signal<boolean>(false);

  private markets$?: Observable<CoinMarket[]>;
  private global$?: Observable<GlobalMarketData>;
  private readonly ohlcCache = new Map<string, Observable<OhlcPoint[]>>();
  private readonly chartCache = new Map<string, Observable<LinePoint[]>>();

  /**
   * Fetches top 500 coins (2 pages of 250) from CoinGecko with shareReplay(1)
   * and graceful fallback to local mock data on 429/network errors.
   */
  getMarkets(): Observable<CoinMarket[]> {
    if (this.markets$) {
      return this.markets$;
    }

    const page1$ = this.http
      .get<CoinMarket[]>(
        `${COINGECKO_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=24h,7d`,
      )
      .pipe(catchError(() => of([] as CoinMarket[])));

    const page2$ = this.http
      .get<CoinMarket[]>(
        `${COINGECKO_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=2&sparkline=false&price_change_percentage=24h,7d`,
      )
      .pipe(catchError(() => of([] as CoinMarket[])));

    this.markets$ = forkJoin([page1$, page2$]).pipe(
      map(([p1, p2]) => {
        const combined = [...p1, ...p2];
        if (combined.length === 0) {
          this.isUsingFallback.set(true);
          return FALLBACK_COINS;
        }
        this.isUsingFallback.set(false);
        return combined.map((c) => ({
          ...c,
          category: c.category ?? inferCategory(c),
        }));
      }),
      tap((list) => this.coins.set(list)),
      shareReplay(1),
    );

    return this.markets$;
  }

  getGlobalData(): Observable<GlobalMarketData> {
    if (this.global$) {
      return this.global$;
    }

    this.global$ = this.http.get<CoinGeckoGlobalResponse>(`${COINGECKO_BASE}/global`).pipe(
      map((res) => ({
        totalMarketCapUsd: res.data.total_market_cap['usd'] ?? FALLBACK_GLOBAL_DATA.totalMarketCapUsd,
        totalVolume24hUsd: res.data.total_volume['usd'] ?? FALLBACK_GLOBAL_DATA.totalVolume24hUsd,
        btcDominance: res.data.market_cap_percentage['btc'] ?? FALLBACK_GLOBAL_DATA.btcDominance,
        marketCapChange24hPct:
          res.data.market_cap_change_percentage_24h_usd ?? FALLBACK_GLOBAL_DATA.marketCapChange24hPct,
        activeCryptocurrencies:
          res.data.active_cryptocurrencies ?? FALLBACK_GLOBAL_DATA.activeCryptocurrencies,
      })),
      catchError(() => of(FALLBACK_GLOBAL_DATA)),
      shareReplay(1),
    );

    return this.global$;
  }

  getCoinOhlc(coinId: string, days: 1 | 7 | 30 | 365, fallbackPrice = 100): Observable<OhlcPoint[]> {
    const key = `${coinId}:${days}`;
    const cached = this.ohlcCache.get(key);
    if (cached) {
      return cached;
    }

    const obs$ = this.http
      .get<[number, number, number, number, number][]>(
        `${COINGECKO_BASE}/coins/${encodeURIComponent(coinId)}/ohlc?vs_currency=usd&days=${days}`,
      )
      .pipe(
        map((rows) =>
          rows.map(([ts, open, high, low, close]) => ({
            time: Math.floor(ts / 1000),
            open,
            high,
            low,
            close,
          })),
        ),
        catchError(() => of(generateSyntheticOhlc(fallbackPrice, days))),
        shareReplay(1),
      );

    this.ohlcCache.set(key, obs$);
    return obs$;
  }

  getMarketChart(coinId: string, days: 1 | 7 | 30 | 365, fallbackPrice = 100): Observable<LinePoint[]> {
    const key = `${coinId}:${days}`;
    const cached = this.chartCache.get(key);
    if (cached) {
      return cached;
    }

    const obs$ = this.http
      .get<CoinGeckoMarketChartResponse>(
        `${COINGECKO_BASE}/coins/${encodeURIComponent(coinId)}/market_chart?vs_currency=usd&days=${days}`,
      )
      .pipe(
        map((res) =>
          (res.prices ?? []).map(([ts, value]) => ({
            time: Math.floor(ts / 1000),
            value,
          })),
        ),
        catchError(() =>
          of(generateSyntheticOhlc(fallbackPrice, days).map((p) => ({ time: p.time, value: p.close }))),
        ),
        shareReplay(1),
      );

    this.chartCache.set(key, obs$);
    return obs$;
  }

  findCoin(symbolOrId: string): CoinMarket | undefined {
    const needle = symbolOrId.toLowerCase();
    return this.coins().find(
      (c) => c.symbol.toLowerCase() === needle || c.id.toLowerCase() === needle,
    );
  }
}
