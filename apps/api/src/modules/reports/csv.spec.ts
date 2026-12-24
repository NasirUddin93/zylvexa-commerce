import { type CsvColumn, toCsv } from './csv';

describe('toCsv', () => {
  const columns: CsvColumn<{ name: string; amount: string | null }>[] = [
    ['Name', (r) => r.name],
    ['Amount', (r) => r.amount],
  ];
  const lines = (name: string, amount: string | null = '1.00') =>
    toCsv(columns, [{ name, amount }]).slice(1).split('\r\n');

  it('starts with a byte order mark and a header', () => {
    expect(toCsv(columns, [])).toBe('\uFEFFName,Amount\r\n');
  });

  it('quotes separators, quotes and line breaks', () => {
    expect(lines('Mug, "big"')[1]).toBe('"Mug, ""big""",1.00');
    expect(toCsv(columns, [{ name: 'a\nb', amount: null }])).toContain('"a\nb",\r\n');
  });

  it('keeps negative numbers and disarms formulas', () => {
    expect(lines('মগ', '-5.50')[1]).toBe('মগ,-5.50');
    expect(lines('=HYPERLINK("http://x")')[1]).toBe(`"'=HYPERLINK(""http://x"")",1.00`);
    expect(lines('-1+2')[1]).toBe(`'-1+2,1.00`);
    expect(lines('@cmd')[1]).toBe(`'@cmd,1.00`);
  });
});
