import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'priceChange',
  standalone: true,
})
export class PriceChangePipe implements PipeTransform {
  transform(value: number | null | undefined, decimals = 2): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return '0.00%';
    }
    const sign = value > 0 ? '+' : '';
    return `${sign}${value.toFixed(decimals)}%`;
  }
}
