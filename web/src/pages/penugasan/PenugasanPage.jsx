import { AnimatePresence, motion as Motion } from 'framer-motion';
import { Plus, Filter as FilterIcon, Eye, CheckSquare } from 'lucide-react';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Select from 'react-select';

import Pagination from '../../components/Pagination';
import SearchInput from '../../components/SearchInput';
import Spinner from '../../components/Spinner';
import Button from '../../components/ui/Button';
import DataTable from '../../components/ui/DataTable';
import EmptyState from '../../components/ui/EmptyState';
import FieldError from '../../components/ui/FieldError';
import Input from '../../components/ui/Input';
import Label from '../../components/ui/Label';
import Modal from '../../components/ui/Modal';
import MonthYearPicker from '../../components/ui/MonthYearPicker';
import ProgressIndicator from '../../components/ui/ProgressIndicator';
import SelectDataShow from '../../components/ui/SelectDataShow';
import StatusBadge from '../../components/ui/StatusBadge';
import TableSkeleton from '../../components/ui/TableSkeleton';
import WeekPicker from '../../components/ui/WeekPicker';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import useLatestRequest from '../../hooks/useLatestRequest';
import useModalForm from '../../hooks/useModalForm';
import apiClient, { isRequestCanceled } from '../../lib/apiClient';
import { showSuccess, confirmCancel, handleAxiosError } from '../../utils/alerts';
import { getWeekOfMonth } from '../../utils/dateUtils';
import { clampMonthForYear, getFilterYears, getMonthsForYear } from '../../utils/filterOptions';
import months from '../../utils/months';
import { ROLES, getUserRoles } from '../../utils/roles';
import selectStyles from '../../utils/selectStyles';
import { STATUS, normalizeStatus } from '../../utils/status';
import { useAuth } from '../auth/useAuth';

const EXCLUDED_TB_NAMES = ['Ayu Pinta Gabina Siregar'];

function sortPenugasan(list, preferredTeams = []) {
  const priorities = Array.isArray(preferredTeams)
    ? preferredTeams.map((id) => String(id)).filter(Boolean)
    : preferredTeams
      ? [String(preferredTeams)]
      : [];
  const priorityFor = (item) => {
    const teamId =
      item?.kegiatan?.teamId ?? item?.kegiatan?.team?.id ?? item?.teamId ?? item?.team?.id ?? null;
    if (teamId == null) return priorities.length;
    const str = String(teamId);
    const idx = priorities.indexOf(str);
    return idx === -1 ? priorities.length : idx;
  };
  const dateVal = (p) => p.tahun * 10000 + parseInt(p.bulan, 10) * 100 + p.minggu;
  return [...list].sort((a, b) => {
    const aStatus = normalizeStatus(a.status);
    const bStatus = normalizeStatus(b.status);
    if (aStatus === STATUS.BELUM && bStatus !== STATUS.BELUM) return -1;
    if (bStatus === STATUS.BELUM && aStatus !== STATUS.BELUM) return 1;
    const diff = dateVal(b) - dateVal(a);
    if (diff !== 0) return diff;
    const aPriority = priorityFor(a);
    const bPriority = priorityFor(b);
    if (aPriority !== bPriority) return aPriority - bPriority;
    return 0;
  });
}

const getCurrentWeek = () => getWeekOfMonth(new Date());

