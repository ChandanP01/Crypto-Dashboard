import { HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Observable, finalize, of, shareReplay, tap } from 'rxjs';

interface CacheEntry {
  expiresAt: number;
  body: unknown;
  status: number;
  statusText: string;
}

const CACHE_TTL_MS = 60_000;
const STORAGE_PREFIX = 'pulsetrade_http_cache:';

// In-memory L1 cache + in-flight request deduplication map
const memoryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Observable<HttpEvent<unknown>>>();

function readFromStorage(key: string): CacheEntry | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (Date.now() > parsed.expiresAt) {
      localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeToStorage(key: string, entry: CacheEntry): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore localStorage quota exceeded errors; L1 memoryCache still holds the response
  }
}

/**
 * Resilient HTTP Caching Interceptor with a 60s TTL (L1 in-memory + L2 localStorage)
 * and in-flight request deduplication via shareReplay(1).
 */
export const cacheInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.method !== 'GET') {
    return next(req);
  }

  const cacheKey = req.urlWithParams;
  const now = Date.now();

  const memEntry = memoryCache.get(cacheKey);
  if (memEntry && now < memEntry.expiresAt) {
    return of(
      new HttpResponse({
        body: memEntry.body,
        status: memEntry.status,
        statusText: memEntry.statusText,
      }),
    );
  }

  const storageEntry = readFromStorage(cacheKey);
  if (storageEntry) {
    memoryCache.set(cacheKey, storageEntry);
    return of(
      new HttpResponse({
        body: storageEntry.body,
        status: storageEntry.status,
        statusText: storageEntry.statusText,
      }),
    );
  }

  // Deduplicate concurrent identical GET requests using shareReplay(1)
  const existingFlight = inFlightRequests.get(cacheKey);
  if (existingFlight) {
    return existingFlight;
  }

  const request$ = next(req).pipe(
    tap((event) => {
      if (event instanceof HttpResponse && event.status >= 200 && event.status < 300) {
        const entry: CacheEntry = {
          expiresAt: Date.now() + CACHE_TTL_MS,
          body: event.body,
          status: event.status,
          statusText: event.statusText,
        };
        memoryCache.set(cacheKey, entry);
        writeToStorage(cacheKey, entry);
      }
    }),
    finalize(() => {
      inFlightRequests.delete(cacheKey);
    }),
    shareReplay(1),
  );

  inFlightRequests.set(cacheKey, request$);
  return request$;
};
