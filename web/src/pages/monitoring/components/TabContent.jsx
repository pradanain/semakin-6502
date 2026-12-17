import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import DailyMatrix from '../DailyMatrix';
import WeeklyMatrix from '../WeeklyMatrix';
import DailyMatrixSkeleton from './DailyMatrixSkeleton';
import MonthlyMatrix from './MonthlyMatrix';
import MonthlySummaryTable from './MonthlySummaryTable';
import WeeklyProgressTable from './WeeklyProgressTable';
import TableSkeleton from '../../../components/ui/TableSkeleton';
import apiClient, { isRequestCanceled } from '../../../lib/apiClient';
import { EXCLUDED_MONITORING_NAMES } from '../../../modules/monitoring/constants';
import { handleAxiosError } from '../../../utils/alerts';
import { getWeekOfMonth } from '../../../utils/dateUtils';
import formatWita from '../../../utils/formatWita';
import { ROLES, getUserRoles } from '../../../utils/roles';
import { STATUS } from '../../../utils/status';
import { useAuth } from '../../auth/useAuth';

const clampDateToMonth = (date, monthIndex, year) => {
  const value = new Date(date);
  const monthStart = new Date(year, monthIndex, 1);
  const monthEnd = new Date(year, monthIndex + 1, 0);
  if (value < monthStart) return monthStart;
  if (value > monthEnd) return monthEnd;
  return value;
};

