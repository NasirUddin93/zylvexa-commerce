import {
  addDays,
  addInterval,
  planChange,
  remainingCredit,
  subscriptionState,
} from './subscription-state';

const at = (iso: string) => new Date(iso);
const END = at('2026-06-10T00:00:00Z');

describe('subscriptionState', () => {
  const status = (over: object, days: number) =>
    subscriptionState(
      { isTrial: false, periodEnd: END, cancelAtPeriodEnd: false, ...over },
      addDays(END, days),
    ).status;

  it.each([
    ['a paid period', {}, ['ACTIVE', 'PAST_DUE', 'PAST_DUE', 'SUSPENDED']],
    ['a trial', { isTrial: true }, ['TRIALING', 'SUSPENDED', 'SUSPENDED', 'SUSPENDED']],
    [
      'a cancelled one',
      { cancelAtPeriodEnd: true },
      ['ACTIVE', 'CANCELLED', 'CANCELLED', 'CANCELLED'],
    ],
  ])('follows the dates of %s', (_, over, expected) => {
    expect([-1, 0, 6.9, 7].map((days) => status(over, days))).toEqual(expected);
  });
});

describe('addInterval', () => {
  it.each([
    ['2026-01-31T10:00:00Z', 'MONTH', '2026-02-28T10:00:00.000Z'],
    ['2028-01-31T10:00:00Z', 'MONTH', '2028-02-29T10:00:00.000Z'],
    ['2026-12-15T00:00:00Z', 'MONTH', '2027-01-15T00:00:00.000Z'],
    ['2028-02-29T00:00:00Z', 'YEAR', '2029-02-28T00:00:00.000Z'],
  ] as const)('%s + 1 %s', (from, interval, to) => {
    expect(addInterval(at(from), interval).toISOString()).toBe(to);
  });
});

describe('remainingCredit', () => {
  const june = { price: '990', start: at('2026-06-01T00:00:00Z'), end: at('2026-07-01T00:00:00Z') };
  const july = { price: '990', start: june.end, end: at('2026-08-01T00:00:00Z') };

  it('counts what is left, and all of a period that was paid in advance', () => {
    expect(remainingCredit([june], at('2026-06-11T00:00:00Z'), 'BDT')).toBe('660.00');
    expect(remainingCredit([june, july], at('2026-06-16T00:00:00Z'), 'BDT')).toBe('1485.00');
    expect(remainingCredit([june], july.end, 'BDT')).toBe('0.00');
    expect(remainingCredit([], june.start, 'BDT')).toBe('0');
  });
});

describe('planChange', () => {
  const current = { position: 2, interval: 'MONTH', status: 'ACTIVE' } as const;
  const change = (
    position: number,
    interval: 'MONTH' | 'YEAR',
    credit = '100',
    from: Parameters<typeof planChange>[0] = current,
  ) => planChange(from, { position, interval, price: '5990' }, credit, '10');

  it('charges for more now, and gives less at the end of the period', () => {
    expect(change(3, 'MONTH')).toBe('UPGRADE');
    expect(change(2, 'YEAR')).toBe('UPGRADE');
    expect(change(2, 'MONTH')).toBe('KEEP');
    expect(change(1, 'MONTH')).toBe('AT_RENEWAL');
    expect(change(1, 'YEAR')).toBe('AT_RENEWAL');
    expect(change(2, 'MONTH', '0', { ...current, interval: 'YEAR' })).toBe('AT_RENEWAL');
  });

  it('waits when the credit covers the new plan, so nobody loses money', () => {
    expect(change(3, 'MONTH', '24000')).toBe('AT_RENEWAL');
    expect(change(3, 'MONTH', '5985')).toBe('AT_RENEWAL');
    expect(change(3, 'MONTH', '5980')).toBe('UPGRADE');
  });

  it.each(['TRIALING', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'] as const)(
    'asks for a full period when nothing is paid (%s)',
    (status) => expect(change(2, 'MONTH', '0', { ...current, status })).toBe('PAY'),
  );
});
