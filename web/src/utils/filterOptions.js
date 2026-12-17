const buildRange = (count, start = 1) => Array.from({ length: count }, (_, i) => i + start);

export const getFilterYears = (currentDate = new Date()) => {
  const currentYear = currentDate.getFullYear();
  const previousYear = currentYear - 1;
  return [previousYear, currentYear];
};

export const getMonthsForYear = (year, currentDate = new Date()) => {
  const numericYear = Number(year);
  if (!Number.isFinite(numericYear)) return [];

  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth() + 1;

  if (numericYear < currentYear) return buildRange(12);
  if (numericYear === currentYear) return buildRange(currentMonth);
  return [];
};

export const clampYearToRange = (year, currentDate = new Date()) => {
  const [previousYear, currentYear] = getFilterYears(currentDate);
  const numericYear = Number(year);
  if (!Number.isFinite(numericYear)) return currentYear;
  if (numericYear <= previousYear) return previousYear;
  if (numericYear >= currentYear) return currentYear;
  return numericYear;
};

export const clampMonthForYear = (year, month, currentDate = new Date()) => {
  const allowedMonths = getMonthsForYear(year, currentDate);
  if (!allowedMonths.length) return '';

  if (month === '' || month === null || month === undefined) return '';
  const numericMonth = Number(month);
  if (allowedMonths.includes(numericMonth)) return numericMonth;
  if (!Number.isFinite(numericMonth) || numericMonth < 1) return '';
  return allowedMonths[allowedMonths.length - 1];
};

export const normalizeMonthOptions = (year, monthOptions, currentDate = new Date()) => {
  const allowedForYear = getMonthsForYear(year, currentDate);
  if (!allowedForYear.length) return [];

  if (Array.isArray(monthOptions) && monthOptions.length) {
    return monthOptions
      .map((m) => Number(m))
      .filter((m) => Number.isFinite(m))
      .filter((m) => m >= 1 && m <= 12)
      .filter((m) => allowedForYear.includes(m));
  }
  return allowedForYear;
};
