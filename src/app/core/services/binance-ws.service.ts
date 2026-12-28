import { Injectable, OnDestroy, signal } from '@angular/core';
import {
  Observable,
  Subscription,
  auditTime,
  catchError,
  finalize,
  map,
  of,
  retry,
  shareReplay,
  tap,
  timer,
} from 'rxjs';
import { webSocket } from 'rxjs/webSocket';
import {
  BinanceMiniTicker,
  KlineUpdate,
  OrderBookLevel,
  OrderBookSnapshot,
} from '../models/crypto.models';

interface RawMiniTicker {
  s: string; // Symbol e.g. BTCUSDT
  c: string; // Close price
  o: string; // Open price
  h: string; // High price
  l: string; // Low price
  v: string; // Total traded base asset volume
  q: string; // Total traded quote asset volume
}

interface RawDepth20 {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
}

interface RawKlineEvent {
  k: {
    t: number; // Kline start time (ms)
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
    x: boolean; // Is this kline closed?
  };
}

export type WsConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

const BINANCE_WS_BASE = 'wss://stream.binance.com:9443/ws';

@Injectable({ providedIn: 'root' })
export class BinanceWsService implements OnDestroy {
  /** Map keyed by uppercase base asset symbol (e.g. 'BTC', 'ETH', 'SOL') */
  readonly tickersMap = signal<Map<string, BinanceMiniTicker>>(new Map());
  readonly wsStatus = signal<WsConnectionStatus>('disconnected');

  private miniTickerSub?: Subscription;

  /**
   * Starts the global !miniTicker@arr stream if not already running.
   * Uses auditTime(200) to batch high-frequency ticks and prevent UI jank.
   */
  connectMiniTickers(): void {
    if (this.miniTickerSub && !this.miniTickerSub.closed) {
      return;
    }
    if (typeof WebSocket === 'undefined') {
      return;
    }

    this.wsStatus.set('connecting');

    const stream$ = webSocket<RawMiniTicker[]>({
      url: `${BINANCE_WS_BASE}/!miniTicker@arr`,
      openObserver: {
        next: () => this.wsStatus.set('connected'),
      },
      closeObserver: {
        next: () => this.wsStatus.set('reconnecting'),
      },
    }).pipe(
      // Throttle bursts to at most 5 UI updates per second
      auditTime(200),
      retry({
        delay: (_err, retryCount) => {
          this.wsStatus.set('reconnecting');
          const backoffMs = Math.min(30_000, 1000 * 2 ** Math.min(retryCount - 1, 5));
          return timer(backoffMs);
        },
      }),
      catchError(() => {
        this.wsStatus.set('disconnected');
        return of([] as RawMiniTicker[]);
      }),
    );

    this.miniTickerSub = stream$.subscribe((rawList) => {
      if (!Array.isArray(rawList) || rawList.length === 0) return;

      const nextMap = new Map(this.tickersMap());
      const now = Date.now();

      for (const item of rawList) {
        if (!item.s.endsWith('USDT')) continue;
        const baseAsset = item.s.slice(0, -4);
        const close = Number(item.c);
        const open = Number(item.o);
        if (!Number.isFinite(close) || close <= 0) continue;

        const changePct = open > 0 ? ((close - open) / open) * 100 : 0;
        nextMap.set(baseAsset, {
          symbol: item.s,
          baseAsset,
          close,
          open,
          high: Number(item.h),
          low: Number(item.l),
          volume: Number(item.v),
          quoteVolume: Number(item.q),
          changePct,
          updatedAt: now,
        });
      }

      this.tickersMap.set(nextMap);
    });
  }

  /**
   * Subscribes to @depth20@100ms for a given base symbol (e.g. 'btc' -> 'btcusdt').
   * Automatically cleans up the WebSocket when unsubscribed.
   */
  getOrderBook$(symbol: string): Observable<OrderBookSnapshot> {
    if (typeof WebSocket === 'undefined') {
      return of({ bids: [], asks: [], spread: 0, spreadPct: 0, lastUpdateId: 0 });
    }

    const pair = `${symbol.toLowerCase()}usdt`;
    return webSocket<RawDepth20>(`${BINANCE_WS_BASE}/${pair}@depth20@100ms`).pipe(
      auditTime(200),
      map((raw) => this.mapDepthSnapshot(raw)),
      retry({
        delay: (_err, retryCount) => timer(Math.min(15_000, 1000 * 2 ** Math.min(retryCount - 1, 4))),
      }),
      catchError(() => of({ bids: [], asks: [], spread: 0, spreadPct: 0, lastUpdateId: 0 })),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
  }

  /**
   * Subscribes to real-time candlestick updates (@kline_<interval>) for a given symbol.
   */
  getKline$(symbol: string, interval: '1m' | '15m' | '1h' | '4h' | '1d'): Observable<KlineUpdate> {
    if (typeof WebSocket === 'undefined') {
      return of();
    }

    const pair = `${symbol.toLowerCase()}usdt`;
    return webSocket<RawKlineEvent>(`${BINANCE_WS_BASE}/${pair}@kline_${interval}`).pipe(
      auditTime(250),
      map((ev) => ({
        time: Math.floor(ev.k.t / 1000),
        open: Number(ev.k.o),
        high: Number(ev.k.h),
        low: Number(ev.k.l),
        close: Number(ev.k.c),
        volume: Number(ev.k.v),
        isFinal: ev.k.x,
      })),
      retry({
        delay: (_err, retryCount) => timer(Math.min(15_000, 1000 * 2 ** Math.min(retryCount - 1, 4))),
      }),
      tap({ error: () => undefined }),
      finalize(() => undefined),
    );
  }

  private mapDepthSnapshot(raw: RawDepth20): OrderBookSnapshot {
    const parseSide = (rows: [string, string][]): OrderBookLevel[] => {
      let runningTotal = 0;
      const parsed = rows.slice(0, 12).map(([p, q]) => {
        const price = Number(p);
        const quantity = Number(q);
        runningTotal += quantity;
        return { price, quantity, total: runningTotal, depthPct: 0 };
      });
      const maxTotal = parsed.length > 0 ? parsed[parsed.length - 1].total : 1;
      return parsed.map((row) => ({
        ...row,
        depthPct: maxTotal > 0 ? Math.min(100, (row.total / maxTotal) * 100) : 0,
      }));
    };

    const bids = parseSide(raw.bids ?? []);
    const asks = parseSide(raw.asks ?? []);
    const bestBid = bids[0]?.price ?? 0;
    const bestAsk = asks[0]?.price ?? 0;
    const spread = bestAsk > 0 && bestBid > 0 ? Math.max(0, bestAsk - bestBid) : 0;
    const spreadPct = bestAsk > 0 ? (spread / bestAsk) * 100 : 0;

    return {
      bids,
      asks,
      spread,
      spreadPct,
      lastUpdateId: raw.lastUpdateId ?? 0,
    };
  }

  ngOnDestroy(): void {
    this.miniTickerSub?.unsubscribe();
  }
}
