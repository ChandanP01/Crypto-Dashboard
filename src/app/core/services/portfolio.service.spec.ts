import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FALLBACK_COINS } from '../data/fallback-coins';
import { INITIAL_CASH_USD, PortfolioService } from './portfolio.service';

describe('PortfolioService', () => {
  let service: PortfolioService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient()],
    });
    service = TestBed.inject(PortfolioService);
    service.resetPortfolio();
  });

  it('initializes with $100,000 virtual USDT', () => {
    expect(service.availableCash()).toBe(INITIAL_CASH_USD);
    expect(service.totalPortfolioValue()).toBe(INITIAL_CASH_USD);
  });

  it('executes market buy and sell orders and tracks win rate', () => {
    const btc = FALLBACK_COINS[0];
    const buyResult = service.placeOrder({
      coin: btc,
      side: 'buy',
      type: 'market',
      quantity: 0.5,
      executionPrice: 80_000,
    });

    expect(buyResult.ok).toBe(true);
    expect(service.availableCash()).toBe(60_000);
    expect(service.getHoldingQuantity(btc.id)).toBeCloseTo(0.5, 6);

    const sellResult = service.placeOrder({
      coin: btc,
      side: 'sell',
      type: 'market',
      quantity: 0.5,
      executionPrice: 84_000,
    });

    expect(sellResult.ok).toBe(true);
    expect(service.availableCash()).toBe(102_000);
    expect(service.getHoldingQuantity(btc.id)).toBe(0);
    expect(service.winRate()).toBe(100);
  });

  it('rejects buy orders exceeding available cash', () => {
    const btc = FALLBACK_COINS[0];
    const result = service.placeOrder({
      coin: btc,
      side: 'buy',
      type: 'market',
      quantity: 10,
      executionPrice: 90_000,
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Insufficient');
  });
});
