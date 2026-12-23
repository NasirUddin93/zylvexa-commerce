import { samePhone } from './phone';

describe('samePhone', () => {
  it('ignores formatting and the country code', () => {
    expect(samePhone('01712-345678', '+880 1712 345678')).toBe(true);
    expect(samePhone('(017) 12 34 56 78', '01712345678')).toBe(true);
  });

  it('tells different numbers apart', () => {
    expect(samePhone('01712345678', '01712345679')).toBe(false);
    // A shorter number is not a wildcard for every number that ends with it.
    expect(samePhone('345678', '01712345678')).toBe(false);
  });
});
