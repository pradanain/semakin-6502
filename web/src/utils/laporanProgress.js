const PROGRESS_FIELDS = [
  ['progressPenugasan'],
  ['progressPercent'],
  ['progress'],
  ['laporanProgress'],
  ['penugasan', 'progressPenugasan'],
  ['penugasan', 'progressPercent'],
  ['tambahan', 'progressPenugasan'],
  ['tambahan', 'progressPercent'],
];

const parseDateValue = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
};

const getRowDate = (row) => {
  if (!row) return null;
  return (
    parseDateValue(row.tanggal) ||
    parseDateValue(row.date) ||
    parseDateValue(row.startDate) ||
    parseDateValue(row.createdAt) ||
    null
  );
};

const readField = (row, path) => {
  if (!row) return undefined;
  return path.reduce((acc, key) => (acc == null ? acc : acc[key]), row);
};

export const getReportProgressValue = (row) => {
  for (const path of PROGRESS_FIELDS) {
    const value = readField(row, path);
    if (value === undefined || value === null || value === '') continue;
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isNaN(numeric)) {
      return numeric;
    }
  }
  return null;
};

export const getLaporanFormDateValue = (form) => {
  if (!form) return null;
  if (form.dateMode === 'range') {
    return form.endDate || form.startDate || form.tanggal || form.date || null;
  }
  return form.tanggal || form.date || form.startDate || null;
};

export const getLatestProgressBeforeDate = (reports, targetDate, excludeId) => {
  if (!Array.isArray(reports) || reports.length === 0) return null;
  const target = parseDateValue(targetDate);
  const excludeKey = excludeId != null ? String(excludeId) : null;

  const datedEntries = [];
  const undatedEntries = [];

  for (const row of reports) {
    if (!row) continue;
    if (excludeKey != null && row.id != null && String(row.id) === excludeKey) continue;
    const progress = getReportProgressValue(row);
    if (progress == null) continue;
    const date = getRowDate(row);
    if (date) {
      datedEntries.push({ date, progress });
    } else {
      undatedEntries.push({ progress });
    }
  }

  if (!datedEntries.length && !undatedEntries.length) return null;

  datedEntries.sort((a, b) => a.date - b.date);

  if (target) {
    const eligible = datedEntries.filter((entry) => entry.date.getTime() <= target.getTime());
    if (eligible.length) {
      return eligible[eligible.length - 1].progress;
    }
  }

  if (datedEntries.length) {
    return datedEntries[datedEntries.length - 1].progress;
  }

  return undatedEntries[undatedEntries.length - 1].progress;
};
