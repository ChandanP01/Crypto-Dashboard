import { ChangeDetectionStrategy, Component, HostListener, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AlertService } from './core/services/alert.service';
import { BinanceWsService } from './core/services/binance-ws.service';
import { CoinGeckoService } from './core/services/coingecko.service';
import { LoadingService } from './core/services/loading.service';
import { PortfolioService } from './core/services/portfolio.service';
import { ThemeService } from './core/services/theme.service';
import { CommandPaletteService } from './shared/components/command-palette.service';
import { ToastContainerComponent } from './shared/components/toast-container.component';
import { CryptoAmountPipe } from './shared/pipes/crypto-amount.pipe';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    ToastContainerComponent,
    CryptoAmountPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="min-h-screen flex flex-col" style="background-color: var(--bg-primary); color: var(--text-primary);">
      <!-- Global HTTP loading indicator -->
      @if (loading.isLoading()) {
        <div class="fixed top-0 left-0 right-0 z-50 h-0.5 bg-sky-500/20">
          <div class="h-full w-1/3 animate-pulse bg-sky-400"></div>
        </div>
      }

      <!-- Top Terminal Navigation -->
      <header
        class="sticky top-0 z-40 border-b backdrop-blur-md"
        style="background-color: color-mix(in srgb, var(--bg-secondary) 88%, transparent); border-color: var(--border-subtle);"
      >
        <div class="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4">
          <div class="flex items-center gap-6">
            <a routerLink="/" class="flex items-center gap-2.5 font-bold tracking-tight">
              <span class="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-sky-500 text-slate-950 shadow-sm">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                  <path d="M3 12h4l3-7 4 14 3-7h4" />
                </svg>
              </span>
              <span class="text-base">Pulse<span class="text-sky-400">Trade</span></span>
            </a>

            <nav class="hidden items-center gap-1 md:flex">
              <a
                routerLink="/"
                [routerLinkActiveOptions]="{ exact: true }"
                routerLinkActive="bg-sky-500/15 text-sky-400"
                class="rounded-lg px-3 py-1.5 text-sm font-medium transition hover:bg-slate-500/10"
                style="color: var(--text-secondary);"
              >
                Markets
              </a>
              <a
                routerLink="/coin/btc"
                routerLinkActive="bg-sky-500/15 text-sky-400"
                class="rounded-lg px-3 py-1.5 text-sm font-medium transition hover:bg-slate-500/10"
                style="color: var(--text-secondary);"
              >
                Terminal
              </a>
              <a
                routerLink="/portfolio"
                routerLinkActive="bg-sky-500/15 text-sky-400"
                class="rounded-lg px-3 py-1.5 text-sm font-medium transition hover:bg-slate-500/10"
                style="color: var(--text-secondary);"
              >
                Portfolio
              </a>
              <a
                routerLink="/watchlist"
                routerLinkActive="bg-sky-500/15 text-sky-400"
                class="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition hover:bg-slate-500/10"
                style="color: var(--text-secondary);"
              >
                Watchlist
                @if (alertService.activeAlertsCount() > 0) {
                  <span class="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                    {{ alertService.activeAlertsCount() }}
                  </span>
                }
              </a>
            </nav>
          </div>

          <div class="flex items-center gap-2.5">
            <!-- Command Palette Trigger -->
            <button
              type="button"
              (click)="palette.open()"
              class="hidden items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition hover:border-sky-500/50 sm:flex"
              style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-secondary);"
            >
              <span>Quick Jump</span>
              <kbd
                class="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                style="border-color: var(--border-strong);"
              >
                Ctrl K
              </kbd>
            </button>

            <!-- Live Portfolio Equity Pill -->
            <a
              routerLink="/portfolio"
              class="hidden items-center gap-2 rounded-lg border px-2.5 py-1 text-xs sm:flex"
              style="background-color: var(--bg-elevated); border-color: var(--border-subtle);"
            >
              <span style="color: var(--text-muted);">Equity</span>
              <span class="font-mono-num font-semibold text-emerald-400">
                {{ portfolio.totalPortfolioValue() | cryptoAmount: '$' }}
              </span>
            </a>

            <!-- Live WebSocket Status Indicator -->
            <div
              class="flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs"
              style="background-color: var(--bg-elevated); border-color: var(--border-subtle);"
              [title]="'Binance WebSocket: ' + binanceWs.wsStatus()"
            >
              <span
                class="h-2 w-2 rounded-full"
                [class.bg-emerald-400]="binanceWs.wsStatus() === 'connected'"
                [class.animate-pulse]="binanceWs.wsStatus() === 'connected'"
                [class.bg-amber-400]="binanceWs.wsStatus() === 'connecting' || binanceWs.wsStatus() === 'reconnecting'"
                [class.bg-rose-400]="binanceWs.wsStatus() === 'disconnected'"
              ></span>
              <span class="hidden text-[11px] font-medium capitalize sm:inline" style="color: var(--text-secondary);">
                {{ binanceWs.wsStatus() === 'connected' ? 'Live' : binanceWs.wsStatus() }}
              </span>
            </div>

            <!-- Theme Toggle -->
            <button
              type="button"
              (click)="theme.toggle()"
              class="flex h-8 w-8 items-center justify-center rounded-lg border transition hover:border-sky-500/50"
              style="background-color: var(--bg-elevated); border-color: var(--border-subtle); color: var(--text-secondary);"
              [attr.aria-label]="'Switch to ' + (theme.theme() === 'dark' ? 'light' : 'dark') + ' theme'"
            >
              @if (theme.theme() === 'dark') {
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              } @else {
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              }
            </button>
          </div>
        </div>

        <!-- Mobile Navigation Bar -->
        <nav
          class="flex items-center justify-around border-t py-1.5 md:hidden"
          style="border-color: var(--border-subtle);"
        >
          <a routerLink="/" [routerLinkActiveOptions]="{ exact: true }" routerLinkActive="text-sky-400" class="px-2 py-1 text-xs font-medium" style="color: var(--text-secondary);">Markets</a>
          <a routerLink="/coin/btc" routerLinkActive="text-sky-400" class="px-2 py-1 text-xs font-medium" style="color: var(--text-secondary);">Terminal</a>
          <a routerLink="/portfolio" routerLinkActive="text-sky-400" class="px-2 py-1 text-xs font-medium" style="color: var(--text-secondary);">Portfolio</a>
          <a routerLink="/watchlist" routerLinkActive="text-sky-400" class="px-2 py-1 text-xs font-medium" style="color: var(--text-secondary);">Watchlist</a>
        </nav>
      </header>

      <main class="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5">
        <router-outlet />
      </main>

      <app-toast-container />
    </div>
  `,
})
export class App implements OnInit {
  readonly theme = inject(ThemeService);
  readonly loading = inject(LoadingService);
  readonly binanceWs = inject(BinanceWsService);
  readonly portfolio = inject(PortfolioService);
  readonly alertService = inject(AlertService);
  readonly palette = inject(CommandPaletteService);
  private readonly coingecko = inject(CoinGeckoService);

  ngOnInit(): void {
    this.coingecko.getMarkets().subscribe();
    this.binanceWs.connectMiniTickers();
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.palette.open();
    }
  }
}
