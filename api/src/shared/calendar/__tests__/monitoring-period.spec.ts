import { buildWeekRanges, getWeekRange, resolveWeekPeriod } from '../monitoring-period';

describe('monitoring period mapping', () => {
  it('builds a Sunday-through-Saturday UTC range', () => {
    expect(getWeekRange(new Date('2024-06-05T12:00:00.000Z'))).toEqual({
      rangeStart: new Date('2024-06-02T00:00:00.000Z'),
      rangeEnd: new Date('2024-06-08T23:59:59.999Z'),
    });
  });

  it('retains the requested month when a week crosses a month boundary', () => {
    const { rangeStart } = getWeekRange(new Date('2024-06-01T00:00:00.000Z'));
    expect(resolveWeekPeriod(rangeStart, new Date('2024-06-01T00:00:00.000Z'))).toEqual({
      minggu: 1,
      bulan: '6',
      tahun: 2024,
    });
  });

  it('handles December to January without using the host timezone', () => {
    const target = new Date('2025-01-01T00:00:00.000Z');
    const { rangeStart } = getWeekRange(target);
    expect(resolveWeekPeriod(rangeStart, target)).toEqual({ minggu: 1, bulan: '1', tahun: 2025 });
  });

  it('covers every week intersecting the requested month', () => {
    const ranges = buildWeekRanges(
      new Date('2024-06-01T00:00:00.000Z'),
      new Date('2024-06-30T00:00:00.000Z')
    );
    expect(ranges).toHaveLength(6);
    expect(ranges[0].start).toEqual(new Date('2024-05-26T00:00:00.000Z'));
    expect(ranges[5].end).toEqual(new Date('2024-07-06T23:59:59.999Z'));
  });
});
