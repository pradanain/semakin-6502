function parseEnvList(name: string): string[] {
  const raw = process.env[name];
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
}

export const getHolidaysByYear = (year: number): string[] => [
  `${year}-01-01`,
  `${year}-02-10`,
  `${year}-03-28`,
  `${year}-03-29`,
  `${year}-05-01`,
  `${year}-05-02`,
  `${year}-08-17`,
  `${year}-12-25`,
  `${year}-12-26`,
];

export function getHolidaySet(reference = new Date()): Set<string> {
  const y = getWitaCalendarParts(reference).year;
  const base = [...getHolidaysByYear(y - 1), ...getHolidaysByYear(y), ...getHolidaysByYear(y + 1)];
  const env = parseEnvList('HOLIDAYS');
  return new Set([...base, ...env]);
}

export function isHolidayLocal(date: Date, set = getHolidaySet()): boolean {
  return set.has(toWitaDateKey(date));
}
import { getWitaCalendarParts, toWitaDateKey } from './wita';
