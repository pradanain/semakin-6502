import { STATUS_BADGE_STYLES, formatStatus, normalizeStatus } from '../../utils/status';

const DEFAULT_STATUS_CLASS = 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200';

export default function StatusBadge({ status }) {
  const normalized = normalizeStatus(status);
  const cls = STATUS_BADGE_STYLES[normalized] || DEFAULT_STATUS_CLASS;
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${cls}`}>
      {formatStatus(normalized || status)}
    </span>
  );
}
