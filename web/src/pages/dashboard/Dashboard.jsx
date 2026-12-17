import { lazy, Suspense, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';

import { getWeekStarts, getCurrentWeekIndex } from '@/modules/monitoring/utils/date';

import MonitoringTabs from './components/MonitoringTabs';
import StatsSummary from './components/StatsSummary';
import Loading from '../../components/Loading';
import Button from '../../components/ui/Button';
import apiClient, { isRequestCanceled } from '../../lib/apiClient';
import { handleAxiosError } from '../../utils/alerts';
import { clampMonthForYear, clampYearToRange } from '../../utils/filterOptions';
import { getHolidays } from '../../utils/holidays';
import { ROLES, getUserRoles } from '../../utils/roles';
import { STATUS } from '../../utils/status';
import { useAuth } from '../auth/useAuth';

const ManagementDashboard = lazy(() => import('./ManagementDashboard'));

const formatISO = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getWeekAnchorDate = (weekStart, month, year) => {
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 0);

  if (!weekStart) return monthStart;

  const anchor = new Date(weekStart);
  if (anchor < monthStart) return monthStart;
  if (anchor > monthEnd) return monthEnd;
  return anchor;
};

const normalizePenugasanCounts = (penData = {}, tambahanStats = {}) => {
  const tambahanTotal = Number(tambahanStats.total ?? 0) || 0;
  const tambahanSelesai = Number(tambahanStats.selesai ?? 0) || 0;
  const tambahanBelumProvided = tambahanStats.belum;
  const tambahanBelum =
    tambahanBelumProvided != null
      ? Number(tambahanBelumProvided) || 0
      : Math.max(tambahanTotal - tambahanSelesai, 0);

  const rawTotal = Number(penData.total ?? penData.totalTugas ?? 0) || 0;
  const rawSelesai = Number(penData.selesai ?? penData.done ?? 0) || 0;
  const rawBelum = penData.belum != null ? Number(penData.belum) || 0 : null;

  const adjustedTotal = Math.max(rawTotal - tambahanTotal, 0);
  const adjustedSelesai = Math.max(rawSelesai - tambahanSelesai, 0);
  const adjustedBelum = rawBelum != null ? Math.max(rawBelum - tambahanBelum, 0) : null;

  const hadTotalTugas = Object.prototype.hasOwnProperty.call(penData, 'totalTugas');
  const hadDone = Object.prototype.hasOwnProperty.call(penData, 'done');

  const result = {
    ...penData,
    total: adjustedTotal,
    selesai: adjustedSelesai,
  };

  if (adjustedBelum != null) result.belum = adjustedBelum;
  if (hadTotalTugas) result.totalTugas = adjustedTotal;
  if (hadDone) result.done = adjustedSelesai;

  return result;
};

