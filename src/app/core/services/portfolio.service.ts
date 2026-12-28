import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  CoinMarket,
  HoldingWithLivePnl,
  OpenLimitOrder,
  OrderSide,
  OrderType,
  PortfolioHolding,
  PortfolioState,
  TradeRecord,
} from '../models/crypto.models';
import { BinanceWsService } from './binance-ws.service';
import { CoinGeckoService } from './coingecko.service';
import { ToastService } from './toast.service';

const PORTFOLIO_STORAGE_KEY = 'pulsetrade_portfolio_v1';
export const INITIAL_CASH_USD = 100_000;

const DEFAULT_PORTFOLIO: PortfolioState = {
  cashUsd: INITIAL_CASH_USD,
  holdings: [],
  trades: [],
  openOrders: [],
};

@Injectable({ providedIn: 'root' })
export class PortfolioService {
  private readonly binanceWs = inject(BinanceWsService);
  private readonly coingecko = inject(CoinGeckoService);
  private readonly toast = inject(ToastService);

  private readonly state = signal<PortfolioState>(this.loadState());

  readonly availableCash = computed(() => this.state().cashUsd);
  readonly trades = computed(() => this.state().trades);
  readonly openOrders = computed(() => this.state().openOrders);

  /** Holdings enriched with live Binance WebSocket prices (or CoinGecko fallback). */
  readonly holdingsWithLivePnl = computed<HoldingWithLivePnl[]>(() => {
    const tickers = this.binanceWs.tickersMap();
    const coins = this.coingecko.coins();
    const holdings = this.state().holdings;

    const rawValues = holdings.map((h) => {
      const wsPrice = tickers.get(h.symbol.toUpperCase())?.close;
      const cgPrice = coins.find((c) => c.id === h.coinId)?.current_price;
      const currentPrice = wsPrice ?? cgPrice ?? h.avgEntryPrice;
      const marketValue = h.quantity * currentPrice;
      const costBasis = h.quantity * h.avgEntryPrice;
      const unrealizedPnl = marketValue - costBasis;
      const unrealizedPnlPct = costBasis > 0 ? (unrealizedPnl / costBasis) * 100 : 0;

      return {
        ...h,
        currentPrice,
        marketValue,
        costBasis,
        unrealizedPnl,
        unrealizedPnlPct,
        allocationPct: 0,
      };
    });

    const totalAssetsValue = rawValues.reduce((sum, item) => sum + item.marketValue, 0);
    const totalEquity = totalAssetsValue + this.state().cashUsd;

    return rawValues.map((item) => ({
      ...item,
      allocationPct: totalEquity > 0 ? (item.marketValue / totalEquity) * 100 : 0,
    }));
  });

  readonly totalHoldingsValue = computed(() =>
    this.holdingsWithLivePnl().reduce((sum, h) => sum + h.marketValue, 0),
  );

  readonly totalPortfolioValue = computed(
    () => this.availableCash() + this.totalHoldingsValue(),
  );

  readonly unrealizedPnl = computed(() =>
    this.holdingsWithLivePnl().reduce((sum, h) => sum + h.unrealizedPnl, 0),
  );

  readonly unrealizedPnlPct = computed(() => {
    const totalCost = this.holdingsWithLivePnl().reduce((sum, h) => sum + h.costBasis, 0);
    return totalCost > 0 ? (this.unrealizedPnl() / totalCost) * 100 : 0;
  });

  readonly totalReturnPct = computed(
    () => ((this.totalPortfolioValue() - INITIAL_CASH_USD) / INITIAL_CASH_USD) * 100,
  );

  readonly winRate = computed(() => {
    const sellTrades = this.state().trades.filter(
      (t) => t.side === 'sell' && t.realizedPnl !== undefined,
    );
    if (sellTrades.length === 0) return 0;
    const wins = sellTrades.filter((t) => (t.realizedPnl ?? 0) > 0).length;
    return (wins / sellTrades.length) * 100;
  });

  constructor() {
    // Persist portfolio state to localStorage whenever it changes
    effect(() => {
      const snapshot = this.state();
      try {
        localStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        // Ignore storage quota errors
      }
    });

    // Monitor live WebSocket prices to auto-fill open limit orders
    effect(() => {
      const tickers = this.binanceWs.tickersMap();
      const orders = this.state().openOrders;
      if (orders.length === 0 || tickers.size === 0) return;

      for (const order of orders) {
        const live = tickers.get(order.symbol.toUpperCase());
        if (!live) continue;

        const shouldFill =
          (order.side === 'buy' && live.close <= order.limitPrice) ||
          (order.side === 'sell' && live.close >= order.limitPrice);

        if (shouldFill) {
          this.fillLimitOrder(order, live.close);
        }
      }
    });
  }

  getHoldingQuantity(coinId: string): number {
    return this.state().holdings.find((h) => h.coinId === coinId)?.quantity ?? 0;
  }

  placeOrder(params: {
    coin: CoinMarket;
    side: OrderSide;
    type: OrderType;
    quantity: number;
    executionPrice: number;
  }): { ok: boolean; error?: string } {
    const { coin, side, type, quantity, executionPrice } = params;

    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { ok: false, error: 'Enter a valid quantity greater than 0.' };
    }
    if (!Number.isFinite(executionPrice) || executionPrice <= 0) {
      return { ok: false, error: 'Enter a valid price greater than 0.' };
    }

    const totalUsd = quantity * executionPrice;
    const current = this.state();

    if (side === 'buy' && totalUsd > current.cashUsd) {
      return { ok: false, error: 'Insufficient virtual USDT balance.' };
    }

