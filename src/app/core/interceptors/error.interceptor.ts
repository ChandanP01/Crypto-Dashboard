import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, finalize, throwError } from 'rxjs';
import { LoadingService } from '../services/loading.service';
import { ToastService } from '../services/toast.service';

let lastRateLimitToastAt = 0;
const TOAST_COOLDOWN_MS = 15_000;

/**
 * Global Loading & Error Handling Interceptor.
 * Tracks active HTTP requests and notifies the user gracefully on 429 rate limits
 * or network failures while allowing services to fall back to cached/mock data.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const loading = inject(LoadingService);
  const toast = inject(ToastService);

  loading.increment();

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const now = Date.now();
      if (now - lastRateLimitToastAt > TOAST_COOLDOWN_MS) {
        lastRateLimitToastAt = now;
        if (error.status === 429) {
          toast.show(
            'CoinGecko Rate Limit (429)',
            'Switching to cached & live Binance WebSocket data.',
            'warning',
            5000,
          );
        } else if (error.status === 0 || error.status >= 500) {
          toast.show(
            'Market API Unavailable',
            'Using fallback market snapshot while WebSocket stays live.',
            'warning',
            5000,
          );
        }
      }
      return throwError(() => error);
    }),
    finalize(() => loading.decrement()),
  );
};