const MemberDashboard = () => {
  const { user } = useAuth();
  const roles = getUserRoles(user);
  const isAdmin = roles.includes(ROLES.ADMIN);
  const isPimpinan = roles.includes(ROLES.PIMPINAN);
  const isKetua = roles.includes(ROLES.KETUA);
  const isAnggota = roles.includes(ROLES.ANGGOTA);
  const rolesKey = roles.join('|');
  const today = useMemo(() => new Date(), []);
  const teamIds = useMemo(
    () => (Array.isArray(user?.teamIds) ? user.teamIds.map(String) : []),
    [user?.teamIds]
  );
  const leaderTeamIds = useMemo(
    () => (Array.isArray(user?.teamsLed) ? user.teamsLed.map(String) : []),
    [user?.teamsLed]
  );
  const activeTeamId = useMemo(() => {
    if (user?.activeTeamId) return String(user.activeTeamId);
    if (user?.primaryTeamId) return String(user.primaryTeamId);
    if (teamIds.length) return teamIds[0];
    return '';
  }, [teamIds, user?.activeTeamId, user?.primaryTeamId]);
  const selectedLeaderTeamId = useMemo(() => {
    if (!leaderTeamIds.length) return '';
    if (leaderTeamIds.includes(activeTeamId)) return activeTeamId;
    return leaderTeamIds[0];
  }, [activeTeamId, leaderTeamIds]);
  const leaderTeamSignature = leaderTeamIds.join('|');
  const [dailyData, setDailyData] = useState([]);
  const [weeklyList, setWeeklyList] = useState([]);
  const [weeklySelfList, setWeeklySelfList] = useState([]);
  const [weekIndex, setWeekIndex] = useState(0);
  const [monthIndex, setMonthIndex] = useState(today.getMonth());
  const [year, setYear] = useState(today.getFullYear());
  const [monthlyData, setMonthlyData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [hasReportedToday, setHasReportedToday] = useState(false);
  const [partialError, setPartialError] = useState(false);
  const [laporanCountToday, setLaporanCountToday] = useState(null);
  const [isCurrentView, setIsCurrentView] = useState(true);
  const lastPeriodRef = useRef({ monthIndex: -1, year: -1 });

  const handleMonthChange = useCallback((value) => {
    setWeekIndex(0);
    setMonthIndex((prev) => (prev !== value ? value : prev));
  }, []);

  const handleWeekChange = useCallback((value) => {
    setWeekIndex((prev) => (prev !== value ? value : prev));
  }, []);

  const handleYearChange = useCallback(
    (value) => {
      const safeYear = clampYearToRange(value, today);
      setWeekIndex(0);
      setYear((prev) => (prev !== safeYear ? safeYear : prev));
      setMonthIndex((prev) => {
        const safeMonth = clampMonthForYear(safeYear, prev + 1, today);
        if (!safeMonth && safeMonth !== 0) return prev;
        const idx = safeMonth - 1;
        return prev !== idx ? idx : prev;
      });
    },
    [today]
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setWeeklyList([]);
    const fetchAllData = async () => {
      const today = new Date();
      const tanggal = formatISO(today);
      const month = monthIndex;
      const monthStart = new Date(year, month, 1);
      const monthEnd = new Date(year, month + 1, 0);

      const weekStarts = getWeekStarts(month, year);
      const mingguAnchors = weekStarts.map((ws) => formatISO(getWeekAnchorDate(ws, month, year)));

      let currentIndex = getCurrentWeekIndex(weekStarts);
      if (currentIndex === -1) currentIndex = 0;
      const currentWeekStart = weekStarts[currentIndex] || monthStart;
      const mingguAnchorISO = formatISO(getWeekAnchorDate(currentWeekStart, month, year));
      const viewIsCurrent =
        month === today.getMonth() && year === today.getFullYear() && weekIndex === currentIndex;
      setIsCurrentView(viewIsCurrent);

      try {
        const filters = {};
        if (isAnggota) filters.userId = user?.id;
        if (isKetua && selectedLeaderTeamId) {
          filters.teamId = selectedLeaderTeamId;
        }

        const tugasPromises = mingguAnchors.map((anchor) =>
          apiClient
            .get('/monitoring/penugasan/minggu', {
              params: { minggu: anchor, ...filters },
              signal,
            })
            .then((res) => res.data)
        );

        const shouldFetchSelf =
          user?.id != null && String(filters.userId ?? '') !== String(user?.id ?? '');
        const tugasSelfPromises = shouldFetchSelf
          ? mingguAnchors.map((anchor) =>
              apiClient
                .get('/monitoring/penugasan/minggu', {
                  params: { minggu: anchor, userId: user?.id },
                  signal,
                })
                .then((res) => res.data)
            )
          : [];

        const tambahanReq =
          isAdmin || isPimpinan
            ? apiClient.get('/tugas-tambahan/all', {
                params: { teamId: filters.teamId || undefined },
                signal,
              })
            : apiClient.get('/tugas-tambahan', {
                params: { teamId: filters.teamId || undefined },
                signal,
              });

        const [
          dailyRes,
          monthlyRes,
          tugasArrayRes,
          tambahanRes,
          tugasSelfArrayRes,
          dailySelfRes,
          monthlySelfRes,
        ] = await Promise.allSettled([
          apiClient.get('/monitoring/harian', {
            params: { tanggal: formatISO(monthStart), ...filters },
            signal,
          }),

          apiClient.get('/monitoring/bulanan', {
            params: { year: String(year), ...filters },
            signal,
          }),
          Promise.allSettled(tugasPromises),
          tambahanReq,
          Promise.allSettled(tugasSelfPromises),
          apiClient.get('/monitoring/harian', {
            params: { tanggal: formatISO(monthStart), userId: user?.id },
            signal,
          }),
          apiClient.get('/monitoring/bulanan', {
            params: { year: String(year), userId: user?.id },
            signal,
          }),
        ]);

        if (signal.aborted) return;

        let partial = false;

        const dailySource = dailySelfRes.status === 'fulfilled' ? dailySelfRes : dailyRes;
        let dailyForWeekLocal = [];
        if (dailySource.status === 'fulfilled') {
          const apiDaily = Array.isArray(dailySource.value.data)
            ? dailySource.value.data.filter((d) => d.tanggal && !isNaN(new Date(d.tanggal)))
            : [];

          const apiMap = apiDaily.reduce((acc, cur) => {
            const key = formatISO(new Date(cur.tanggal));
            acc[key] = { ...cur, tanggal: key };
            return acc;
          }, {});

          const normalized = [];
          for (let d = new Date(monthStart); d <= monthEnd; d.setDate(d.getDate() + 1)) {
            const tgl = formatISO(new Date(d));
            normalized.push(apiMap[tgl] || { adaKegiatan: false, tanggal: tgl });
          }

          setDailyData(normalized);
          dailyForWeekLocal = normalized;
          setHasReportedToday(!!normalized.find((d) => d.tanggal === tanggal)?.adaKegiatan);
        } else {
          partial = true;
        }

        const buildSettledArray = (settledRes) => {
          if (settledRes.status !== 'fulfilled' || !Array.isArray(settledRes.value)) {
            partial = true;
            return weekStarts.map(() => ({ status: 'fulfilled', value: {} }));
          }
          return settledRes.value.map((entry) => {
            if (!entry || entry.status !== 'fulfilled') {
              partial = true;
              return { status: 'fulfilled', value: {} };
            }
            return entry;
          });
        };

        const tugasValues = buildSettledArray(tugasArrayRes);
        const tugasSelfValues = shouldFetchSelf
          ? buildSettledArray(tugasSelfArrayRes)
          : tugasValues.map((entry) => ({ ...entry }));

        const tambahanItems =
          tambahanRes.status === 'fulfilled' && Array.isArray(tambahanRes.value.data)
            ? tambahanRes.value.data
            : [];

        const normalizedWeeks = weekStarts.map((ws, i) => {
          const t =
            tugasValues[i] && tugasValues[i].status === 'fulfilled' ? tugasValues[i].value : {};

          const weekStart = new Date(weekStarts[i]);
          const weekEnd = new Date(weekStarts[i]);
          weekEnd.setDate(weekStart.getDate() + 6);
          const tambahanInWeek = tambahanItems.filter((it) => {
            if (!it?.tanggal) return false;
            const d = new Date(it.tanggal);
            return d >= monthStart && d <= monthEnd && d >= weekStart && d <= weekEnd;
          });
          const tambahanTotal = tambahanInWeek.length;
          const tambahanSelesai = tambahanInWeek.filter(
            (it) => it.status === STATUS.SELESAI_DIKERJAKAN
          ).length;
          const tambahanBelum = Math.max(tambahanTotal - tambahanSelesai, 0);

          const displayStart = new Date(weekStart < monthStart ? monthStart : weekStart);
          const displayEnd = new Date(weekEnd > monthEnd ? monthEnd : weekEnd);
          const tanggal = `${formatISO(displayStart)} - ${formatISO(displayEnd)}`;
          const detail = [];
          for (let d = new Date(displayStart); d <= displayEnd; d.setDate(d.getDate() + 1)) {
            const tgl = formatISO(new Date(d));
            const daily = (dailyForWeekLocal || []).find((x) => x.tanggal === tgl);
            const hari = d.toLocaleDateString('id-ID', { weekday: 'long' });
            const adaKegiatan = !!daily?.adaKegiatan;
            detail.push({
              tanggal: tgl,
              hari,
              total: adaKegiatan ? 1 : 0,
              selesai: 0,
              persen: adaKegiatan ? 100 : 0,
              adaKegiatan,
            });
          }

          const penugasanNormalized = normalizePenugasanCounts(t, {
            total: tambahanTotal,
            selesai: tambahanSelesai,
            belum: tambahanBelum,
          });

          const penTotal =
            Number(penugasanNormalized?.total ?? penugasanNormalized?.totalTugas ?? 0) || 0;
          const penSelesai =
            Number(penugasanNormalized?.selesai ?? penugasanNormalized?.done ?? 0) || 0;
          const penBelumExplicit =
            penugasanNormalized?.belum != null ? Number(penugasanNormalized.belum) || 0 : null;

          const detailSelesai = detail.reduce((sum, d) => sum + (Number(d.selesai) || 0), 0);
          const detailTotal = detail.reduce((sum, d) => sum + (Number(d.total) || 0), 0);

          const baseTotal = penTotal || penSelesai ? penTotal : detailTotal;
          const baseSelesai = penTotal || penSelesai ? penSelesai : detailSelesai;
          const penBelum =
            penBelumExplicit != null ? penBelumExplicit : Math.max(baseTotal - baseSelesai, 0);
          const totalSelesai = baseSelesai + tambahanSelesai;
          const totalTugas = baseTotal + tambahanTotal;
          const totalProgress = totalTugas ? Math.round((totalSelesai / totalTugas) * 100) : 0;

          const penugasanSummary = {
            ...penugasanNormalized,
            total: baseTotal,
            selesai: baseSelesai,
            belum: penBelum,
          };
          if (Object.prototype.hasOwnProperty.call(penugasanSummary, 'totalTugas')) {
            penugasanSummary.totalTugas = baseTotal;
          }
          if (Object.prototype.hasOwnProperty.call(penugasanSummary, 'done')) {
            penugasanSummary.done = baseSelesai;
          }

          return {
            minggu: i + 1,
            tanggal,
            detail,
            totalSelesai,
            totalTugas,
            totalProgress,
            penugasan: penugasanSummary,
            tambahan: {
              total: tambahanTotal,
              selesai: tambahanSelesai,
              belum: tambahanBelum,
            },
          };
        });

        setWeeklyList(normalizedWeeks);
        const periodChanged =
          lastPeriodRef.current.monthIndex !== month || lastPeriodRef.current.year !== year;
        if (periodChanged) {
          const isCurrentMonth = month === today.getMonth() && year === today.getFullYear();
          const defaultIndex = isCurrentMonth ? currentIndex : 0;

          setWeekIndex(defaultIndex);
          lastPeriodRef.current = { monthIndex: month, year };
        }

        const getOwnerId = (it) =>
          it?.userId ?? it?.pegawaiId ?? it?.user?.id ?? it?.pegawai?.id ?? it?.id ?? null;
        const normalizedSelfWeeks = weekStarts.map((ws, i) => {
          const t =
            tugasSelfValues[i] && tugasSelfValues[i].status === 'fulfilled'
              ? tugasSelfValues[i].value
              : {};

          const weekStart = new Date(weekStarts[i]);
          const weekEnd = new Date(weekStarts[i]);
          weekEnd.setDate(weekStart.getDate() + 6);
          const tambahanInWeek = (Array.isArray(tambahanItems) ? tambahanItems : []).filter(
            (it) => {
              if (!it?.tanggal) return false;
              const d = new Date(it.tanggal);
              const inRange = d >= monthStart && d <= monthEnd && d >= weekStart && d <= weekEnd;
              const owner = getOwnerId(it);
              const isMine = owner != null && user?.id != null && String(owner) === String(user.id);
              return inRange && isMine;
            }
          );
          const tambahanTotal = tambahanInWeek.length;
          const tambahanSelesai = tambahanInWeek.filter(
            (it) => it.status === STATUS.SELESAI_DIKERJAKAN
          ).length;
          const tambahanBelum = Math.max(tambahanTotal - tambahanSelesai, 0);

          const displayStart = new Date(weekStart < monthStart ? monthStart : weekStart);
          const displayEnd = new Date(weekEnd > monthEnd ? monthEnd : weekEnd);
          const tanggal = `${formatISO(displayStart)} - ${formatISO(displayEnd)}`;
          const detail = [];
          for (let d = new Date(displayStart); d <= displayEnd; d.setDate(d.getDate() + 1)) {
            const tgl = formatISO(new Date(d));
            const daily = (dailyForWeekLocal || []).find((x) => x.tanggal === tgl);
            const hari = d.toLocaleDateString('id-ID', { weekday: 'long' });
            const adaKegiatan = !!daily?.adaKegiatan;
            detail.push({
              tanggal: tgl,
              hari,
              total: adaKegiatan ? 1 : 0,
              selesai: 0,
              persen: adaKegiatan ? 100 : 0,
              adaKegiatan,
            });
          }

          const penugasanNormalized = normalizePenugasanCounts(t, {
            total: tambahanTotal,
            selesai: tambahanSelesai,
            belum: tambahanBelum,
          });

          const penTotal =
            Number(penugasanNormalized?.total ?? penugasanNormalized?.totalTugas ?? 0) || 0;
          const penSelesai =
            Number(penugasanNormalized?.selesai ?? penugasanNormalized?.done ?? 0) || 0;
          const penBelumExplicit =
            penugasanNormalized?.belum != null ? Number(penugasanNormalized.belum) || 0 : null;

          const detailSelesai = detail.reduce((sum, d) => sum + (Number(d.selesai) || 0), 0);
          const detailTotal = detail.reduce((sum, d) => sum + (Number(d.total) || 0), 0);

          const baseTotal = penTotal || penSelesai ? penTotal : detailTotal;
          const baseSelesai = penTotal || penSelesai ? penSelesai : detailSelesai;
          const penBelum =
            penBelumExplicit != null ? penBelumExplicit : Math.max(baseTotal - baseSelesai, 0);
          const totalSelesai = baseSelesai + tambahanSelesai;
          const totalTugas = baseTotal + tambahanTotal;
          const totalProgress = totalTugas ? Math.round((totalSelesai / totalTugas) * 100) : 0;

          const penugasanSummary = {
            ...penugasanNormalized,
            total: baseTotal,
            selesai: baseSelesai,
            belum: penBelum,
          };
          if (Object.prototype.hasOwnProperty.call(penugasanSummary, 'totalTugas')) {
            penugasanSummary.totalTugas = baseTotal;
          }
          if (Object.prototype.hasOwnProperty.call(penugasanSummary, 'done')) {
            penugasanSummary.done = baseSelesai;
          }

          return {
            minggu: i + 1,
            tanggal,
            detail,
            totalSelesai,
            totalTugas,
            totalProgress,
            penugasan: penugasanSummary,
            tambahan: {
              total: tambahanTotal,
              selesai: tambahanSelesai,
              belum: tambahanBelum,
            },
          };
        });
        setWeeklySelfList(normalizedSelfWeeks);

        try {
          if (user?.id && viewIsCurrent) {
            let todayCount = 0;
            try {
              const w = await apiClient.get('/monitoring/mingguan', {
                params: { minggu: mingguAnchorISO, userId: user.id },
                signal,
              });
              const det = Array.isArray(w.data?.detail) ? w.data.detail : [];
              const row = det.find((d) => formatISO(new Date(d.tanggal)) === tanggal);
              if (row) {
                const selesai = Number(row.selesai || 0);
                const total = Number(row.total || 0);
                const belum = Number(row.belum || 0);
                const sedang = Number(
                  (row.sedang ?? row.proses ?? Math.max(total - selesai - belum, 0)) || 0
                );
                todayCount = selesai + sedang;
              }
            } catch {
              todayCount = 0;
            }
            setLaporanCountToday(todayCount);
          } else {
            setLaporanCountToday(null);
          }
        } catch {
          setLaporanCountToday(null);
        }

        const monthlySource = monthlySelfRes.status === 'fulfilled' ? monthlySelfRes : monthlyRes;
        const labels = [
          'Januari',
          'Februari',
          'Maret',
          'April',
          'Mei',
          'Juni',
          'Juli',
          'Agustus',
          'September',
          'Oktober',
          'November',
          'Desember',
        ];
        if (monthlySource.status === 'fulfilled') {
          const raw = Array.isArray(monthlySource.value.data) ? monthlySource.value.data : [];

          const map = new Map();
          raw.forEach((it, idx) => {
            if (typeof it === 'number') map.set(labels[idx], Number(it) || 0);
            else if (it && typeof it === 'object') {
              const name = it.bulan || labels[idx];
              const val = Number(it.persen ?? it.value ?? 0) || 0;
              map.set(name, val);
            }
          });
          const base = labels.map((label) => ({ bulan: label, persen: map.get(label) ?? 0 }));

          const weeksArr = Array.isArray(normalizedWeeks) ? normalizedWeeks : [];
          const currentLabel = labels[monthIndex];
          if (!map.has(currentLabel) && weeksArr.length) {
            const sumPerc = weeksArr.reduce((s, w) => s + (Number(w?.totalProgress) || 0), 0);
            const denom = weeksArr.length;
            const avg = denom ? Math.round(sumPerc / denom) : 0;
            base[monthIndex] = { bulan: currentLabel, persen: avg };
          }
          setMonthlyData(base);
        } else {
          const weeksArr = Array.isArray(normalizedWeeks) ? normalizedWeeks : [];
          const fallback = labels.map((label, i) => {
            if (i === monthIndex && weeksArr.length) {
              const sumPerc = weeksArr.reduce((s, w) => s + (Number(w?.totalProgress) || 0), 0);
              const denom = weeksArr.length;
              const avg = denom ? Math.round(sumPerc / denom) : 0;
              return { bulan: label, persen: avg };
            }
            return { bulan: label, persen: 0 };
          });
          setMonthlyData(fallback);
          partial = true;
        }

        if (partial) setPartialError(true);
      } catch (error) {
        if (isRequestCanceled(error)) return;
        if (error?.response && [401, 403].includes(error.response.status)) {
          setErrorMsg('Anda tidak memiliki akses untuk melihat monitoring.');
        }
        handleAxiosError(error, 'Gagal mengambil data monitoring');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };

    fetchAllData();
    return () => controller.abort();
  }, [
    user?.id,
    activeTeamId,
    leaderTeamSignature,
    monthIndex,
    year,
    weekIndex,
    rolesKey,
    isAdmin,
    isPimpinan,
    isKetua,
    isAnggota,
    selectedLeaderTeamId,
  ]);

  if (loading) return <Loading fullScreen />;
  if (errorMsg)
    return (
      <div className="p-6 text-center">
        <p className="text-red-500 dark:text-red-400">{errorMsg}</p>
      </div>
    );

  const todayLocal = new Date();
  const isWeekendDay = todayLocal.getDay() === 0 || todayLocal.getDay() === 6;
  const isHolidayDay = getHolidays(todayLocal.getFullYear()).includes(formatISO(todayLocal));
  const shouldShowBanner = isCurrentView && !hasReportedToday && !isWeekendDay && !isHolidayDay;

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 animate-fade-in">
      <h1 className="text-3xl font-bold">Selamat datang, {user?.nama || 'Pengguna'}! 👋</h1>

      {shouldShowBanner && (
        <div className="bg-yellow-50 dark:bg-yellow-900 border border-yellow-300 dark:border-yellow-700 p-6 rounded-xl shadow text-center animate-pulse">
          <h2 className="text-lg sm:text-xl font-semibold text-yellow-800 dark:text-yellow-200 mb-2">
            Anda belum mengisi laporan kegiatan harian hari ini.
          </h2>
          <p className="text-sm text-yellow-700 dark:text-yellow-300 mb-4">
            Ayo segera lengkapi agar progres Anda tetap tercatat.
          </p>
          <Link to="/tugas-mingguan">
            <Button variant="primary" className="font-semibold w-fit mx-auto">
              Isi Laporan Sekarang
            </Button>
          </Link>
        </div>
      )}

      {partialError && (
        <div className="bg-red-50 dark:bg-red-900 border border-red-300 dark:border-red-700 p-4 rounded-xl text-red-800 dark:text-red-200">
          Sebagian data gagal dimuat. Beberapa informasi mungkin tidak lengkap.
        </div>
      )}

      <StatsSummary
        weeklyData={weeklySelfList[weekIndex]}
        reportedToday={isCurrentView && hasReportedToday}
        countOverride={isCurrentView ? laporanCountToday : null}
        activeDate={isCurrentView ? formatISO(new Date()) : null}
      />

      <MonitoringTabs
        dailyData={dailyData}
        weeklyList={weeklySelfList.length ? weeklySelfList : weeklyList}
        weekIndex={weekIndex}
        onWeekChange={handleWeekChange}
        monthIndex={monthIndex}
        onMonthChange={handleMonthChange}
        monthlyData={monthlyData}
        year={year}
        onYearChange={handleYearChange}
      />
    </div>
  );
};

const Dashboard = () => {
  const { user } = useAuth();
  const roles = getUserRoles(user);
  const isManagement = roles.includes(ROLES.ADMIN) || roles.includes(ROLES.PIMPINAN);
  if (isManagement) {
    return (
      <Suspense fallback={<Loading fullScreen />}>
        <ManagementDashboard />
      </Suspense>
    );
  }
  return <MemberDashboard />;
};

export default Dashboard;
