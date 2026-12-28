import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  effect,
  input,
  signal,
} from '@angular/core';
import { CryptoAmountPipe } from '../pipes/crypto-amount.pipe';

@Component({
  selector: 'app-flash-price',
  standalone: true,
  imports: [CryptoAmountPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="font-mono-num inline-flex items-center rounded px-1.5 py-0.5 transition-colors duration-200"
      [class.animate-flash-up]="flashState() === 'up'"
      [class.animate-flash-down]="flashState() === 'down'"
    >
      {{ price() | cryptoAmount: '$' }}
    </span>
  `,
})
export class FlashPriceComponent implements OnDestroy {
  readonly price = input.required<number>();
  readonly flashState = signal<'up' | 'down' | 'none'>('none');

  private previousPrice: number | null = null;
  private clearTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const current = this.price();
      if (this.previousPrice !== null && current !== this.previousPrice) {
        const direction = current > this.previousPrice ? 'up' : 'down';
        // Reset briefly so consecutive ticks in the same direction re-trigger CSS animation
        this.flashState.set('none');
        queueMicrotask(() => this.flashState.set(direction));

        if (this.clearTimer) clearTimeout(this.clearTimer);
        this.clearTimer = setTimeout(() => {
          this.flashState.set('none');
        }, 320);
      }
      this.previousPrice = current;
    });
  }

  ngOnDestroy(): void {
    if (this.clearTimer) clearTimeout(this.clearTimer);
  }
}
