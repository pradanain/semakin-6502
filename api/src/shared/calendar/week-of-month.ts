const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;

export function getWeekOfMonthForCalendarDate(year: number, monthIndex: number, day: number) {
  const offset = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  return Math.floor((day + offset - 1) / 7) + 1;
}

export function getWeekOfMonth(date: Date) {
  const wita = new Date(date.getTime() + WITA_OFFSET_MS);
  return getWeekOfMonthForCalendarDate(
    wita.getUTCFullYear(),
    wita.getUTCMonth(),
    wita.getUTCDate()
  );
}

export function getWeekOfMonthRange(year: number, month: number, week: number) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(week)) return null;
  if (month < 1 || month > 12 || week < 1 || week > 6) return null;

  const first = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = first.getUTCDay();
  const firstDay = Math.max(1, (week - 1) * 7 - offset + 1);
  const endDayExclusive = Math.min(daysInMonth + 1, week * 7 - offset + 1);
  if (firstDay >= endDayExclusive) return null;

  return {
    start: new Date(Date.UTC(year, month - 1, firstDay) - WITA_OFFSET_MS),
    end: new Date(Date.UTC(year, month - 1, endDayExclusive) - WITA_OFFSET_MS),
  };
}

export function getWitaMonthRange(year: number, month: number) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  return {
    start: new Date(Date.UTC(year, month - 1, 1) - WITA_OFFSET_MS),
    end: new Date(Date.UTC(year, month, 1) - WITA_OFFSET_MS),
  };
}
