import { localPhone } from './steadfast.courier';

describe('localPhone', () => {
  it.each([
    ['01712-345678', '01712345678'],
    ['+880 1712 345678', '01712345678'],
    ['8801712345678', '01712345678'],
    ['008801712345678', '01712345678'],
    ['+88 01712345678', '01712345678'],
  ])('writes %s the way the courier needs it', (phone, expected) => {
    expect(localPhone(phone)).toBe(expected);
  });

  it.each(['+1 212 555 0100', '02-9876543', '0171234567', '017123456789'])(
    'refuses %s',
    (phone) => {
      expect(localPhone(phone)).toBeNull();
    },
  );
});
