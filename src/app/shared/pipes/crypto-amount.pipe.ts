import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'cryptoAmount',
  standalone: true,
})
export class CryptoAmountPipe implements PipeTransform {
  transform(value: number | null | undefined, currencyPrefix = ''): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return `${currencyPrefix}0.00`;
    }

    const abs = Math.abs(value);
    let decimals = 2;

    if (abs === 0) {
      decimals = 2;
    } else if (abs < 0.0001) {
      decimals = 8;
    } else if (abs < 0.01) {
      decimals = 6;
    } else if (abs < 1) {
      decimals = 4;
    } else if (abs < 100) {
      decimals = 3;
    } else {
      decimals = 2;
    }

    const formatted = value.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });

    return currencyPrefix ? `${currencyPrefix}${formatted}` : formatted;
  }
}