export default function TabContent({
  activeTab,
  monthIndex,
  weekIndex,
  weekStarts,
  year,
  teamId = '',
  teams: teamsProp = [],
  monthlyMode: monthlyModeProp,
  onMonthlyModeChange,
  contentRef,
  lastUpdateText = '',
  lastUpdateIso = '',
  lastReportUpdate = '',
}) {
  const [loadingDaily, setLoadingDaily] = useState(false);
  const [loadingWeekly, setLoadingWeekly] = useState(false);
  const [loadingWeeklyMonth, setLoadingWeeklyMonth] = useState(false);
  const [loadingMonthly, setLoadingMonthly] = useState(false);
  const [dailyData, setDailyData] = useState([]);
  const [weeklyMonthData, setWeeklyMonthData] = useState([]);
  const [weeklyData, setWeeklyData] = useState([]);
  const [weeklyMonthView, setWeeklyMonthView] = useState([]);
  const [monthlyViewData, setMonthlyViewData] = useState([]);
  const [monthlyTasks, setMonthlyTasks] = useState([]);
  const [monthlySummary, setMonthlySummary] = useState([]);
  const [loadingMonthlyCurrent, setLoadingMonthlyCurrent] = useState(false);
  const [monthlyModeState, setMonthlyModeState] = useState('current');
  const [weeklyMode, setWeeklyMode] = useState('summary');
  const { user } = useAuth();
  const roles = getUserRoles(user);
  const isAdmin = roles.includes(ROLES.ADMIN);
  const isPimpinan = roles.includes(ROLES.PIMPINAN);
  const isKetua = roles.includes(ROLES.KETUA);
  const leaderTeamIds = useMemo(
    () => (Array.isArray(user?.teamsLed) ? user.teamsLed.map(String) : []),
    [user?.teamsLed]
  );
  const leaderTeamSignature = leaderTeamIds.join('|');
  const [tambahanItems, setTambahanItems] = useState([]);
  const normalizeName = useCallback(
    (s) => (typeof s === 'string' ? s.toLowerCase().replace(/\s+/g, ' ').trim() : ''),
    []
  );
  const rosterMembers = useMemo(() => {
    const arr = Array.isArray(teamsProp) ? teamsProp : [];
    const selectedTeams = teamId ? arr.filter((t) => String(t?.id) === String(teamId)) : arr;
    const seen = new Set();
    const list = [];
    selectedTeams.forEach((team) => {
      const members = Array.isArray(team?.members) ? team.members : [];
      members.forEach((member) => {
        const nama =
          member?.nama ??
          member?.user?.nama ??
          member?.pegawai?.nama ??
          member?.fullName ??
          member?.name;
        if (!nama || EXCLUDED_MONITORING_NAMES.includes(nama)) return;
        const normNama = normalizeName(nama);
        const rawId =
          member?.userId ??
          member?.pegawaiId ??
          member?.id ??
          member?.user?.id ??
          member?.pegawai?.id ??
          null;
        const key = rawId != null ? `id:${String(rawId)}` : normNama ? `nama:${normNama}` : null;
        if (!key || seen.has(key)) return;
        seen.add(key);
        list.push({ rawId, nama, normNama, key });
      });
    });
    list.sort((a, b) => {
      const left = a.normNama || normalizeName(a.nama) || '';
      const right = b.normNama || normalizeName(b.nama) || '';
      return left.localeCompare(right, 'id-ID');
    });
    return list;
  }, [teamsProp, teamId, normalizeName]);

  const monthlyMode = monthlyModeProp ?? monthlyModeState;
  const setMonthlyMode = useCallback(
    (val) => {
      if (monthlyModeProp === undefined) {
        setMonthlyModeState(val);
      }
      if (onMonthlyModeChange) onMonthlyModeChange(val);
    },
    [monthlyModeProp, onMonthlyModeChange]
  );

  const setMonthlyModeRef = useRef(setMonthlyMode);
  useEffect(() => {
    setMonthlyModeRef.current = setMonthlyMode;
  }, [setMonthlyMode]);

  const excludeUsers = useCallback(
    (arr) =>
      Array.isArray(arr) ? arr.filter((u) => !EXCLUDED_MONITORING_NAMES.includes(u?.nama)) : [],
    []
  );

  useEffect(() => {
    if (activeTab === 'mingguan') setWeeklyMode('summary');
    if (activeTab === 'bulanan') setMonthlyModeRef.current('current');
  }, [activeTab]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fetchTambahan = async () => {
      const normalizeTeamId = (value) =>
        value !== undefined && value !== null && value !== '' ? String(value) : '';

      const selectedTeamId = normalizeTeamId(teamId);
      const refreshToken = lastReportUpdate || undefined;

      const canUseAllEndpoint =
        isAdmin ||
        isPimpinan ||
        (isKetua &&
          (!leaderTeamIds.length || !selectedTeamId || leaderTeamIds.includes(selectedTeamId)));

      const buildParams = (base = {}) => ({
        ...base,
        __refresh: refreshToken,
      });

      const fetchFromAll = async () => {
        const params = selectedTeamId ? { teamId: selectedTeamId } : {};
        const res = await apiClient.get('/tugas-tambahan/all', {
          params: buildParams(params),
          signal,
        });
        return Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.data)
            ? res.data.data
            : [];
      };

      const fetchPersonal = async () => {
        const res = await apiClient.get('/tugas-tambahan', {
          params: buildParams(),
          signal,
        });
        return Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.data)
            ? res.data.data
            : [];
      };

      try {
        let items = [];
        if (canUseAllEndpoint) {
          try {
            items = await fetchFromAll();
          } catch (err) {
            if (err?.response?.status === 403) {
              items = await fetchPersonal();
            } else {
              throw err;
            }
          }
        } else {
          items = await fetchPersonal();
        }
        if (!signal.aborted) setTambahanItems(items);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        if (err?.response?.status === 403 && canUseAllEndpoint) {
          try {
            const fallback = await fetchPersonal();
            setTambahanItems(fallback);
            return;
          } catch (fallbackErr) {
            if (isRequestCanceled(fallbackErr)) return;
            console.error('Failed to fetch personal tambahan fallback', fallbackErr);
          }
        }

        setTambahanItems([]);
      }
    };

    fetchTambahan();
    return () => controller.abort();
  }, [
    activeTab,
    monthIndex,
    teamId,
    year,
    isAdmin,
    isPimpinan,
    isKetua,
    leaderTeamIds,
    leaderTeamSignature,
    lastReportUpdate,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fetchDaily = async () => {
      const refreshToken = lastReportUpdate || undefined;
      try {
        setLoadingDaily(true);
        const mm = String(monthIndex + 1).padStart(2, '0');
        const first = `${year}-${mm}-01`;
        const res = await apiClient.get('/monitoring/harian/bulan', {
          params: {
            tanggal: first,
            teamId: teamId || undefined,
            __refresh: refreshToken,
          },
          signal,
        });
        if (signal.aborted) return;
        const responseData = excludeUsers(res.data);
        const rowsRaw = Array.isArray(responseData) ? responseData : [];
        const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
        const zeroDetailTemplate = Array.from({ length: daysInMonth }, (_, idx) => ({
          tanggal: `${year}-${mm}-${String(idx + 1).padStart(2, '0')}`,
          count: 0,
        }));
        const cloneZeroDetail = () => zeroDetailTemplate.map((d) => ({ ...d }));
        const sanitizedRows = rowsRaw.map((row) => {
          const detail =
            Array.isArray(row?.detail) && row.detail.length > 0 ? row.detail : cloneZeroDetail();
          return { ...row, detail };
        });
        if (!rosterMembers.length) {
          setDailyData(sanitizedRows);
          return;
        }
        const byId = new Map();
        const byName = new Map();
        sanitizedRows.forEach((row) => {
          const idKey = row?.userId != null ? `id:${String(row.userId)}` : null;
          const nameKey = row?.nama ? `nama:${normalizeName(row.nama)}` : null;
          if (idKey) byId.set(idKey, row);
          if (nameKey) byName.set(nameKey, row);
        });
        const usedKeys = new Set();
        const baseline = rosterMembers.map((member) => {
          const idKey = member.rawId != null ? `id:${String(member.rawId)}` : null;
          const nameKey = member.normNama ? `nama:${member.normNama}` : null;
          const row = (idKey && byId.get(idKey)) || (nameKey && byName.get(nameKey));
          if (row) {
            if (idKey) usedKeys.add(idKey);
            if (nameKey) usedKeys.add(nameKey);
            return row;
          }
          const fallbackUserId = member.rawId != null ? member.rawId : member.nama;
          return {
            userId: fallbackUserId,
            nama: member.nama,
            detail: cloneZeroDetail(),
          };
        });
        sanitizedRows.forEach((row) => {
          const idKey = row?.userId != null ? `id:${String(row.userId)}` : null;
          const nameKey = row?.nama ? `nama:${normalizeName(row.nama)}` : null;
          const isUsed = (idKey && usedKeys.has(idKey)) || (nameKey && usedKeys.has(nameKey));
          if (!isUsed) baseline.push(row);
        });
        baseline.sort((a, b) =>
          normalizeName(a?.nama).localeCompare(normalizeName(b?.nama), 'id-ID')
        );
        setDailyData(baseline);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        handleAxiosError(err, 'Gagal mengambil monitoring harian');
      } finally {
        if (!signal.aborted) setLoadingDaily(false);
      }
    };
    if (activeTab === 'harian') fetchDaily();
    return () => controller.abort();
  }, [
    activeTab,
    monthIndex,
    teamId,
    year,
    excludeUsers,
    rosterMembers,
    normalizeName,
    lastReportUpdate,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fetchWeekly = async () => {
      const refreshToken = lastReportUpdate || undefined;
      if (!weekStarts.length || activeTab !== 'mingguan') return;
      try {
        setLoadingWeekly(true);
        const start = new Date(weekStarts[weekIndex]);
        const anchor = clampDateToMonth(start, monthIndex, year);
        const minggu = `${anchor.getFullYear()}-${String(anchor.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(anchor.getDate()).padStart(2, '0')}`;

        const monthStart = new Date(year, monthIndex, 1);
        const monthEnd = new Date(year, monthIndex + 1, 0);

        const monday = new Date(start);
        const offset = monday.getDay();
        monday.setDate(monday.getDate() - offset);

        const rangeStart = start < monthStart ? new Date(monthStart) : start;
        const rawRangeEnd = new Date(monday);
        rawRangeEnd.setDate(monday.getDate() + 6);
        const rangeEnd = rawRangeEnd > monthEnd ? new Date(monthEnd) : rawRangeEnd;
        const rangeEndExclusive = new Date(rangeEnd);
        rangeEndExclusive.setDate(rangeEndExclusive.getDate() + 1);
        const [res, penAllRes] = await Promise.all([
          apiClient.get('/monitoring/mingguan/all', {
            params: {
              minggu,
              teamId: teamId || undefined,
              __refresh: refreshToken,
            },
            signal,
          }),
          apiClient.get('/penugasan/minggu/all', {
            params: {
              minggu,
              ...(teamId ? { teamId } : {}),
              __refresh: refreshToken,
            },
            signal,
          }),
        ]);
        if (signal.aborted) return;
        const baseRows = excludeUsers(res.data);
        const penAllRaw = penAllRes?.data;
        const penAll = Array.isArray(penAllRaw)
          ? penAllRaw
          : Array.isArray(penAllRaw?.data)
            ? penAllRaw.data
            : [];

        const inWeek = (iso) => {
          const dt = new Date(iso);
          return dt >= rangeStart && dt < rangeEndExclusive;
        };
        const selectedWeekNumber = weekIndex + 1;
        const selectedMonth = monthIndex + 1;
        const selectedYear = year;
        const tambahanThisWeek = (Array.isArray(tambahanItems) ? tambahanItems : []).filter((t) => {
          if (t.tanggal) {
            const dt = new Date(t.tanggal);
            const byRange = inWeek(t.tanggal);
            const byComputedWeek =
              dt.getFullYear() === selectedYear &&
              dt.getMonth() + 1 === selectedMonth &&
              getWeekOfMonth(dt) === selectedWeekNumber;
            return byRange || byComputedWeek;
          }
          const hasPeriod =
            t.minggu !== undefined &&
            t.minggu !== null &&
            t.bulan !== undefined &&
            t.bulan !== null &&
            t.tahun !== undefined &&
            t.tahun !== null;
          if (hasPeriod) {
            const tm = parseInt(t.minggu, 10);
            const tb = parseInt(t.bulan, 10);
            const ty = parseInt(t.tahun, 10);
            return tm === selectedWeekNumber && tb === selectedMonth && ty === selectedYear;
          }
          return false;
        });

        const keyOf = (u) =>
          String(u?.userId ?? u?.pegawaiId ?? u?.user?.id ?? u?.pegawai?.id ?? u?.id ?? u?.nama);
        const nameOf = (u) =>
          u?.user?.nama ?? u?.pegawai?.nama ?? u?.nama ?? u?.fullName ?? u?.name ?? '-';

        const baseMap = new Map();
        const baseByName = new Map();
        const norm = normalizeName;
        (Array.isArray(baseRows) ? baseRows : []).forEach((r) => {
          const k = keyOf(r);
          const nm = nameOf(r);
          const baseTotal = typeof r?.total === 'number' ? r.total : 0;

          // Seed with laporan (reports) counts from API; tasks will be merged separately
          baseMap.set(k, { nama: nm, total: 0, selesai: 0, laporan: baseTotal });
          if (nm) baseByName.set(norm(nm), k);
        });

        rosterMembers.forEach((member) => {
          const nm = member?.nama;
          if (!nm) return;
          const rosterKey = member.rawId != null ? String(member.rawId) : String(nm);
          if (!baseMap.has(rosterKey)) {
            baseMap.set(rosterKey, { nama: nm, total: 0, selesai: 0 });
          } else {
            const existing = baseMap.get(rosterKey);
            if (existing && !existing.nama) existing.nama = nm;
          }
          const normalized = member.normNama;
          if (normalized && !baseByName.has(normalized)) {
            baseByName.set(normalized, rosterKey);
          }
        });
        penAll.forEach((u) => {
          const nm = u?.nama || u?.user?.nama || u?.pegawai?.nama || u?.fullName || u?.name;
          if (!nm) return;
          const normalized = norm(nm);
          const idKey = keyOf(u);
          const nameKey = normalized ? baseByName.get(normalized) : undefined;
          let targetKey = undefined;
          if (idKey && baseMap.has(idKey)) {
            targetKey = idKey;
          } else if (nameKey) {
            targetKey = nameKey;
          } else if (idKey) {
            targetKey = idKey;
          } else if (normalized) {
            targetKey = normalized;
          }
          if (!targetKey) return;
          const cur = baseMap.get(targetKey) || { nama: nm, total: 0, selesai: 0, laporan: 0 };
          const tugas = Array.isArray(u?.tugas) ? u.tugas : [];
          const addTotal = tugas.length;
          const addSelesai = tugas.filter((t) => t?.status === STATUS.SELESAI_DIKERJAKAN).length;
          cur.total = (cur.total || 0) + addTotal;
          cur.selesai = (cur.selesai || 0) + addSelesai;
          if (normalized && targetKey && !baseByName.has(normalized)) {
            baseByName.set(normalized, targetKey);
          }
          baseMap.set(targetKey, cur);
        });

        const tambahanMap = new Map();
        tambahanThisWeek.forEach((t) => {
          const rawKey = keyOf(t);
          const nm = nameOf(t);
          const nameKey = nm ? baseByName.get(norm(nm)) : undefined;
          const existingKey = nameKey ?? (baseMap.has(rawKey) ? rawKey : undefined);
          if (!existingKey) return;
          const cur = tambahanMap.get(existingKey) || {
            nama: nm,
            total: 0,
            selesai: 0,
          };
          cur.total += 1;
          if (t.status === STATUS.SELESAI_DIKERJAKAN) cur.selesai += 1;
          tambahanMap.set(existingKey, cur);
        });

        const keys = new Set([...baseMap.keys(), ...tambahanMap.keys()]);
        const merged = [...keys]
          .map((k) => {
            const b = baseMap.get(k) || {
              nama: tambahanMap.get(k)?.nama || '-',
              total: 0,
              selesai: 0,
              laporan: 0,
            };
            const x = tambahanMap.get(k) || { total: 0, selesai: 0 };
            const total = (b.total || 0) + (x.total || 0);
            const selesai = (b.selesai || 0) + (x.selesai || 0);
            const persen = total ? Math.round((selesai / total) * 100) : 0;
            return { userId: k, nama: b.nama, total, selesai, laporan: b.laporan || 0, persen };
          })

          .filter((u) => !EXCLUDED_MONITORING_NAMES.includes(u.nama));

        setWeeklyData(merged);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        handleAxiosError(err, 'Gagal mengambil monitoring mingguan');
      } finally {
        if (!signal.aborted) setLoadingWeekly(false);
      }
    };
    fetchWeekly();
    return () => controller.abort();
  }, [
    activeTab,
    weekIndex,
    weekStarts,
    teamId,
    year,
    monthIndex,
    tambahanItems,
    excludeUsers,
    rosterMembers,
    normalizeName,
    lastReportUpdate,
  ]);

  useEffect(() => {
    if (!Array.isArray(weeklyMonthData) || weeklyMonthData.length === 0) {
      setWeeklyMonthView(weeklyMonthData);
      return;
    }
    const view = weeklyMonthData.map((row) => ({
      ...row,
      weeks: Array.isArray(row?.weeks) ? row.weeks.map((week) => ({ ...week })) : [],
    }));
    // Keep weekly summary static per month regardless of active week filter
    setWeeklyMonthView(view);
  }, [weeklyMonthData]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fetchWeeklyMonth = async () => {
      if (activeTab !== 'mingguan' && activeTab !== 'bulanan') return;
      try {
        const refreshToken = lastReportUpdate || undefined;
        setLoadingWeeklyMonth(true);
        const mm = String(monthIndex + 1).padStart(2, '0');
        const first = `${year}-${mm}-01`;
        const res = await apiClient.get('/monitoring/mingguan/bulan', {
          params: {
            tanggal: first,
            teamId: teamId || undefined,
            __refresh: refreshToken,
          },
          signal,
        });
        if (!signal.aborted) setWeeklyMonthData(excludeUsers(res.data));
      } catch (err) {
        if (isRequestCanceled(err)) return;
        handleAxiosError(err, 'Gagal mengambil monitoring mingguan per bulan');
      } finally {
        if (!signal.aborted) setLoadingWeeklyMonth(false);
      }
    };
    fetchWeeklyMonth();
    return () => controller.abort();
  }, [activeTab, monthIndex, teamId, year, excludeUsers, lastReportUpdate]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fetchMonthly = async () => {
      if (activeTab !== 'bulanan') return;
      try {
        const refreshToken = lastReportUpdate || undefined;
        setLoadingMonthly(true);
        const [res, teamsRes] = await Promise.all([
          apiClient.get('/monitoring/bulanan/matrix', {
            params: {
              year,
              teamId: teamId || undefined,
              __refresh: refreshToken,
            },
            signal,
          }),

          apiClient.get('/teams/all', { signal }).catch((error) => {
            if (isRequestCanceled(error)) throw error;
            return { data: [] };
          }),
        ]);
        if (signal.aborted) return;

        const matrixRaw = Array.isArray(res.data) ? res.data : [];
        const matrix = matrixRaw.filter((u) => !EXCLUDED_MONITORING_NAMES.includes(u?.nama));

        let teams = Array.isArray(teamsRes.data) ? teamsRes.data : [];

        if (!Array.isArray(teams) || teams.length === 0) {
          try {
            const t1 = await apiClient.get('/teams', { signal });
            teams = Array.isArray(t1.data) ? t1.data : [];
            if (teams.length === 0) {
              const t2 = await apiClient.get('/teams/member', { signal });
              teams = Array.isArray(t2.data) ? t2.data : [];
            }
          } catch (error) {
            if (isRequestCanceled(error)) throw error;
            teams = [];
          }
        }
        const targetTeams = teamId ? teams.filter((t) => String(t?.id) === String(teamId)) : teams;
        const userMap = new Map();
        targetTeams.forEach((t) => {
          const members = Array.isArray(t?.members) ? t.members : [];
          members.forEach((m) => {
            const uid = m?.userId ?? m?.id ?? m?.user?.id ?? m?.pegawaiId ?? m?.pegawai?.id;
            const nama = m?.nama ?? m?.user?.nama ?? m?.pegawai?.nama ?? m?.fullName ?? m?.name;
            if (!nama) return;
            if (EXCLUDED_MONITORING_NAMES.includes(nama)) return;
            const key = uid ? String(uid) : `nama:${nama}`;
            if (!userMap.has(key)) userMap.set(key, { id: uid ?? null, nama });
          });
        });
        const filteredUsers = Array.from(userMap.values()).map((u) => ({
          id: u.id ?? u.nama,
          nama: u.nama,
        }));

        const baseline = filteredUsers.map((u) => ({
          userId: u.id,
          nama: u.nama,
          months: Array.from({ length: 12 }, () => ({ persen: 0 })),
        }));

        const norm = (s) =>
          typeof s === 'string' ? s.toLowerCase().replace(/\s+/g, ' ').trim() : '';
        const merged = baseline.map((b) => {
          const kName = norm(b.nama);
          const fromBackend = matrix.find((d) => d.userId === b.userId || norm(d.nama) === kName);
          return fromBackend ? { ...b, months: fromBackend.months } : b;
        });

        let candidate = merged.length > 0 ? merged : matrix;

        try {
          const first = new Date(year, monthIndex, 1);
          const last = new Date(year, monthIndex + 1, 0);
          const weekStarts = (() => {
            const starts = [];
            const start = new Date(first);
            start.setDate(start.getDate() - start.getDay());
            for (let d = new Date(start); d <= last; d.setDate(d.getDate() + 7))
              starts.push(new Date(d));
            return starts;
          })();
          const iso = (d) =>
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
              2,
              '0'
            )}-${String(d.getDate()).padStart(2, '0')}`;
          const penWeeks = await Promise.all(
            weekStarts.map((d) =>
              apiClient
                .get('/penugasan/minggu/all', {
                  params: { minggu: iso(d), __refresh: refreshToken },
                  signal,
                })
                .then((r) => (Array.isArray(r.data) ? r.data : []))
                .catch((error) => {
                  if (isRequestCanceled(error)) throw error;
                  return [];
                })
            )
          );

          const normName = (s) =>
            typeof s === 'string' ? s.toLowerCase().replace(/\s+/g, ' ').trim() : '';
          const keyFrom = (nama, id) => (id != null ? String(id) : `nama:${normName(nama)}`);
          const keyFromCandidate = (row) => {
            const nama = row?.nama;
            const id = row?.userId;
            if (id == null) return `nama:${normName(nama)}`;
            const idStr = String(id);

            if (typeof nama === 'string' && idStr === nama) return `nama:${normName(nama)}`;
            if (idStr.startsWith('nama:')) return idStr;
            return idStr;
          };
          const targetKeys = new Set(
            (Array.isArray(candidate) ? candidate : [])
              .map((row) => keyFromCandidate(row))
              .filter(Boolean)
          );

          const nameDisplay = new Map();
          const weeklyPercents = weekStarts.map((start, wi) => {
            const end = new Date(start);
            end.setDate(start.getDate() + 6);
            const penAll = Array.isArray(penWeeks[wi]) ? penWeeks[wi] : [];
            const perUser = new Map();
            penAll.forEach((u) => {
              const nm = u?.nama || u?.user?.nama || u?.pegawai?.nama;
              const uid = u?.userId || u?.id || u?.user?.id || u?.pegawai?.id;
              if (!nm || EXCLUDED_MONITORING_NAMES.includes(nm)) return;
              const key = keyFrom(nm, uid);
              nameDisplay.set(key, nm);
              const tugas = Array.isArray(u.tugas) ? u.tugas : [];
              const tot = tugas.length;
              const done = tugas.filter((t) => t.status === STATUS.SELESAI_DIKERJAKAN).length;
              perUser.set(key, { total: tot, selesai: done });
            });
            const tambahanInWeek = (Array.isArray(tambahanItems) ? tambahanItems : []).filter(
              (t) => {
                if (t?.tanggal) {
                  const dt = new Date(t.tanggal);
                  return dt >= start && dt <= end;
                }
                const hasPeriod =
                  (t?.minggu ?? null) !== null &&
                  (t?.bulan ?? null) !== null &&
                  (t?.tahun ?? null) !== null;
                if (hasPeriod) {
                  const tm = parseInt(t.minggu, 10);
                  const tb = parseInt(t.bulan, 10);
                  const ty = parseInt(t.tahun, 10);
                  const selWeek = getWeekOfMonth(start);
                  return (
                    tm === selWeek && tb === start.getMonth() + 1 && ty === start.getFullYear()
                  );
                }
                return false;
              }
            );
            const addMap = new Map();
            tambahanInWeek.forEach((t) => {
              const nm = t?.user?.nama || t?.pegawai?.nama || t?.nama;
              const uid = t?.userId ?? t?.pegawaiId ?? t?.user?.id ?? t?.pegawai?.id;
              if (!nm || EXCLUDED_MONITORING_NAMES.includes(nm)) return;
              const key = keyFrom(nm, uid);
              nameDisplay.set(key, nm);
              const cur = addMap.get(key) || { total: 0, selesai: 0 };
              cur.total += 1;
              if (t.status === STATUS.SELESAI_DIKERJAKAN) cur.selesai += 1;
              addMap.set(key, cur);
            });
            const perWeekPercent = new Map();
            const keys = new Set([...targetKeys, ...perUser.keys(), ...addMap.keys()]);
            keys.forEach((k) => {
              if (!k) return;
              const b = perUser.get(k) || { total: 0, selesai: 0 };
              const x = addMap.get(k) || { total: 0, selesai: 0 };
              const total = (b.total || 0) + (x.total || 0);
              const selesai = (b.selesai || 0) + (x.selesai || 0);
              const persen = total ? Math.round((selesai / total) * 100) : 0;
              perWeekPercent.set(k, persen);
            });
            return perWeekPercent;
          });

          const weekCount = weekStarts.length || 1;
          const overrideAvg = new Map();
          const weeklyNameKeys = new Set();
          weeklyPercents.forEach((m) => m.forEach((_, key) => weeklyNameKeys.add(key)));
          const allKeys = new Set([
            ...Array.from(targetKeys.values()),
            ...Array.from(weeklyNameKeys.values()),
          ]);
          allKeys.forEach((nameKey) => {
            let sum = 0;
            let counted = 0;
            for (let wi = 0; wi < weeklyPercents.length; wi++) {
              const map = weeklyPercents[wi];
              if (map.has(nameKey)) {
                sum += map.get(nameKey) || 0;
                counted += 1;
              }
            }
            const divisor = counted || weekCount || 1;
            overrideAvg.set(nameKey, Math.round(sum / divisor));
          });

          if (overrideAvg.size > 0 && Array.isArray(candidate)) {
            const byKey = new Map(candidate.map((row) => [keyFromCandidate(row), row]));

            const extras = [];
            allKeys.forEach((nameKey) => {
              if (!byKey.has(nameKey)) {
                const display =
                  nameDisplay.get(nameKey) ||
                  (String(nameKey).startsWith('nama:')
                    ? String(nameKey).slice(5)
                    : String(nameKey));
                const months = Array.from({ length: 12 }, () => ({
                  persen: 0,
                }));
                months[monthIndex] = { persen: overrideAvg.get(nameKey) || 0 };
                const uid =
                  typeof nameKey === 'string' && nameKey.startsWith('nama:')
                    ? null
                    : String(nameKey);
                extras.push({ userId: uid, nama: display, months });
              }
            });

            const avgByName = new Map();
            overrideAvg.forEach((val, k) => {
              const disp = nameDisplay.get(k);
              const nm =
                typeof disp === 'string'
                  ? disp
                  : String(k).startsWith('nama:')
                    ? String(k).slice(5)
                    : undefined;
              if (nm) avgByName.set(nm.toLowerCase().replace(/\s+/g, ' ').trim(), val);
            });

            candidate = candidate.map((row) => {
              const rKey = keyFromCandidate(row);
              let avg = overrideAvg.get(rKey);
              if (typeof avg !== 'number') {
                const nm = (row?.nama || '').toLowerCase().replace(/\s+/g, ' ').trim();
                avg = avgByName.get(nm);
              }
              if (typeof avg === 'number' && Array.isArray(row.months)) {
                const months = row.months.slice();
                months[monthIndex] = { persen: avg };
                return { ...row, months };
              }
              return row;
            });
            if (!teamId && extras.length) candidate = [...candidate, ...extras];
          }

          let needFallback =
            overrideAvg.size === 0 || Array.from(overrideAvg.values()).every((v) => !v || v === 0);
          if (needFallback && Array.isArray(candidate)) {
            try {
              const weeklyAll = await Promise.all(
                weekStarts.map((d) =>
                  apiClient
                    .get('/monitoring/mingguan/all', {
                      params: {
                        minggu: iso(d),
                        teamId: teamId || undefined,
                        __refresh: refreshToken,
                      },
                      signal,
                    })
                    .then((r) => (Array.isArray(r.data) ? r.data : []))
                    .catch((error) => {
                      if (isRequestCanceled(error)) throw error;
                      return [];
                    })
                )
              );
              const altAvg = new Map();
              const count = weekStarts.length || 1;

              const normNm = (s) =>
                typeof s === 'string' ? s.toLowerCase().replace(/\s+/g, ' ').trim() : '';
              for (let wi = 0; wi < weeklyAll.length; wi++) {
                const arr = weeklyAll[wi];
                arr.forEach((u) => {
                  const key = keyFrom(u?.nama, u?.userId ?? u?.id);
                  const p = Number(u?.persen) || 0;
                  const cur = altAvg.get(key) || 0;
                  altAvg.set(key, cur + p);
                });
              }

              if (altAvg.size > 0) {
                candidate = candidate.map((row) => {
                  const rKey = keyFromCandidate(row);
                  let avg = altAvg.get(rKey);
                  if (typeof avg !== 'number') {
                    const nm = normNm(row?.nama);

                    const match = Array.from(altAvg.entries()).find(
                      ([k]) =>
                        (
                          nameDisplay.get(k) ||
                          (String(k).startsWith('nama:') ? String(k).slice(5) : '')
                        )
                          ?.toLowerCase()
                          .replace(/\s+/g, ' ')
                          .trim() === nm
                    );
                    if (match) avg = match[1];
                  }
                  if (typeof avg === 'number' && Array.isArray(row.months)) {
                    const months = row.months.slice();
                    months[monthIndex] = { persen: Math.round(avg / count) };
                    return { ...row, months };
                  }
                  return row;
                });

                needFallback = false;
              }
            } catch (avgErr) {
              console.error('Failed to calculate monthly fallback average', avgErr);
            }
          }

          if (needFallback && Array.isArray(candidate)) {
            const weeklySource =
              Array.isArray(weeklyMonthView) && weeklyMonthView.length
                ? weeklyMonthView
                : Array.isArray(weeklyMonthData) && weeklyMonthData.length
                  ? weeklyMonthData
                  : [];
            if (weeklySource.length) {
              const byNameWeek = new Map();

              const wCount = Array.isArray(weeklySource[0]?.weeks)
                ? weeklySource[0].weeks.length || 5
                : 5;
              weeklySource.forEach((row) => {
                const nm = (row?.nama || '').toLowerCase().replace(/\s+/g, ' ').trim();
                const weeks = Array.isArray(row?.weeks) ? row.weeks : [];
                const sum = weeks.reduce((s, w) => s + (Number(w?.persen) || 0), 0);
                const avg = Math.round(sum / Math.max(wCount, 1));
                byNameWeek.set(nm, avg);
              });
              candidate = candidate.map((row) => {
                const nm = (row?.nama || '').toLowerCase().replace(/\s+/g, ' ').trim();
                const avg = byNameWeek.get(nm);
                if (typeof avg === 'number' && Array.isArray(row.months)) {
                  const months = row.months.slice();
                  months[monthIndex] = { persen: avg };
                  return { ...row, months };
                }
                return row;
              });
            }
          }
        } catch (fallbackErr) {
          if (isRequestCanceled(fallbackErr)) throw fallbackErr;
          console.error('Failed to build monthly fallback view', fallbackErr);
        }

        const sorted = [...candidate].sort((a, b) =>
          (a?.nama || '').localeCompare(b?.nama || '', 'id', {
            sensitivity: 'base',
          })
        );
        if (!signal.aborted) setMonthlyViewData(sorted);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        handleAxiosError(err, 'Gagal mengambil monitoring bulanan');
      } finally {
        if (!signal.aborted) setLoadingMonthly(false);
      }
    };
    fetchMonthly();
    return () => controller.abort();
  }, [
    activeTab,
    year,
    teamId,
    monthIndex,
    weekIndex,
    weeklyData,
    tambahanItems,
    weeklyMonthData,
    weeklyMonthView,
    lastReportUpdate,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fetchMonthlyCurrent = async () => {
      if (activeTab !== 'bulanan') return;
      const bulanNum = Number(monthIndex + 1);
      if (!bulanNum || bulanNum < 1 || bulanNum > 12) return;
      try {
        const refreshToken = lastReportUpdate || undefined;
        setLoadingMonthlyCurrent(true);
        const bulan = String(bulanNum);
        const [res, teamsRes] = await Promise.all([
          apiClient.get('/monitoring/bulanan/all', {
            params: {
              year,
              bulan,
              teamId: teamId || undefined,
              __refresh: refreshToken,
            },
            signal,
          }),
          apiClient.get('/teams/all', { signal }).catch((error) => {
            if (isRequestCanceled(error)) throw error;
            return { data: [] };
          }),
        ]);
        if (signal.aborted) return;
        const taskArr = Array.isArray(res.data) ? res.data : [];
        const teams = Array.isArray(teamsRes.data) ? teamsRes.data : [];

        const memberUsers = [];
        teams.forEach((t) => {
          if (teamId && t.id !== teamId) return;
          const members = Array.isArray(t.members) ? t.members : [];
          members.forEach((m) => {
            if (m?.user) memberUsers.push(m.user);
          });
        });

        const seen = new Set();
        const baseline = memberUsers
          .filter((u) => {
            if (!u || !u.id || seen.has(u.id)) return false;
            seen.add(u.id);
            const memberRoles = getUserRoles(u);
            if (memberRoles.some((role) => role === ROLES.ADMIN || role === ROLES.PIMPINAN))
              return false;
            if (EXCLUDED_MONITORING_NAMES.includes(u.nama)) return false;
            return true;
          })
          .map((u) => ({ userId: String(u.id), nama: u.nama }));

        const norm = (s) =>
          typeof s === 'string' ? s.toLowerCase().replace(/\s+/g, ' ').trim() : '';
        const byId = new Map(taskArr.map((x) => [String(x.userId), x]));
        const byName = new Map(taskArr.map((x) => [norm(x.nama), x]));

        const merged = baseline.map((u) => {
          const t = byId.get(String(u.userId)) || byName.get(norm(u.nama));
          const selesai = Number(t?.selesai) || 0;
          const total = Number(t?.total) || 0;
          const persen = total ? Math.round((selesai / total) * 100) : 0;
          return { userId: u.userId, nama: u.nama, selesai, total, persen };
        });

        if (!teamId && taskArr.length) {
          const known = new Set(merged.map((m) => String(m.userId)));
          taskArr.forEach((x) => {
            const id = String(x.userId);
            if (!known.has(id) && !EXCLUDED_MONITORING_NAMES.includes(x.nama)) {
              known.add(id);
              merged.push({
                userId: id,
                nama: x.nama,
                selesai: Number(x.selesai) || 0,
                total: Number(x.total) || 0,
                persen: Number.isFinite(x.persen)
                  ? x.persen
                  : Number(x.total)
                    ? Math.round(((Number(x.selesai) || 0) / Number(x.total)) * 100)
                    : 0,
              });
            }
          });
        }

        merged.sort((a, b) =>
          (a?.nama || '').localeCompare(b?.nama || '', 'id', {
            sensitivity: 'base',
          })
        );
        // Save monthly task summary list for current month
        if (!signal.aborted) setMonthlyTasks(merged);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        handleAxiosError(err, 'Gagal mengambil capaian bulan ini');
        setMonthlyTasks([]);
      } finally {
        if (!signal.aborted) setLoadingMonthlyCurrent(false);
      }
    };
    fetchMonthlyCurrent();
    return () => controller.abort();
  }, [activeTab, year, monthIndex, teamId, lastReportUpdate]);

  // Build monthly summary (current month): merge monthlyTasks (tugas) with weeklyMonthData (laporan per minggu)
  useEffect(() => {
    if (activeTab !== 'bulanan') return;
    try {
      const byId = new Map();
      const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
      (Array.isArray(monthlyTasks) ? monthlyTasks : []).forEach((u) => {
        const id = u?.userId != null ? String(u.userId) : undefined;
        const key = id || norm(u?.nama);
        if (!key) return;
        byId.set(key, {
          userId: u.userId,
          nama: u.nama,
          selesai: Number(u.selesai) || 0,
          total: Number(u.total) || 0,
          persen: Number(u.persen) || 0,
          laporan: 0,
        });
      });
      (Array.isArray(weeklyMonthData) ? weeklyMonthData : []).forEach((row) => {
        const id = row?.userId != null ? String(row.userId) : undefined;
        const key = id || norm(row?.nama);
        if (!key) return;
        const sumReports = (Array.isArray(row.weeks) ? row.weeks : [])
          .map((w) => Number(w?.laporanTotal ?? w?.total) || 0)
          .reduce((s, v) => s + v, 0);
        const cur = byId.get(key) || {
          userId: row.userId,
          nama: row.nama,
          selesai: 0,
          total: 0,
          persen: 0,
          laporan: 0,
        };
        cur.laporan = sumReports;
        byId.set(key, cur);
      });
      const list = Array.from(byId.values()).sort((a, b) =>
        (a?.nama || '').localeCompare(b?.nama || '', 'id', { sensitivity: 'base' })
      );
      setMonthlySummary(list);
    } catch {
      setMonthlySummary([]);
    }
  }, [activeTab, monthlyTasks, weeklyMonthData]);

  const monthCompletionOverrides = useMemo(() => {
    const overrides = new Map();
    (Array.isArray(monthlySummary) ? monthlySummary : []).forEach((item) => {
      const total = Number(item?.total) || 0;
      const selesai = Number(item?.selesai) || 0;
      const basePercent = Number.isFinite(item?.persen) ? Number(item.persen) : 0;
      const percent = total > 0 ? Math.round((selesai / total) * 100) : basePercent;
      const key = item?.userId != null ? String(item.userId) : normalizeName(item?.nama);
      if (!key) return;
      overrides.set(key, { persen: percent });
    });
    return overrides;
  }, [monthlySummary, normalizeName]);

  const monthlyMatrixData = useMemo(() => {
    if (!Array.isArray(monthlyViewData)) return [];
    if (monthlyMode !== 'year' || monthCompletionOverrides.size === 0) {
      return monthlyViewData;
    }
    return monthlyViewData.map((row) => {
      const key = row?.userId != null ? String(row.userId) : normalizeName(row?.nama);
      if (!key || !monthCompletionOverrides.has(key)) return row;
      const override = monthCompletionOverrides.get(key);
      if (!override) return row;
      const months = Array.isArray(row.months)
        ? row.months.map((m) => ({ ...m }))
        : Array.from({ length: 12 }, () => ({ persen: 0 }));
      months[monthIndex] = {
        ...(months[monthIndex] || {}),
        persen: override.persen,
      };
      return { ...row, months };
    });
  }, [monthlyViewData, monthCompletionOverrides, monthlyMode, monthIndex, normalizeName]);

  if (activeTab === 'harian' && loadingDaily) {
    const dayCount = new Date(year, monthIndex + 1, 0).getDate();
    return <DailyMatrixSkeleton dayCount={dayCount} rows={8} />;
  }
  if (activeTab === 'mingguan' && (loadingWeekly || loadingWeeklyMonth)) {
    const cols =
      weeklyMode === 'matrix' ? (Array.isArray(weekStarts) ? weekStarts.length + 1 : 5) : 5;
    return <TableSkeleton cols={cols} />;
  }

  return (
    <div ref={contentRef}>
      {activeTab === 'harian' && (
        <>
          <DailyMatrix data={dailyData} monthIndex={monthIndex} year={year} />
        </>
      )}

      {activeTab === 'mingguan' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex flex-wrap gap-2" role="tablist">
              {['summary', 'matrix'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setWeeklyMode(mode)}
                  role="tab"
                  aria-selected={weeklyMode === mode}
                  className={`px-4 py-1.5 rounded-lg font-semibold text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-150 ease-in-out ${
                    weeklyMode === mode
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-100 hover:bg-gray-300 dark:hover:bg-gray-600'
                  }`}
                >
                  {mode === 'summary' ? 'Ringkasan Minggu' : 'Ringkasan Bulan'}
                </button>
              ))}
            </div>
            {(lastUpdateIso || lastUpdateText) && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {lastUpdateIso ? (
                  <>
                    Data diambil pada <strong>{formatWita(lastUpdateIso)}</strong>
                  </>
                ) : (
                  lastUpdateText
                )}
              </p>
            )}
          </div>

          {weeklyMode === 'matrix' ? (
            <WeeklyMatrix
              data={weeklyMonthView.length ? weeklyMonthView : weeklyMonthData}
              weeks={weekStarts}
              selectedWeek={weekIndex}
              onSelectWeek={() => {}}
            />
          ) : (
            <div>
              <WeeklyProgressTable data={weeklyData} />
            </div>
          )}
        </>
      )}

      {activeTab === 'bulanan' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex flex-wrap gap-2" role="tablist">
              {[
                { key: 'current', label: 'Ringkasan Bulan' },
                { key: 'year', label: 'Ringkasan Tahun' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setMonthlyMode(t.key)}
                  role="tab"
                  aria-selected={monthlyMode === t.key}
                  className={`px-4 py-1.5 rounded-lg font-semibold text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-150 ease-in-out ${
                    monthlyMode === t.key
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-100 hover:bg-gray-300 dark:hover:bg-gray-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {(lastUpdateIso || lastUpdateText) && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {lastUpdateIso ? (
                  <>
                    Data diambil pada <strong>{formatWita(lastUpdateIso)}</strong>
                  </>
                ) : (
                  lastUpdateText
                )}
              </p>
            )}
          </div>

          {monthlyMode === 'current' ? (
            loadingMonthlyCurrent || loadingWeeklyMonth ? (
              <TableSkeleton cols={5} />
            ) : (
              <WeeklyProgressTable data={monthlySummary} />
            )
          ) : loadingMonthly ? (
            <TableSkeleton cols={12 + 1} />
          ) : monthlyMatrixData.length > 0 ? (
            <MonthlyMatrix data={monthlyMatrixData} />
          ) : (
            <div className="text-center py-6 text-sm text-gray-500 dark:text-gray-400">
              Tidak ada data untuk tahun ini.
            </div>
          )}
        </>
      )}
    </div>
  );
}
