import { CompactNumberPipe } from './compact-number.pipe';
import { CryptoAmountPipe } from './crypto-amount.pipe';
import { PriceChangePipe } from './price-change.pipe';

describe('Custom Pipes', () => {
  it('CompactNumberPipe formats trillions, billions, millions, and thousands', () => {
    const pipe = new CompactNumberPipe();
    expect(pipe.transform(1_250_000_000_000)).toBe('$1.25T');
    expect(pipe.transform(45_300_000)).toBe('$45.30M');
    expect(pipe.transform(892_400)).toBe('$892.40K');
    expect(pipe.transform(420)).toBe('$420.00');
  });

  it('PriceChangePipe formats positive and negative percentages', () => {
    const pipe = new PriceChangePipe();
    expect(pipe.transform(2.456)).toBe('+2.46%');
    expect(pipe.transform(-1.123)).toBe('-1.12%');
    expect(pipe.transform(0)).toBe('0.00%');
  });

  it('CryptoAmountPipe adapts decimal precision to asset magnitude', () => {
    const pipe = new CryptoAmountPipe();
    expect(pipe.transform(94250, '$')).toBe('$94,250.00');
    expect(pipe.transform(0.0000184, '$')).toBe('$0.00001840');
    expect(pipe.transform(0.324, '$')).toBe('$0.3240');
  });
});
