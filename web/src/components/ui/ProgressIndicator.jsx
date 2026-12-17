import clsx from 'clsx';

import getProgressColor from '../../utils/progressColor';

export default function ProgressIndicator({ value }) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return <span className="text-sm text-gray-500">-</span>;
  }

  const clamped = Math.min(100, Math.max(0, Math.round(value)));
  const barColor = getProgressColor(clamped);
  const badgeTextColor = barColor.includes('yellow') ? 'text-gray-900' : 'text-white';

  return (
    <div className="flex w-full flex-col items-center gap-2">
      <span
        className={clsx('rounded-full px-2 py-0.5 text-xs font-semibold', badgeTextColor, barColor)}
      >
        {clamped}%
      </span>
      <div
        className="relative h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
        role="progressbar"
        aria-label={`Progress ${clamped}%`}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={clsx('h-full rounded-full transition-all duration-200', barColor)}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