    const existingHolding = current.holdings.find((h) => h.coinId === coin.id);
    if (side === 'sell' && (!existingHolding || quantity > existingHolding.quantity + 1e-10)) {
      return { ok: false, error: `Insufficient ${coin.symbol.toUpperCase()} balance to sell.` };
    }

    if (type === 'limit') {
      const openOrder: OpenLimitOrder = {
        id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
        coinId: coin.id,
        symbol: coin.symbol.toUpperCase(),
        name: coin.name,
        image: coin.image,
        side,
        quantity,
        limitPrice: executionPrice,
      };
      this.state.update((s) => ({
        ...s,
        openOrders: [openOrder, ...s.openOrders],
      }));
      this.toast.show(
        'Limit Order Placed',
        `${side.toUpperCase()} ${quantity} ${coin.symbol.toUpperCase()} @ $${executionPrice.toLocaleString()}`,
        'info',
      );
      return { ok: true };
    }

    this.executeTrade({
      coinId: coin.id,
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      image: coin.image,
      side,
      type: 'market',
      quantity,
      price: executionPrice,
    });

    this.toast.show(
      'Order Filled',
      `${side.toUpperCase()} ${quantity} ${coin.symbol.toUpperCase()} @ $${executionPrice.toLocaleString()}`,
      'success',
    );
    return { ok: true };
  }

  cancelLimitOrder(orderId: string): void {
    this.state.update((s) => ({
      ...s,
      openOrders: s.openOrders.filter((o) => o.id !== orderId),
    }));
    this.toast.show('Order Cancelled', 'Open limit order removed.', 'info', 2500);
  }

  resetPortfolio(): void {
    this.state.set({
      cashUsd: INITIAL_CASH_USD,
      holdings: [],
      trades: [],
      openOrders: [],
    });
    this.toast.show(
      'Portfolio Reset',
      'Virtual balance restored to $100,000.00 USDT.',
      'info',
    );
  }

  private fillLimitOrder(order: OpenLimitOrder, fillPrice: number): void {
    const current = this.state();
    // Re-verify order still exists and balances are sufficient
    if (!current.openOrders.some((o) => o.id === order.id)) return;

    const totalUsd = order.quantity * fillPrice;
    if (order.side === 'buy' && totalUsd > current.cashUsd) {
      this.cancelLimitOrder(order.id);
      return;
    }

    const holding = current.holdings.find((h) => h.coinId === order.coinId);
    if (order.side === 'sell' && (!holding || order.quantity > holding.quantity + 1e-10)) {
      this.cancelLimitOrder(order.id);
      return;
    }

    this.state.update((s) => ({
      ...s,
      openOrders: s.openOrders.filter((o) => o.id !== order.id),
    }));

    this.executeTrade({
      coinId: order.coinId,
      symbol: order.symbol,
      name: order.name,
      image: order.image,
      side: order.side,
      type: 'limit',
      quantity: order.quantity,
      price: fillPrice,
    });

    this.toast.show(
      'Limit Order Filled',
      `${order.side.toUpperCase()} ${order.quantity} ${order.symbol} @ $${fillPrice.toLocaleString()}`,
      'success',
    );
  }

  private executeTrade(params: {
    coinId: string;
    symbol: string;
    name: string;
    image: string;
    side: OrderSide;
    type: OrderType;
    quantity: number;
    price: number;
  }): void {
    const { coinId, symbol, name, image, side, type, quantity, price } = params;
    const totalUsd = quantity * price;

    this.state.update((s) => {
      const holdings = [...s.holdings];
      const idx = holdings.findIndex((h) => h.coinId === coinId);
      let cashUsd = s.cashUsd;
      let realizedPnl: number | undefined;

      if (side === 'buy') {
        cashUsd = Math.max(0, cashUsd - totalUsd);
        if (idx >= 0) {
          const prev = holdings[idx];
          const newQty = prev.quantity + quantity;
          const newAvg = (prev.quantity * prev.avgEntryPrice + totalUsd) / newQty;
          holdings[idx] = { ...prev, quantity: newQty, avgEntryPrice: newAvg };
        } else {
          const created: PortfolioHolding = {
            coinId,
            symbol,
            name,
            image,
            quantity,
            avgEntryPrice: price,
          };
          holdings.push(created);
        }
      } else if (idx >= 0) {
        const prev = holdings[idx];
        realizedPnl = (price - prev.avgEntryPrice) * quantity;
        cashUsd += totalUsd;
        const remaining = prev.quantity - quantity;
        if (remaining <= 1e-9) {
          holdings.splice(idx, 1);
        } else {
          holdings[idx] = { ...prev, quantity: remaining };
        }
      }

      const record: TradeRecord = {
        id: `trd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        coinId,
        symbol,
        name,
        side,
        type,
        quantity,
        price,
        totalUsd,
        realizedPnl,
      };

      return {
        ...s,
        cashUsd,
        holdings,
        trades: [record, ...s.trades],
      };
    });
  }

  private loadState(): PortfolioState {
    try {
      const raw = localStorage.getItem(PORTFOLIO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PortfolioState>;
        return {
          cashUsd: typeof parsed.cashUsd === 'number' ? parsed.cashUsd : INITIAL_CASH_USD,
          holdings: Array.isArray(parsed.holdings) ? parsed.holdings : [],
          trades: Array.isArray(parsed.trades) ? parsed.trades : [],
          openOrders: Array.isArray(parsed.openOrders) ? parsed.openOrders : [],
        };
      }
    } catch {
      // Fallback to default
    }
    return DEFAULT_PORTFOLIO;
  }
}
