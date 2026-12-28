import { OverlayRef } from '@angular/cdk/overlay';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { CoinGeckoService } from '../../core/services/coingecko.service';
import { ThemeService } from '../../core/services/theme.service';
import { CryptoAmountPipe } from '../pipes/crypto-amount.pipe';

interface CommandAction {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

@Component({
  selector: 'app-command-palette',
  standalone: true,
  imports: [CryptoAmountPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="w-[92vw] max-w-xl overflow-hidden rounded-2xl border shadow-2xl"
      style="background-color: var(--bg-secondary); border-color: var(--border-strong);"
    >
      <div
        class="flex items-center gap-3 border-b px-4 py-3"
        style="border-color: var(--border-subtle);"
      >
        <svg class="h-4 w-4 shrink-0 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          #searchInput
          type="text"
          [value]="query()"
          (input)="onInput($event)"
          placeholder="Search coins (BTC, SOL...), jump to route, or toggle theme..."
          class="w-full bg-transparent text-sm outline-none"
          style="color: var(--text-primary);"
        />
        <kbd
          class="rounded border px-1.5 py-0.5 text-[10px] font-medium"
          style="border-color: var(--border-strong); color: var(--text-muted);"
        >
          ESC
        </kbd>
      </div>

      <div class="max-h-96 overflow-y-auto p-2">
        @if (filteredActions().length > 0) {
          <div class="px-2 py-1 text-[11px] font-semibold tracking-wider uppercase" style="color: var(--text-muted);">
            Quick Actions
          </div>
          @for (action of filteredActions(); track action.id) {
            <button
              type="button"
              (click)="execute(action.run)"
              class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition hover:bg-sky-500/10"
            >
              <span class="font-medium" style="color: var(--text-primary);">{{ action.label }}</span>
              <span class="text-xs" style="color: var(--text-muted);">{{ action.hint }}</span>
            </button>
          }
        }

        <div class="mt-2 px-2 py-1 text-[11px] font-semibold tracking-wider uppercase" style="color: var(--text-muted);">
          Markets
        </div>
        @for (coin of filteredCoins(); track coin.id) {
          <button
            type="button"
            (click)="navigateToCoin(coin.symbol)"
            class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition hover:bg-sky-500/10"
          >
            <div class="flex items-center gap-2.5">
              <img [src]="coin.image" [alt]="coin.name" class="h-5 w-5 rounded-full" loading="lazy" />
              <span class="font-semibold" style="color: var(--text-primary);">{{ coin.name }}</span>
              <span class="text-xs uppercase" style="color: var(--text-muted);">{{ coin.symbol }}</span>
            </div>
            <span class="font-mono-num text-xs font-medium" style="color: var(--text-secondary);">
              {{ coin.current_price | cryptoAmount: '$' }}
            </span>
          </button>
        } @empty {
          <p class="px-3 py-4 text-center text-xs" style="color: var(--text-muted);">
            No matching coins found.
          </p>
        }
      </div>
    </div>
  `,
})
export class CommandPaletteComponent implements AfterViewInit {
  private readonly router = inject(Router);
  private readonly coingecko = inject(CoinGeckoService);
  private readonly theme = inject(ThemeService);
  private readonly overlayRef = inject(OverlayRef);

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  readonly query = signal('');

  private readonly actions: CommandAction[] = [
    {
      id: 'nav-market',
      label: 'Go to Market Overview',
      hint: '/',
      run: () => void this.router.navigate(['/']),
    },
    {
      id: 'nav-portfolio',
      label: 'Go to Paper-Trading Portfolio',
      hint: '/portfolio',
      run: () => void this.router.navigate(['/portfolio']),
    },
    {
      id: 'nav-watchlist',
      label: 'Go to Watchlist & Price Alerts',
      hint: '/watchlist',
      run: () => void this.router.navigate(['/watchlist']),
    },
    {
      id: 'toggle-theme',
      label: 'Toggle Dark / Light Theme',
      hint: 'Theme',
      run: () => this.theme.toggle(),
    },
  ];

  readonly filteredActions = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.actions;
    return this.actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q),
    );
  });

  readonly filteredCoins = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.coingecko.coins();
    if (!q) return list.slice(0, 8);
    return list
      .filter((c) => c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q))
      .slice(0, 12);
  });

  ngAfterViewInit(): void {
    setTimeout(() => this.searchInput?.nativeElement.focus(), 0);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.overlayRef.dispose();
  }

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.query.set(input.value);
  }

  execute(actionFn: () => void): void {
    actionFn();
    this.overlayRef.dispose();
  }

  navigateToCoin(symbol: string): void {
    void this.router.navigate(['/coin', symbol.toLowerCase()]);
    this.overlayRef.dispose();
  }
}
