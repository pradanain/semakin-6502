import { countBusinessDaysWita, getWitaDayRange, toWitaDateKey } from '../wita';

describe('WITA calendar boundaries', () => {
  it.each([
    ['2024-05-01T00:00:00+08:00', '2024-04-30T16:00:00.000Z'],
    ['2024-05-01T23:59:59.999+08:00', '2024-04-30T16:00:00.000Z'],
    ['2024-05-31T23:59:59.999+08:00', '2024-05-30T16:00:00.000Z'],
    ['2025-01-01T00:00:00+08:00', '2024-12-31T16:00:00.000Z'],
  ])('normalizes %s to its WITA day start', (input, expected) => {
    const range = getWitaDayRange(new Date(input));
    expect(range.start.toISOString()).toBe(expected);
    expect(range.end.getTime() - range.start.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('keeps December and January date keys independent from host timezone', () => {
    expect(toWitaDateKey(new Date('2024-12-31T16:00:00.000Z'))).toBe('2025-01-01');
    expect(toWitaDateKey(new Date('2024-12-31T15:59:59.999Z'))).toBe('2024-12-31');
  });

  it('counts weekdays after the last report and excludes WITA holidays', () => {
    const holidays = new Set(['2025-01-01']);
    const from = new Date('2024-12-27T16:00:00.000Z');
    const to = new Date('2025-01-01T16:00:00.000Z');

    expect(countBusinessDaysWita(from, to, holidays)).toBe(3);
  });
});
