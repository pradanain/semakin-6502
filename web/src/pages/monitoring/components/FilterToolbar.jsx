import { Listbox } from '@headlessui/react';
import { ChevronUpDownIcon, CheckIcon } from '@heroicons/react/20/solid';
import { useEffect, useMemo } from 'react';

import {
  clampMonthForYear,
  clampYearToRange,
  getFilterYears,
  getMonthsForYear,
} from '../../../utils/filterOptions';
import months from '../../../utils/months';
import { useAuth } from '../../auth/useAuth';

export default function FilterToolbar({
  tab,
  monthlyMode,
  monthIndex,
  setMonthIndex,
  weekIndex,
  setWeekIndex,
  weekStarts = [],
  year,
  setYear,
  teamId,
  setTeamId,
  teams = [],
}) {
  const { user } = useAuth() || {};
  const userRoles = Array.isArray(user?.roles) ? user.roles : [];
  const isTeamLeaderOnly =
    userRoles.includes('ketua') &&
    !userRoles.some((role) => role === 'admin' || role === 'pimpinan');
  const showTeamSelector = !isTeamLeaderOnly;

  const today = useMemo(() => new Date(), []);
  const yearOptions = useMemo(() => getFilterYears(today), [today]);
  const monthOptions = useMemo(() => getMonthsForYear(year, today), [year, today]);
  const monthIndices = useMemo(
    () => monthOptions.map((m) => m - 1).filter((m) => m >= 0 && m < months.length),
    [monthOptions]
  );
  const activeMonthLabel = useMemo(() => {
    if (!monthIndices.length) return months[monthIndex] ?? 'Bulan';
    const idx = monthIndices.includes(monthIndex)
      ? monthIndex
      : monthIndices[monthIndices.length - 1];
    return months[idx] ?? 'Bulan';
  }, [monthIndex, monthIndices]);

  useEffect(() => {
    const safeYear = clampYearToRange(year, today);
    if (safeYear !== year) setYear(safeYear);
  }, [setYear, today, year]);

  useEffect(() => {
    const safeMonth = clampMonthForYear(year, monthIndex + 1, today);
    if (safeMonth === '') return;
    const safeIndex = safeMonth - 1;
    if (safeIndex !== monthIndex) setMonthIndex(safeIndex);
  }, [monthIndex, setMonthIndex, today, year]);
  const normalizedTeams = useMemo(() => {
    return (Array.isArray(teams) ? teams : [])
      .map((team) => {
        const id = team?.id ?? team?.teamId ?? team?.value ?? team?.kode;
        const strId = id != null ? String(id) : '';
        if (!strId) return null;
        const name = team?.namaTim || team?.teamName || team?.name || team?.nama || `Tim ${strId}`;
        return { ...team, id: strId, namaTim: name };
      })
      .filter(Boolean);
  }, [teams]);

  const baseButtonClass =
    'relative w-full cursor-pointer rounded-xl bg-gray-50 dark:bg-gray-800 py-2 pl-4 pr-10 border border-gray-300 dark:border-gray-600 shadow-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-500';

  const baseOptionsClass =
    'absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-md bg-white dark:bg-gray-700 py-1 text-sm shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none';

  return (
    <div className="flex flex-wrap gap-3 items-center justify-start">
      {(tab === 'harian' || tab === 'mingguan' || tab === 'bulanan') && (
        <div className="w-36">
          <Listbox value={year} onChange={(val) => setYear(Number(val))}>
            <div className="relative">
              <Listbox.Button className={baseButtonClass} aria-label="Pilih Tahun">
                <span className="block truncate">{year}</span>
                <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  <ChevronUpDownIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
                </span>
              </Listbox.Button>
              <Listbox.Options className={baseOptionsClass}>
                {yearOptions.map((y) => (
                  <Listbox.Option
                    key={y}
                    value={y}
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
            </div>
          </Listbox>
        </div>
      )}

      {(tab === 'harian' ||
        tab === 'mingguan' ||
        (tab === 'bulanan' && monthlyMode === 'current')) && (
        <div className="w-36">
          <Listbox value={monthIndex} onChange={setMonthIndex}>
            <div className="relative">
              <Listbox.Button className={baseButtonClass}>
                <span className="block truncate">{activeMonthLabel}</span>
                <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  <ChevronUpDownIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
                </span>
              </Listbox.Button>
              <Listbox.Options className={baseOptionsClass}>
                {monthIndices.map((i) => (
                  <Listbox.Option
                    key={i}
                    value={i}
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
                          {months[i]}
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
            </div>
          </Listbox>
        </div>
      )}

      {tab === 'mingguan' && weekStarts.length > 0 && (
        <div className="w-36">
          <Listbox value={weekIndex} onChange={setWeekIndex}>
            <div className="relative">
              <Listbox.Button className={baseButtonClass}>
                <span className="block truncate">Minggu {weekIndex + 1}</span>
                <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  <ChevronUpDownIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
                </span>
              </Listbox.Button>
              <Listbox.Options className={baseOptionsClass}>
                {weekStarts.map((_, i) => (
                  <Listbox.Option
                    key={i}
                    value={i}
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
                          Minggu {i + 1}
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
            </div>
          </Listbox>
        </div>
      )}

      {showTeamSelector && (
        <div className="w-40">
          <Listbox value={teamId} onChange={(val) => setTeamId(val ?? '')}>
            <div className="relative">
              <Listbox.Button className={baseButtonClass} aria-label="Pilih Tim">
                <span className="block truncate">
                  {(() => {
                    if (!teamId) return 'Semua Tim';
                    const t = normalizedTeams.find((x) => x.id === String(teamId));
                    return t ? t.namaTim : 'Semua Tim';
                  })()}
                </span>
                <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  <ChevronUpDownIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
                </span>
              </Listbox.Button>
              <Listbox.Options className={baseOptionsClass}>
                <Listbox.Option
                  key="all"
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
                      <span
                        className={`block truncate ${selected ? 'font-medium' : 'font-normal'}`}
                      >
                        Semua Tim
                      </span>
                      {selected && (
                        <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-blue-600 dark:text-blue-400">
                          <CheckIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                      )}
                    </>
                  )}
                </Listbox.Option>
                {normalizedTeams
                  .filter((t) => t.namaTim !== 'Pimpinan')
                  .map((t) => (
                    <Listbox.Option
                      key={t.id}
                      value={t.id}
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
                            {t.namaTim}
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
            </div>
          </Listbox>
        </div>
      )}
    </div>
  );
}