export default function PenugasanPage() {
  const { user } = useAuth();
  const hasUser = Boolean(user);
  const roles = getUserRoles(user);
  const rolesKey = roles.join('|');
  const userOption = useMemo(
    () => ({
      id: user?.id,
      nama: user?.nama || '',
      roles: rolesKey ? rolesKey.split('|') : [],
      role: user?.role,
    }),
    [rolesKey, user?.id, user?.nama, user?.role]
  );
  const isAdmin = roles.includes(ROLES.ADMIN);
  const isPimpinan = roles.includes(ROLES.PIMPINAN);
  const leaderTeamSignature = Array.isArray(user?.teamsLed)
    ? user.teamsLed.map(String).join('|')
    : '';
  const userTeamSignature = Array.isArray(user?.teamIds) ? user.teamIds.map(String).join('|') : '';
  const leaderTeamIds = useMemo(
    () => (leaderTeamSignature ? leaderTeamSignature.split('|') : []),
    [leaderTeamSignature]
  );
  const isLeader = leaderTeamIds.length > 0;
  const canManage = isAdmin || (isLeader && !isPimpinan);
  const teamIds = useMemo(
    () => (userTeamSignature ? userTeamSignature.split('|') : []),
    [userTeamSignature]
  );
  const baseTeamOrder = useMemo(() => {
    if (leaderTeamIds.length || teamIds.length) {
      const ordered = [...leaderTeamIds, ...teamIds];
      return ordered.filter((id, index) => ordered.indexOf(id) === index);
    }
    return [];
  }, [leaderTeamIds, teamIds]);
  const activeTeamId = useMemo(() => {
    if (user?.activeTeamId) return String(user.activeTeamId);
    if (user?.primaryTeamId) return String(user.primaryTeamId);
    if (baseTeamOrder.length) return baseTeamOrder[0];
    return '';
  }, [baseTeamOrder, user?.activeTeamId, user?.primaryTeamId]);
  const preferredTeamOrder = useMemo(() => {
    if (!baseTeamOrder.length) {
      return activeTeamId ? [activeTeamId] : [];
    }
    if (!activeTeamId) return baseTeamOrder;
    return [activeTeamId, ...baseTeamOrder.filter((id) => id !== activeTeamId)];
  }, [activeTeamId, baseTeamOrder]);
  const navigate = useNavigate();
  const location = useLocation();
  const today = useMemo(() => new Date(), []);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;

  const [penugasan, setPenugasan] = useState([]);
  const [teams, setTeams] = useState([]);
  const [filterTeam, setFilterTeam] = useState('');
  const [kegiatan, setKegiatan] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const {
    showForm,
    form,
    setForm,
    openCreate: openForm,
    closeForm,
    resetForm,
  } = useModalForm(
    {
      kegiatanId: '',
      pegawaiIds: [],
      deskripsi: '',
      minggu: getCurrentWeek(),
      bulan: currentMonth,
      tahun: currentYear,
    },
    { persistKey: 'penugasan-weekly-create' }
  );
  const [search, setSearch] = useState('');
  const [filterBulan, setFilterBulan] = useState(currentMonth);
  const [filterTahun, setFilterTahun] = useState(currentYear);
  const [filterMinggu, setFilterMinggu] = useState('');
  const [weekOptions, setWeekOptions] = useState([]);
  const yearOptions = useMemo(() => getFilterYears(today), [today]);
  const allowedFilterMonths = useMemo(
    () => getMonthsForYear(filterTahun, today),
    [filterTahun, today]
  );
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [viewTab, setViewTab] = useState('mine');
  const [saving, setSaving] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [assignErrors, setAssignErrors] = useState({});
  const [assignTouched, setAssignTouched] = useState({});
  const debouncedSearch = useDebouncedValue(search);
  const { startRequest, isLatestRequest } = useLatestRequest();

  useEffect(() => {
    if ((isAdmin || isPimpinan) && viewTab !== 'all') {
      setViewTab('all');
    }
  }, [isAdmin, isPimpinan, viewTab]);

  useEffect(() => {
    if (location.state?.success) {
      showSuccess('Berhasil', location.state.success);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, navigate]);

  const kegiatanOptions = useMemo(
    () => kegiatan.map((k) => ({ value: k.id, label: k.namaKegiatan })),
    [kegiatan]
  );

  const pegawaiOptions = useMemo(
    () =>
      users
        .filter((u) => {
          const memberRoles = getUserRoles(u);
          return !memberRoles.some((role) => role === ROLES.ADMIN || role === ROLES.PIMPINAN);
        })
        .map((u) => ({ value: u.id, label: u.nama })),
    [users]
  );

  const descriptionRef = useRef();

  useEffect(() => {
    setFilterBulan((prev) => clampMonthForYear(filterTahun, prev, today) || '');
  }, [filterTahun, today]);

  const prevMonthRef = useRef(filterBulan);
  const prevYearRef = useRef(filterTahun);

  useEffect(() => {
    const prevMonth = prevMonthRef.current;
    const prevYear = prevYearRef.current;
    const monthCleared = Boolean(prevMonth) && !filterBulan;
    const yearCleared = Boolean(prevYear) && !filterTahun;

    if (!filterBulan || !filterTahun) {
      setWeekOptions([]);
      if ((monthCleared || yearCleared) && filterMinggu) {
        setFilterMinggu('');
      }
      prevMonthRef.current = filterBulan;
      prevYearRef.current = filterTahun;
      return;
    }
    const year = parseInt(filterTahun, 10);
    const monthIdx = parseInt(filterBulan, 10) - 1;
    const firstOfMonth = new Date(year, monthIdx, 1);
    const monthEnd = new Date(year, monthIdx + 1, 0);
    const firstMonday = new Date(firstOfMonth);
    firstMonday.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());
    const opts = [];
    for (let d = new Date(firstMonday); d <= monthEnd; d.setDate(d.getDate() + 7)) {
      opts.push(opts.length + 1);
    }
    setWeekOptions(opts);
    if (filterMinggu && filterMinggu > opts.length) setFilterMinggu('');
    prevMonthRef.current = filterBulan;
    prevYearRef.current = filterTahun;
  }, [filterBulan, filterTahun, filterMinggu]);

  const fetchData = useCallback(async () => {
    if (!hasUser) return;
    const controller = startRequest();
    const { signal } = controller;
    try {
      setLoading(true);
      setError('');
      const params = {
        page: currentPage,
        limit: pageSize,
        scope: viewTab === 'dariSaya' ? 'created' : viewTab,
      };
      if (filterBulan) params.bulan = filterBulan;
      if (filterTahun) params.tahun = filterTahun;
      if (filterMinggu) params.minggu = filterMinggu;
      if (filterTeam) params.teamId = filterTeam;
      if (debouncedSearch) params.search = debouncedSearch;
      const penugasanReq = apiClient.get('/penugasan', { params, signal });
      const teamsReq = isPimpinan
        ? apiClient.get('/teams/all', { signal })
        : apiClient.get('/teams', { signal }).then(async (res) => {
            if (Array.isArray(res.data) && res.data.length === 0)
              return apiClient.get('/teams/member', { signal });
            return res;
          });
      const [pRes, tRes] = await Promise.all([penugasanReq, teamsReq]);

      let usersData;
      if (canManage) {
        usersData = [];
        let page = 1;
        let totalPages = 1;
        do {
          const res = await apiClient.get('/users', { params: { page }, signal });
          const pageData = Array.isArray(res.data) ? res.data : res.data.data;
          usersData = usersData.concat(pageData);
          totalPages = res.data.meta?.totalPages || 1;
          page += 1;
        } while (page <= totalPages);
      } else {
        usersData = [userOption];
      }

      let kRes;
      if (isAdmin) {
        kRes = await apiClient.get('/master-kegiatan?limit=1000', { signal });
      } else if (isLeader) {
        const teamIdsToFetch =
          Array.isArray(leaderTeamIds) && leaderTeamIds.length
            ? leaderTeamIds
            : preferredTeamOrder[0]
              ? [preferredTeamOrder[0]]
              : [];
        if (teamIdsToFetch.length === 0) {
          kRes = { data: { data: [] } };
        } else {
          const results = await Promise.all(
            teamIdsToFetch.map((tid) =>
              apiClient
                .get(`/master-kegiatan?team=${tid}&limit=1000`, { signal })
                .then((r) => r.data)
            )
          );
          const merged = new Map();
          results.forEach((payload) => {
            const arr = Array.isArray(payload?.data)
              ? payload.data
              : Array.isArray(payload)
                ? payload
                : [];
            arr.forEach((k) => {
              if (k?.id && !merged.has(k.id)) merged.set(k.id, k);
            });
          });
          kRes = { data: Array.from(merged.values()) };
        }
      } else {
        kRes = { data: { data: [] } };
      }
      if (!isLatestRequest(controller)) return;
      const pageData = Array.isArray(pRes.data)
        ? pRes.data
        : Array.isArray(pRes.data?.data)
          ? pRes.data.data
          : [];
      setPenugasan(sortPenugasan(pageData, preferredTeamOrder));
      setTotalItems(pRes.data?.meta?.total ?? pageData.length);
      setTotalPages(pRes.data?.meta?.totalPages || 1);
      if (Array.isArray(tRes.data)) {
        setTeams(tRes.data.filter((t) => t.namaTim !== 'Admin' && t.namaTim !== 'Pimpinan'));
      } else {
        setTeams([]);
      }
      setUsers([...usersData].sort((a, b) => a.nama.localeCompare(b.nama)));
      const kData = Array.isArray(kRes?.data?.data) ? kRes.data.data : kRes.data;
      setKegiatan([...kData].sort((a, b) => a.namaKegiatan.localeCompare(b.namaKegiatan)));
    } catch (err) {
      if (isRequestCanceled(err)) return;
      setError('Gagal mengambil data penugasan.');
      handleAxiosError(err, 'Gagal mengambil data penugasan');
    } finally {
      if (isLatestRequest(controller)) {
        setLoading(false);
        setInitialized(true);
      }
    }
  }, [
    hasUser,
    filterBulan,
    filterTahun,
    filterMinggu,
    filterTeam,
    debouncedSearch,
    currentPage,
    pageSize,
    canManage,
    viewTab,
    isPimpinan,
    isAdmin,
    isLeader,
    leaderTeamIds,
    preferredTeamOrder,
    startRequest,
    isLatestRequest,
    userOption,
  ]);

  useEffect(() => {
    if (!hasUser) return;
    fetchData();
  }, [hasUser, fetchData]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterBulan, filterMinggu, filterTahun, filterTeam, viewTab]);

  const save = async () => {
    const errs = {};
    if (!form.kegiatanId) errs.kegiatanId = 'Kegiatan wajib dipilih';
    if (!Array.isArray(form.pegawaiIds) || form.pegawaiIds.length === 0)
      errs.pegawaiIds = 'Pegawai wajib dipilih';
    const m = Number(form.minggu);
    if (!Number.isFinite(m) || m < 1 || m > 6) errs.minggu = 'Minggu harus 1–6';
    const b = Number(form.bulan);
    if (!Number.isFinite(b) || b < 1 || b > 12) errs.bulan = 'Bulan tidak valid';
    const t = Number(form.tahun);
    if (!Number.isFinite(t) || t < 2000) errs.tahun = 'Tahun tidak valid';
    setAssignErrors(errs);
    setAssignTouched({
      kegiatanId: true,
      pegawaiIds: true,
      minggu: true,
      bulan: true,
      tahun: true,
    });
    if (Object.keys(errs).length > 0) return;
    try {
      setSaving(true);
      await apiClient.post('/penugasan/bulk', form);
      closeForm();
      resetForm();
      await fetchData();
      showSuccess('Berhasil', 'Penugasan ditambah');
    } catch (err) {
      handleAxiosError(err, 'Gagal menyimpan penugasan');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (showForm) {
      setAssignErrors({});
      setAssignTouched({});
    }
  }, [showForm]);

  const openWeeklyDetail = useCallback((id) => {
    const win = window.open(`/tugas-mingguan/${id}`, '_blank', 'noopener,noreferrer');
    if (win?.blur) win.blur();
    window.focus();
  }, []);

  const columns = useMemo(() => {
    const isAllTab = viewTab === 'all';
    const showPegawaiColumn = viewTab === 'dariSaya' || isAllTab;
    const showTeamColumn = isAllTab || viewTab === 'dariSaya';

    const noColumn = {
      Header: 'No',
      accessor: (_row, i) => (currentPage - 1) * pageSize + i + 1,
      disableFilters: true,
    };

    const pegawaiColumn = {
      Header: 'Pegawai',
      accessor: (row) => row.pegawai?.nama || '-',
      disableFilters: true,
    };

    const kegiatanColumn = {
      Header: 'Kegiatan',
      accessor: (row) => row.kegiatan?.namaKegiatan || '-',
      disableFilters: true,
    };

    const timColumn = {
      Header: 'Tim',
      accessor: (row) => row.kegiatan?.team?.namaTim || '-',
      disableFilters: true,
    };

    const deskripsiColumn = {
      Header: 'Deskripsi',
      accessor: (row) => row.deskripsi || '-',
      disableFilters: true,
    };

    const mingguColumn = {
      Header: 'Minggu',
      accessor: 'minggu',
      disableFilters: true,
    };

    const bulanColumn = {
      Header: 'Bulan',
      accessor: (row) => `${months[(parseInt(row.bulan, 10) || 1) - 1]} ${row.tahun}`,
      disableFilters: true,
    };

    const statusColumn = {
      Header: 'Status',
      accessor: 'status',
      Cell: ({ row }) => <StatusBadge status={row.original.status} />,
      disableFilters: true,
    };

    const progressColumn = {
      Header: 'Progres',
      accessor: 'progressPercent',
      Cell: ({ row }) => <ProgressIndicator value={row.original.progressPercent} />,
      disableFilters: true,
    };

    const actionColumn = {
      Header: 'Aksi',
      accessor: 'id',
      Cell: ({ row }) => (
        <Button
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openWeeklyDetail(row.original.id);
          }}
          variant="icon"
          icon
          aria-label="Detail"
        >
          <Eye size={16} />
        </Button>
      ),
      disableFilters: true,
    };

    const orderedColumns = [noColumn];

    if (showPegawaiColumn) {
      orderedColumns.push(pegawaiColumn);
    }

    orderedColumns.push(kegiatanColumn);

    if (showTeamColumn) {
      orderedColumns.push(timColumn);
    }

    orderedColumns.push(deskripsiColumn, mingguColumn, bulanColumn, statusColumn, progressColumn);

    if (!isAllTab || isAdmin) {
      orderedColumns.push(actionColumn);
    }

    return orderedColumns;
  }, [currentPage, pageSize, openWeeklyDetail, viewTab, isAdmin]);

  return (
    <div className="space-y-6">
      {!(isAdmin || isPimpinan) && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="View Tabs">
          {[
            { id: 'mine', label: 'Tugas Saya' },
            ...(isLeader ? [{ id: 'dariSaya', label: 'Dari Saya' }] : []),
            { id: 'all', label: 'Semua' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setViewTab(t.id);
                setCurrentPage(1);
              }}
              role="tab"
              aria-selected={viewTab === t.id}
              className={`px-4 py-2 rounded-lg font-semibold transition-colors duration-150 ease-in-out shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 ${
                viewTab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-100 hover:bg-gray-300 dark:hover:bg-gray-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <Motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
      >
        <div className="w-full md:max-w-md">
          <SearchInput
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari penugasan..."
            ariaLabel="Cari penugasan"
          />
        </div>
        <div className="flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3 w-full md:w-auto md:justify-end">
          {(isAdmin || isPimpinan) && (
            <select
              value={filterTeam}
              onChange={(e) => {
                setFilterTeam(e.target.value);
                setCurrentPage(1);
              }}
              className="filter-select min-w-[150px] sm:w-auto"
            >
              <option value="">Semua Tim</option>
              {teams.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.namaTim}
                </option>
              ))}
            </select>
          )}
          <MonthYearPicker
            month={filterBulan}
            year={filterTahun}
            yearOptions={yearOptions}
            monthOptions={allowedFilterMonths}
            onMonthChange={(val) => {
              setFilterBulan(val);
              setFilterMinggu('');
            }}
            onYearChange={(val) => {
              setFilterTahun(val);
              setFilterMinggu('');
            }}
            yearFirst
            className="w-full md:w-auto"
          />
          <WeekPicker
            value={filterMinggu}
            options={weekOptions}
            onChange={(val) => setFilterMinggu(val)}
          />
          {canManage && (
            <Button
              onClick={openForm}
              className="add-button w-full sm:w-auto justify-center"
              variant="primary"
            >
              <Plus size={16} />
              <span className="text-sm font-semibold">Tambah</span>
            </Button>
          )}
        </div>
      </Motion.div>
      <div className="overflow-x-auto md:overflow-x-visible min-h-[120px]">
        {loading ? (
          <TableSkeleton cols={columns.length} />
        ) : error ? (
          <div className="py-10 flex flex-col items-center text-red-600 dark:text-red-400">
            <span className="mb-3 text-xl">⚠️</span>
            <span>{error}</span>
            <Button variant="secondary" className="mt-4" onClick={fetchData}>
              Coba Lagi
            </Button>
          </div>
        ) : penugasan.length === 0 ? (
          initialized && !loading ? (
            <EmptyState
              message="Belum ada penugasan untuk minggu ini"
              {...(canManage ? { actionLabel: 'Tambah Penugasan', onAction: openForm } : {})}
            />
          ) : (
            <TableSkeleton cols={columns.length} />
          )
        ) : (
          <DataTable
            columns={columns}
            data={penugasan}
            showGlobalFilter={false}
            showPagination={false}
            selectable={false}
            getRowHref={(row) => `/tugas-mingguan/${row.id}`}
            rowTarget="_blank"
          />
        )}
      </div>
      {totalItems > 0 && (
        <div className="flex items-center justify-between mt-4 gap-2 flex-wrap">
          <SelectDataShow
            pageSize={pageSize}
            setPageSize={setPageSize}
            setCurrentPage={setCurrentPage}
            options={[5, 10, 25, 50]}
            className="flex-1"
          />
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
          />
        </div>
      )}
      <AnimatePresence>
        {canManage && showForm && (
          <Modal
            onClose={closeForm}
            titleId="penugasan-form-title"
            initialFocusRef={descriptionRef}
            closeOnOverlayClick={false}
          >
            <Motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <div className="flex items-center justify-between mb-3">
                <h2 id="penugasan-form-title" className="text-xl font-semibold mb-2">
                  Tambah Penugasan
                </h2>
                <p className="text-xs text-red-600 dark:text-red-500">* Wajib diisi</p>
              </div>
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  save();
                }}
                autoComplete="off"
              >
                <div>
                  <Label htmlFor="kegiatanId">
                    Kegiatan <span className="text-red-500">*</span>
                  </Label>
                  <Select
                    inputId="kegiatanId"
                    classNamePrefix="react-select"
                    className="mb-1"
                    styles={selectStyles}
                    menuPortalTarget={document.body}
                    menuPosition="fixed"
                    menuPlacement="auto"
                    maxMenuHeight={260}
                    options={kegiatanOptions}
                    value={kegiatanOptions.find((o) => o.value === form.kegiatanId) || null}
                    onChange={(o) =>
                      setForm((prev) => ({
                        ...prev,
                        kegiatanId: o?.value || '',
                      }))
                    }
                    onBlur={() => setAssignTouched((t) => ({ ...t, kegiatanId: true }))}
                    placeholder="Pilih kegiatan..."
                    isSearchable
                    isDisabled={saving}
                    noOptionsMessage={() => 'Tidak ditemukan.'}
                  />
                  <FieldError
                    id="err-kegiatan"
                    message={assignTouched.kegiatanId ? assignErrors.kegiatanId : ''}
                  />
                </div>
                <div>
                  <Label htmlFor="pegawaiIds">
                    Pegawai <span className="text-red-500">*</span>
                  </Label>
                  <Select
                    inputId="pegawaiIds"
                    isMulti
                    classNamePrefix="react-select"
                    className="mb-1"
                    styles={selectStyles}
                    menuPortalTarget={document.body}
                    menuPosition="fixed"
                    menuPlacement="auto"
                    maxMenuHeight={260}
                    options={pegawaiOptions}
                    value={pegawaiOptions.filter((o) => form.pegawaiIds.includes(o.value))}
                    onChange={(vals) =>
                      setForm((prev) => ({
                        ...prev,
                        pegawaiIds: vals?.map((v) => v.value) || [],
                      }))
                    }
                    onBlur={() => setAssignTouched((t) => ({ ...t, pegawaiIds: true }))}
                    placeholder="Pilih pegawai..."
                    isSearchable
                    isDisabled={saving}
                    noOptionsMessage={() => 'Tidak ditemukan.'}
                  />
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    className="
    flex items-center gap-1
    text-blue-600 hover:bg-blue-100
    dark:text-blue-400 dark:hover:bg-blue-950
    border border-gray-300 dark:border-gray-700
    rounded-md
    transition-colors duration-200
  "
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        pegawaiIds: pegawaiOptions
                          .filter((o) => !EXCLUDED_TB_NAMES.includes(o.label))
                          .map((o) => o.value),
                      }))
                    }
                    disabled={saving}
                  >
                    <CheckSquare className="w-4 h-4" />
                    Pilih Semua
                  </Button>
                  <FieldError
                    id="err-pegawai"
                    message={assignTouched.pegawaiIds ? assignErrors.pegawaiIds : ''}
                  />
                </div>
                <div>
                  <Label htmlFor="deskripsi">Deskripsi Penugasan</Label>
                  <textarea
                    id="deskripsi"
                    ref={descriptionRef}
                    value={form.deskripsi}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        deskripsi: e.target.value,
                      }))
                    }
                    className="form-input resize-y w-full min-h-[48px] border rounded px-3 py-2 bg-white dark:bg-gray-700 dark:text-white"
                    disabled={saving}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <Label htmlFor="minggu">
                      Minggu <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="minggu"
                      type="number"
                      value={form.minggu}
                      min="1"
                      max="6"
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          minggu: parseInt(e.target.value, 10),
                        }))
                      }
                      className={`w-full border rounded px-3 py-2 bg-white dark:bg-gray-700 dark:text-white ${assignErrors.minggu && assignTouched.minggu ? 'border-red-500 focus:ring-red-500 focus:border-red-500' : ''}`}
                      onBlur={() => setAssignTouched((t) => ({ ...t, minggu: true }))}
                      disabled={saving}
                    />
                    <FieldError
                      id="err-minggu"
                      message={assignTouched.minggu ? assignErrors.minggu : ''}
                    />
                  </div>
                  <div>
                    <Label htmlFor="bulan">
                      Bulan <span className="text-red-500">*</span>
                    </Label>
                    <select
                      id="bulan"
                      value={form.bulan}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          bulan: parseInt(e.target.value, 10),
                        }))
                      }
                      className={`form-input ${assignErrors.bulan && assignTouched.bulan ? 'border-red-500 focus:ring-red-500 focus:border-red-500' : ''}`}
                      onBlur={() => setAssignTouched((t) => ({ ...t, bulan: true }))}
                      disabled={saving}
                    >
                      {months.map((m, i) => (
                        <option key={i + 1} value={i + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <FieldError
                      id="err-bulan"
                      message={assignTouched.bulan ? assignErrors.bulan : ''}
                    />
                  </div>
                  <div>
                    <Label htmlFor="tahun">
                      Tahun <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="tahun"
                      type="number"
                      value={form.tahun}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          tahun: parseInt(e.target.value, 10),
                        }))
                      }
                      className={`w-full border rounded px-3 py-2 bg-white dark:bg-gray-700 dark:text-white ${assignErrors.tahun && assignTouched.tahun ? 'border-red-500 focus:ring-red-500 focus:border-red-500' : ''}`}
                      onBlur={() => setAssignTouched((t) => ({ ...t, tahun: true }))}
                      disabled={saving}
                    />
                    <FieldError
                      id="err-tahun"
                      message={assignTouched.tahun ? assignErrors.tahun : ''}
                    />
                  </div>
                </div>
                <div className="flex justify-end space-x-2 pt-2">
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={async () => {
                      const r = await confirmCancel('Batalkan penambahan penugasan?');
                      if (r.isConfirmed) closeForm();
                    }}
                    disabled={saving}
                  >
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" loading={saving}>
                    Simpan
                  </Button>
                </div>
              </form>
            </Motion.div>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  );
}
