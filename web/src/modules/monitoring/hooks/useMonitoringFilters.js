import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import {
  clampMonthForYear,
  clampYearToRange,
  getMonthsForYear,
} from '../../../utils/filterOptions';
import { getCurrentWeekIndex, getWeekStarts } from '../utils/date';

const TABS = ['harian', 'mingguan', 'bulanan'];

export function useMonitoringFilters(defaultTeamId = '') {
  const location = useLocation();
  const navigate = useNavigate();
  const initFromQuery = useRef(false);
  const requestedWeekIndex = useRef(null);
  const queryTeamProvided = useRef(false);
  const lastDefaultRef = useRef(defaultTeamId ? String(defaultTeamId) : '');

  const today = useMemo(() => new Date(), []);
  const normalizeYear = useCallback((value) => clampYearToRange(value, today), [today]);
  const normalizeMonthIndex = useCallback(
    (targetYear, idx) => {
      const allowedMonths = getMonthsForYear(targetYear, today);
      if (!allowedMonths.length) return today.getMonth();
      const numericIdx = Number(idx);
      const monthNumber = numericIdx + 1;
      if (allowedMonths.includes(monthNumber)) return numericIdx;
      const fallback = allowedMonths[allowedMonths.length - 1] - 1;
      return Math.max(0, Math.min(fallback, numericIdx));
    },
    [today]
  );

  const [tab, setTab] = useState('harian');
  const [monthIndex, setMonthIndexState] = useState(today.getMonth());
  const [weekIndex, setWeekIndex] = useState(0);
  const [weekStarts, setWeekStarts] = useState([]);
  const [year, setYearState] = useState(today.getFullYear());
  const [teamIdState, setTeamIdState] = useState(() =>
    defaultTeamId ? String(defaultTeamId) : ''
  );
  const [monthlyMode, setMonthlyMode] = useState('current');

  const setMonthIndex = useCallback(
    (val) =>
      setMonthIndexState((prev) => {
        const next = typeof val === 'function' ? val(prev) : val;
        const safe = clampMonthForYear(year, Number(next) + 1, today);
        if (safe === '') return prev;
        return safe - 1;
      }),
    [today, year]
  );

  const setYear = useCallback(
    (val) =>
      setYearState((prev) => {
        const next = typeof val === 'function' ? val(prev) : val;
        return normalizeYear(next);
      }),
    [normalizeYear]
  );

  const setTeamId = useCallback((value) => {
    queryTeamProvided.current = true;
    setTeamIdState(value ? String(value) : '');
  }, []);

  useEffect(() => {
    setMonthIndexState((prev) => normalizeMonthIndex(year, prev));
  }, [normalizeMonthIndex, year]);

  useEffect(() => {
    if (initFromQuery.current) return;
    const params = new URLSearchParams(location.search);
    const qTab = params.get('tab');
    const qMonth = parseInt(params.get('month'), 10);
    const qYear = parseInt(params.get('year'), 10);
    const qWeek = parseInt(params.get('week'), 10);
    const qTeam = params.get('team');
    const qMode = params.get('monthlyMode');

    if (TABS.includes(qTab)) setTab(qTab);
    if (!Number.isNaN(qYear)) setYear(qYear);
    if (!Number.isNaN(qMonth) && qMonth >= 1 && qMonth <= 12) {
      setMonthIndex(qMonth - 1);
    }
    if (!Number.isNaN(qWeek)) {
      requestedWeekIndex.current = qWeek - 1;
    }
    if (qTeam) {
      setTeamIdState(qTeam);
      queryTeamProvided.current = true;
    }
    if (qMode === 'year' || qMode === 'current') setMonthlyMode(qMode);

    initFromQuery.current = true;
  }, [location.search, setMonthIndex, setYear]);

  useEffect(() => {
    if (!initFromQuery.current) return;
    const normalizedDefault = defaultTeamId ? String(defaultTeamId) : '';
    setTeamIdState((prev) => {
      if (queryTeamProvided.current && prev) return prev;
      if (!prev) return normalizedDefault;
      if (prev === lastDefaultRef.current && normalizedDefault && normalizedDefault !== prev) {
        return normalizedDefault;
      }
      return prev;
    });
    lastDefaultRef.current = normalizedDefault;
  }, [defaultTeamId]);

  useEffect(() => {
    const starts = getWeekStarts(monthIndex, year);
    setWeekStarts(starts);

    if (tab !== 'mingguan') {
      setWeekIndex((prev) => Math.min(prev, Math.max(starts.length - 1, 0)));
      return;
    }

    if (requestedWeekIndex.current != null) {
      const idx = requestedWeekIndex.current;
      requestedWeekIndex.current = null;
      if (idx >= 0 && idx < starts.length) {
        setWeekIndex(idx);
        return;
      }
    }

    const isCurrentMonth = monthIndex === today.getMonth() && year === today.getFullYear();
    if (isCurrentMonth) {
      const currentIdx = getCurrentWeekIndex(starts);
      if (currentIdx !== -1) {
        setWeekIndex(currentIdx);
        return;
      }
    }
    setWeekIndex(0);
  }, [monthIndex, year, tab, today]);

  useEffect(() => {
    if (!initFromQuery.current) return;
    const params = new URLSearchParams();
    params.set('tab', tab);
    params.set('month', String(monthIndex + 1));
    params.set('year', String(year));
    if (tab === 'mingguan') {
      params.set('week', String(weekIndex + 1));
    }
    if (teamIdState) params.set('team', teamIdState);
    if (monthlyMode !== 'current') params.set('monthlyMode', monthlyMode);

    navigate(
      { pathname: location.pathname, search: `?${params.toString()}` },
      {
        replace: true,
      }
    );
  }, [tab, monthIndex, weekIndex, year, teamIdState, monthlyMode, navigate, location.pathname]);

  return {
    tab,
    setTab,
    monthIndex,
    setMonthIndex,
    weekIndex,
    setWeekIndex,
    weekStarts,
    year,
    setYear,
    teamId: teamIdState,
    setTeamId,
    monthlyMode,
    setMonthlyMode,
  };
}
