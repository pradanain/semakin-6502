import {
  getWeekOfMonth,
  getWeekOfMonthForCalendarDate,
  getWeekOfMonthRange,
} from '../week-of-month';

describe('week-of-month semantics', () => {
  it.each([
    [new Date(2024, 4, 1), 1],
    [new Date(2024, 4, 4), 1],
    [new Date(2024, 4, 5), 2],
    [new Date(2024, 4, 31), 5],
  ])('characterizes %s as week %i', (date, expected) => {
    expect(getWeekOfMonth(date)).toBe(expected);
  });

  it('returns an equivalent half-open range at the start of a month', () => {
    const range = getWeekOfMonthRange(2024, 5, 1);
    expect(range).toEqual({
      start: new Date('2024-04-30T16:00:00.000Z'),
      end: new Date('2024-05-04T16:00:00.000Z'),
    });
  });

  it('clamps the final week to the end of the month', () => {
    const range = getWeekOfMonthRange(2024, 5, 5);
    expect(range).toEqual({
      start: new Date('2024-05-25T16:00:00.000Z'),
      end: new Date('2024-05-31T16:00:00.000Z'),
    });
  });

  it('keeps a date-only WITA value on the intended calendar date', () => {
    const date = new Date('2024-05-05T00:00:00+08:00');
    expect(getWeekOfMonth(date)).toBe(2);
  });

  it('provides the same formula for callers that already own calendar parts', () => {
    expect(getWeekOfMonthForCalendarDate(2024, 4, 5)).toBe(2);
  });
});
