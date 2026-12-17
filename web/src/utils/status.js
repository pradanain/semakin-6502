export const STATUS = {
  BELUM: 'Belum',
  SEDANG_DIKERJAKAN: 'Sedang Dikerjakan',
  SELESAI_DIKERJAKAN: 'Selesai Dikerjakan',
};

export const STATUS_LABELS = {
  [STATUS.BELUM]: 'Belum',
  [STATUS.SEDANG_DIKERJAKAN]: 'Sedang',
  [STATUS.SELESAI_DIKERJAKAN]: 'Selesai',
};

const STATUS_ALIAS_MAP = {
  belum: STATUS.BELUM,
  'belum dikerjakan': STATUS.BELUM,
  sedang: STATUS.SEDANG_DIKERJAKAN,
  'sedang dikerjakan': STATUS.SEDANG_DIKERJAKAN,
  selesai: STATUS.SELESAI_DIKERJAKAN,
  'selesai dikerjakan': STATUS.SELESAI_DIKERJAKAN,
};

export const STATUS_BADGE_STYLES = {
  [STATUS.BELUM]: 'bg-red-500 text-gray-100 dark:bg-red-600 dark:text-gray-100',
  [STATUS.SEDANG_DIKERJAKAN]: 'bg-yellow-200 text-yellow-900 dark:bg-yellow-600 dark:text-gray-100',
  [STATUS.SELESAI_DIKERJAKAN]: 'bg-green-200 text-green-900 dark:bg-green-600 dark:text-gray-100',
};

export function normalizeStatus(status) {
  if (status == null) return '';
  const value = String(status).trim();
  if (!value) return '';
  const normalized = value.toLowerCase();
  if (STATUS_ALIAS_MAP[normalized]) {
    return STATUS_ALIAS_MAP[normalized];
  }
  const matched = Object.values(STATUS).find((item) => item.toLowerCase() === normalized);
  return matched || value;
}

export function formatStatus(status) {
  const normalized = normalizeStatus(status);
  if (!normalized) return status || '-';
  return STATUS_LABELS[normalized] || normalized;
}

export default STATUS;
