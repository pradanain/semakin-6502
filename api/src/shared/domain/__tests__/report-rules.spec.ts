import {
  clampProgress,
  endOfUtcDay,
  hasBuktiLink,
  isSameUtcWeek,
  startOfUtcWeek,
} from '../report-rules';

describe('report business rules', () => {
  it('normalizes evidence and progress without changing status semantics', () => {
    expect(hasBuktiLink('  ')).toBe(false);
    expect(hasBuktiLink('https://example.test/evidence')).toBe(true);
    expect(clampProgress(-1)).toBe(0);
    expect(clampProgress(49.6)).toBe(50);
    expect(clampProgress(101)).toBe(100);
  });

  it('maps UTC week boundaries deterministically', () => {
    expect(startOfUtcWeek(new Date('2024-06-05T23:59:00.000Z'))).toEqual(
      new Date('2024-06-02T00:00:00.000Z')
    );
    expect(
      isSameUtcWeek(new Date('2024-06-02T00:00:00.000Z'), new Date('2024-06-08T23:59:59.999Z'))
    ).toBe(true);
    expect(endOfUtcDay(new Date('2024-06-08T10:00:00.000Z'))).toEqual(
      new Date('2024-06-08T23:59:59.999Z')
    );
  });
});
