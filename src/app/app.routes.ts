import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./features/market/market.component').then((m) => m.MarketComponent),
    title: 'PulseTrade — Market Overview',
  },
  {
    path: 'coin/:symbol',
    loadComponent: () =>
      import('./features/coin-detail/coin-detail.component').then((m) => m.CoinDetailComponent),
    title: 'PulseTrade — Trading Terminal',
  },
  {
    path: 'portfolio',
    loadComponent: () =>
      import('./features/portfolio/portfolio.component').then((m) => m.PortfolioComponent),
    title: 'PulseTrade — Paper Portfolio',
  },
  {
    path: 'watchlist',
    loadComponent: () =>
      import('./features/watchlist/watchlist.component').then((m) => m.WatchlistComponent),
    title: 'PulseTrade — Watchlist & Alerts',
  },
  {
    path: '**',
    redirectTo: '',
  },
];
