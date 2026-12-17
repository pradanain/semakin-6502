import { getWeekOfMonthForCalendarDate } from './week-of-month';

export type WeekRange = {
  start: Date;
  end: Date;
};

export function getWeekRange(date: Date): { rangeStart: Date; rangeEnd: Date } {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  const offset = start.getUTCDay();
  start.setUTCDate(start.getUTCDate() - offset);

  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  end.setUTCHours(23, 59, 59, 999);

  return { rangeStart: start, rangeEnd: end };
}

export function buildWeekRanges(monthStart: Date, monthEnd: Date): WeekRange[] {
  const ranges: WeekRange[] = [];
  const firstRangeStart = getWeekRange(monthStart).rangeStart;
  const monthEndInclusive = new Date(monthEnd);
  monthEndInclusive.setUTCHours(23, 59, 59, 999);

  for (
    let start = new Date(firstRangeStart);
    start <= monthEndInclusive;
    start.setUTCDate(start.getUTCDate() + 7)
  ) {
    const rangeStart = new Date(start);
    rangeStart.setUTCHours(0, 0, 0, 0);
    const rangeEnd = new Date(rangeStart);
    rangeEnd.setUTCDate(rangeStart.getUTCDate() + 6);
    rangeEnd.setUTCHours(23, 59, 59, 999);
    ranges.push({ start: rangeStart, end: rangeEnd });
  }

  return ranges;
}

export function resolveWeekPeriod(rangeStart: Date, targetDate: Date) {
  const start = new Date(rangeStart);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);

  type Bucket = { count: number; firstDate: Date; month: number; year: number };
  const buckets = new Map<string, Bucket>();

  for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const year = cursor.getUTCFullYear();
    const month = cursor.getUTCMonth();
    const key = `${year}-${month}`;
    const firstDate = new Date(cursor);
    firstDate.setUTCHours(0, 0, 0, 0);
    const existing = buckets.get(key);
    if (existing) existing.count += 1;
    else buckets.set(key, { count: 1, firstDate, month, year });
  }

  const targetKey = `${targetDate.getUTCFullYear()}-${targetDate.getUTCMonth()}`;
  const targetBucket = buckets.get(targetKey) ?? null;
  let selectedKey = targetKey;
  let selected = targetBucket;

  if (!selected) {
    for (const [key, bucket] of buckets.entries()) {
      if (
        !selected ||
        bucket.count > selected.count ||
        (bucket.count === selected.count &&
          bucket.year * 12 + bucket.month > selected.year * 12 + selected.month)
      ) {
        selected = bucket;
        selectedKey = key;
      }
    }
  }

  if (!selected) {
    const fallbackMonth = start.getUTCMonth();
    const fallbackYear = start.getUTCFullYear();
    selectedKey = `${fallbackYear}-${fallbackMonth}`;
    selected = {
      count: 7,
      firstDate: new Date(start),
      month: fallbackMonth,
      year: fallbackYear,
    };
  }

  const useTargetPeriod = selectedKey === targetKey && Boolean(targetBucket);
  const effectiveDate = useTargetPeriod ? new Date(targetDate) : new Date(selected.firstDate);
  effectiveDate.setUTCHours(0, 0, 0, 0);

  return {
    minggu: getWeekOfMonthForCalendarDate(
      effectiveDate.getUTCFullYear(),
      effectiveDate.getUTCMonth(),
      effectiveDate.getUTCDate()
    ),
    bulan: useTargetPeriod ? String(targetDate.getUTCMonth() + 1) : String(selected.month + 1),
    tahun: useTargetPeriod ? targetDate.getUTCFullYear() : selected.year,
  };
}
