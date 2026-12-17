const DAY_MS = 24 * 60 * 60 * 1000;
const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;

export type WitaDayRange = {
  start: Date;
  end: Date;
};

export function getWitaCalendarParts(date: Date) {
  const shifted = new Date(date.getTime() + WITA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    monthIndex: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
  };
}

export function getWitaDayRange(date: Date): WitaDayRange {
  const { year, monthIndex, day } = getWitaCalendarParts(date);
  const start = new Date(Date.UTC(year, monthIndex, day) - WITA_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

export function toWitaDateKey(date: Date): string {
  const { year, monthIndex, day } = getWitaCalendarParts(date);
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function countBusinessDaysWita(from: Date, to: Date, holidays: ReadonlySet<string>): number {
  const fromStart = getWitaDayRange(from).start;
  const toStart = getWitaDayRange(to).start;
  if (toStart <= fromStart) return 0;

  let workdays = 0;
  for (let cursor = fromStart.getTime() + DAY_MS; cursor <= toStart.getTime(); cursor += DAY_MS) {
    const date = new Date(cursor);
    const { dayOfWeek } = getWitaCalendarParts(date);
    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !holidays.has(toWitaDateKey(date))) {
      workdays += 1;
    }
  }
  return workdays;
}
