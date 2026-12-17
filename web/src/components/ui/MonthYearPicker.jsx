import { Listbox, Transition } from '@headlessui/react';
import { ChevronUpDownIcon, CheckIcon } from '@heroicons/react/20/solid';
import { Fragment, useEffect, useMemo } from 'react';

import {
  clampMonthForYear,
  clampYearToRange,
  getFilterYears,
  normalizeMonthOptions,
} from '../../utils/filterOptions';
import months from '../../utils/months';

export default function MonthYearPicker({
  month,
  year,
  onMonthChange,
  onYearChange,
  className = '',
  minYear,
  maxYear,
  yearOptions,
  monthOptions,
  yearFirst = false,
}) {
  const showYear = typeof onYearChange === 'function';
  const today = useMemo(() => new Date(), []);
  const currentYear = today.getFullYear();
  const years = useMemo(() => {
    if (!showYear) return [];
    if (Array.isArray(yearOptions) && yearOptions.length) {
      const normalized = yearOptions
        .map((y) => Number(y))
        .filter((y) => Number.isFinite(y))
        .sort((a, b) => a - b);
      const limited = normalized.filter((y) => y <= currentYear && y >= currentYear - 1);
      const unique = Array.from(new Set([...limited, ...getFilterYears(today)]));
      return unique.sort((a, b) => a - b);
    }
    const start = Number.isFinite(minYear) ? Number(minYear) : currentYear - 1;
    const end = Number.isFinite(maxYear) ? Number(maxYear) : currentYear;
    const range = [];
    for (let y = start; y <= end; y++) {
      range.push(y);
    }
    const merged = Array.from(new Set([...range, ...getFilterYears(today)])).filter((y) => {
      return y <= currentYear && y >= currentYear - 1;
    });
    return merged.sort((a, b) => a - b);
  }, [currentYear, maxYear, minYear, showYear, today, yearOptions]);

  const allowedMonths = useMemo(
    () => normalizeMonthOptions(year, monthOptions, today),
    [monthOptions, today, year]
  );

  useEffect(() => {
    if (!showYear || !onYearChange) return;
    const safeYear = clampYearToRange(year, today);
    if (Number(year) !== safeYear) {
      onYearChange(safeYear);
    }
  }, [onYearChange, showYear, today, year]);

  useEffect(() => {
    if (!onMonthChange) return;
    const safeMonth = clampMonthForYear(year, month, today);
    if (month === safeMonth || (month === '' && safeMonth === '')) return;
    onMonthChange(safeMonth);
  }, [month, onMonthChange, today, year]);

  const buttonClass =
    'relative w-full cursor-pointer rounded-xl bg-gray-50 dark:bg-gray-800 py-2 pl-4 pr-10 border border-gray-300 dark:border-gray-600 shadow-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-500';

  const optionsClass =
    'absolute mt-1 max-h-60 w-full overflow-auto rounded-xl bg-white dark:bg-gray-700 py-1 text-base shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none sm:text-sm z-50';

  const monthSelect = (
    <div className="w-full sm:w-36">
      <Listbox value={month} onChange={onMonthChange}>
        <div className="relative mt-1">
          <Listbox.Button className={buttonClass} aria-label="Pilih bulan">
            <span className="block truncate">{month ? months[Number(month) - 1] : 'Bulan'}</span>
            <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
              <ChevronUpDownIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
            </span>
          </Listbox.Button>
          <Transition
            as={Fragment}
            leave="transition ease-in duration-100"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <Listbox.Options className={optionsClass}>
              <Listbox.Option
                value=""
                className={({ active }) =>
                  `relative cursor-pointer select-none py-2 pl-10 pr-4 ${
                    active
                      ? 'bg-blue-100 dark:bg-gray-600 text-blue-900 dark:text-white'
                      : 'text-gray-900 dark:text-gray-100'
                  }`
                }
              >
                {({ selected }) => (
                  <>
                    <span className={`block truncate ${selected ? 'font-medium' : 'font-normal'}`}>
                      Bulan
                    </span>
                    {selected && (
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-blue-600 dark:text-blue-400">
                        <CheckIcon className="h-5 w-5" aria-hidden="true" />
                      </span>
                    )}
                  </>
                )}
              </Listbox.Option>
              {allowedMonths.map((m) => (
                <Listbox.Option
                  key={m}
                  value={m}
                  className={({ active }) =>
                    `relative cursor-pointer select-none py-2 pl-10 pr-4 ${
                      active
                        ? 'bg-blue-100 dark:bg-gray-600 text-blue-900 dark:text-white'
                        : 'text-gray-900 dark:text-gray-100'
                    }`
                  }
                >
                  {({ selected }) => (
                    <>
                      <span
                        className={`block truncate ${selected ? 'font-medium' : 'font-normal'}`}
                      >
                        {months[m - 1]}
                      </span>
                      {selected && (
                        <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-blue-600 dark:text-blue-400">
                          <CheckIcon className="h-5 w-5" aria-hidden="true" />
                        </span>
                      )}
                    </>
                  )}
                </Listbox.Option>
              ))}
            </Listbox.Options>
          </Transition>
        </div>
      </Listbox>
    </div>
  );

  const yearSelect = showYear && (
    <div className="w-full sm:w-36">
      <Listbox
        value={year === undefined || year === null ? '' : String(year)}
        onChange={(val) => onYearChange?.(val === '' ? '' : Number(val))}
      >
        <div className="relative mt-1">
          <Listbox.Button className={buttonClass} aria-label="Pilih tahun">
            <span className="block truncate">{year ? year : 'Tahun'}</span>
            <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
              <ChevronUpDownIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
            </span>
          </Listbox.Button>
          <Transition
            as={Fragment}
            leave="transition ease-in duration-100"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <Listbox.Options className={optionsClass}>
              <Listbox.Option
                value=""
                className={({ active }) =>
                  `relative cursor-pointer select-none py-2 pl-10 pr-4 ${
                    active
                      ? 'bg-blue-100 dark:bg-gray-600 text-blue-900 dark:text-white'
                      : 'text-gray-900 dark:text-gray-100'
                  }`
                }
              >
                {({ selected }) => (
                  <>
                    <span className={`block truncate ${selected ? 'font-medium' : 'font-normal'}`}>
                      Tahun
                    </span>
                    {selected && (
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-blue-600 dark:text-blue-400">
                        <CheckIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                    )}
                  </>
                )}
              </Listbox.Option>
              {years.map((y) => (
                <Listbox.Option
                  key={y}
                  value={String(y)}
                  className={({ active }) =>
                    `relative cursor-pointer select-none py-2 pl-10 pr-4 ${
                      active
                        ? 'bg-blue-100 dark:bg-gray-600 text-blue-900 dark:text-white'
                        : 'text-gray-900 dark:text-gray-100'
                    }`
                  }
                >
                  {({ selected }) => (
                    <>
                      <span
                        className={`block truncate ${selected ? 'font-medium' : 'font-normal'}`}
                      >
                        {y}
                      </span>
                      {selected && (
                        <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-blue-600 dark:text-blue-400">
                          <CheckIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                      )}
                    </>
                  )}
                </Listbox.Option>
              ))}
            </Listbox.Options>
          </Transition>
        </div>
      </Listbox>
    </div>
  );

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center sm:flex-nowrap gap-2 ${className}`.trim()}
    >
      {yearFirst && yearSelect}
      {monthSelect}
      {!yearFirst && yearSelect}
    </div>
  );
}
