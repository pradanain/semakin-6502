export function hasBuktiLink(value?: string | null): boolean {
  return typeof value === 'string' ? value.trim().length > 0 : Boolean(value);
}

export function clampProgress(value?: number | null): number | undefined {
  if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function startOfUtcWeek(date: Date): Date {
  const result = new Date(date);
  result.setUTCHours(0, 0, 0, 0);
  result.setUTCDate(result.getUTCDate() - result.getUTCDay());
  return result;
}

export function isSameUtcWeek(first: Date, second: Date): boolean {
  return startOfUtcWeek(first).getTime() === startOfUtcWeek(second).getTime();
}

export function endOfUtcDay(date: Date): Date {
  const result = new Date(date);
  if (Number.isNaN(result.getTime())) return result;
  result.setUTCHours(23, 59, 59, 999);
  return result;
}
