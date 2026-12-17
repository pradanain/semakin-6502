export function getWeekOfMonth(date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const offset = first.getDay();
  return Math.floor((date.getDate() + offset - 1) / 7) + 1;
}

export function getLocalDateInputValue(date = new Date()) {
  const target = date instanceof Date ? new Date(date) : new Date(date);
  if (Number.isNaN(target.getTime())) return '';
  const adjusted = new Date(target.getTime() - target.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 10);
}

export function startOfWeek(date) {
  const d = date instanceof Date ? new Date(date) : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCHours(0, 0, 0, 0);
  const offset = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - offset);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function isSameWeek(a, b) {
  const startA = startOfWeek(a);
  const startB = startOfWeek(b);
  if (!startA || !startB) return false;
  return startA.getTime() === startB.getTime();
}

export default getWeekOfMonth;
