export type ThemeMode = 'dark' | 'light';

export type CoinCategory = 'all' | 'layer1' | 'defi' | 'layer2' | 'meme' | 'gainers' | 'losers';

export interface CoinMarket {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number;
  market_cap_rank: number;
  total_volume: number;
  high_24h: number;
  low_24h: number;
  price_change_percentage_24h: number;
  price_change_percentage_7d_in_currency?: number;
  circulating_supply: number;
  sparkline_in_7d?: { price: number[] };
  category?: Exclude<CoinCategory, 'all' | 'gainers' | 'losers'>;
}

export interface GlobalMarketData {
  totalMarketCapUsd: number;
  totalVolume24hUsd: number;
  btcDominance: number;
  marketCapChange24hPct: number;
  activeCryptocurrencies: number;
}

export interface OhlcPoint {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface LinePoint {
  time: number; // Unix seconds
  value: number;
}

export interface BinanceMiniTicker {
  symbol: string; // e.g. BTCUSDT
  baseAsset: string; // e.g. BTC
  close: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  quoteVolume: number;
  changePct: number;
  updatedAt: number;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  total: number;
  depthPct: number;
}

export interface OrderBookSnapshot {
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  spread: number;
  spreadPct: number;
  lastUpdateId: number;
}

export interface KlineUpdate {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isFinal: boolean;
}

export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit';

export interface PortfolioHolding {
  coinId: string;
  symbol: string;
  name: string;
  image: string;
  quantity: number;
  avgEntryPrice: number;
}

export interface HoldingWithLivePnl extends PortfolioHolding {
  currentPrice: number;
  marketValue: number;
  costBasis: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  allocationPct: number;
}

export interface TradeRecord {
  id: string;
  timestamp: number;
  coinId: string;
  symbol: string;
  name: string;
  side: OrderSide;
  type: OrderType;
  quantity: number;
  price: number;
  totalUsd: number;
  realizedPnl?: number;
}

export interface OpenLimitOrder {
  id: string;
  createdAt: number;
  coinId: string;
  symbol: string;
  name: string;
  image: string;
  side: OrderSide;
  quantity: number;
  limitPrice: number;
}

export interface PortfolioState {
  cashUsd: number;
  holdings: PortfolioHolding[];
  trades: TradeRecord[];
  openOrders: OpenLimitOrder[];
}

export interface PriceAlert {
  id: string;
  coinId: string;
  symbol: string;
  name: string;
  targetPrice: number;
  condition: 'above' | 'below';
  createdAt: number;
  triggered: boolean;
  triggeredAt?: number;
}

export interface ToastMessage {
  id: string;
  title: string;
  message: string;
  variant: 'info' | 'success' | 'warning' | 'error';
  durationMs?: number;
}
