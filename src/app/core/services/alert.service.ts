import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { CoinMarket, PriceAlert } from '../models/crypto.models';
import { BinanceWsService } from './binance-ws.service';
import { ToastService } from './toast.service';

const WATCHLIST_STORAGE_KEY = 'pulsetrade_watchlist_v1';
const ALERTS_STORAGE_KEY = 'pulsetrade_alerts_v1';

@Injectable({ providedIn: 'root' })
export class AlertService {
  private readonly binanceWs = inject(BinanceWsService);
  private readonly toast = inject(ToastService);

  readonly watchlistIds = signal<string[]>(this.loadWatchlist());
  readonly alerts = signal<PriceAlert[]>(this.loadAlerts());

  readonly activeAlertsCount = computed(
    () => this.alerts().filter((a) => !a.triggered).length,
  );

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(this.watchlistIds()));
      } catch {
        // Ignore storage errors
      }
    });

    effect(() => {
      try {
        localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(this.alerts()));
      } catch {
        // Ignore storage errors
      }
    });

    // Check active alerts against live Binance WebSocket ticks
    effect(() => {
      const tickers = this.binanceWs.tickersMap();
      const currentAlerts = this.alerts();
      if (tickers.size === 0 || currentAlerts.length === 0) return;

      let changed = false;
      const updated = currentAlerts.map((alert) => {
        if (alert.triggered) return alert;

        const tick = tickers.get(alert.symbol.toUpperCase());
        if (!tick) return alert;

        const crossed =
          (alert.condition === 'above' && tick.close >= alert.targetPrice) ||
          (alert.condition === 'below' && tick.close <= alert.targetPrice);

        if (!crossed) return alert;

        changed = true;
        this.fireAlertNotification(alert, tick.close);
        return {
          ...alert,
          triggered: true,
          triggeredAt: Date.now(),
        };
      });

      if (changed) {
        this.alerts.set(updated);
      }
    });
  }

  isWatchlisted(coinId: string): boolean {
    return this.watchlistIds().includes(coinId);
  }

  toggleWatchlist(coinId: string, coinName?: string): void {
    const exists = this.isWatchlisted(coinId);
    this.watchlistIds.update((ids) =>
      exists ? ids.filter((id) => id !== coinId) : [...ids, coinId],
    );
    if (coinName) {
      this.toast.show(
        exists ? 'Removed from Watchlist' : 'Added to Watchlist',
        coinName,
        'info',
        2500,
      );
    }
  }

  addAlert(coin: CoinMarket, targetPrice: number, condition: 'above' | 'below'): void {
    const alert: PriceAlert = {
      id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      coinId: coin.id,
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      targetPrice,
      condition,
      createdAt: Date.now(),
      triggered: false,
    };

    this.alerts.update((list) => [alert, ...list]);
    void this.requestNotificationPermission();
    this.toast.show(
      'Price Alert Created',
      `${alert.symbol} ${condition} $${targetPrice.toLocaleString()}`,
      'success',
      3000,
    );
  }

  removeAlert(id: string): void {
    this.alerts.update((list) => list.filter((a) => a.id !== id));
  }

  clearTriggeredAlerts(): void {
    this.alerts.update((list) => list.filter((a) => !a.triggered));
  }

  async requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (typeof Notification === 'undefined') return 'unsupported';
    if (Notification.permission === 'default') {
      try {
        return await Notification.requestPermission();
      } catch {
        return Notification.permission;
      }
    }
    return Notification.permission;
  }

  private fireAlertNotification(alert: PriceAlert, livePrice: number): void {
    const title = `PulseTrade Alert: ${alert.symbol}`;
    const body = `${alert.name} crossed ${alert.condition} $${alert.targetPrice.toLocaleString()} (now $${livePrice.toLocaleString()})`;

    this.toast.show(title, body, 'warning', 7000);

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore browser notification errors in restricted contexts
      }
    }
  }

  private loadWatchlist(): string[] {
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return ['bitcoin', 'ethereum', 'solana'];
  }

  private loadAlerts(): PriceAlert[] {
    try {
      const raw = localStorage.getItem(ALERTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [];
  }
}
