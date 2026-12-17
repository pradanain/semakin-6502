import { Plus, Eye } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Select from 'react-select';

import Pagination from '../../components/Pagination';
import SearchInput from '../../components/SearchInput';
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
import Textarea from '../../components/ui/Textarea';
import WeekPicker from '../../components/ui/WeekPicker';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import useLatestRequest from '../../hooks/useLatestRequest';
import apiClient, { isRequestCanceled } from '../../lib/apiClient';
import { showSuccess, handleAxiosError, confirmCancel } from '../../utils/alerts';
import { getWeekOfMonth } from '../../utils/dateUtils';
import { clampMonthForYear, getFilterYears, getMonthsForYear } from '../../utils/filterOptions';
import months from '../../utils/months';
import { ROLES, getUserRoles } from '../../utils/roles';
import selectStyles from '../../utils/selectStyles';
import { STATUS, normalizeStatus } from '../../utils/status';
import { useAuth } from '../auth/useAuth';

function sortTambahan(list, preferredTeams = []) {
  const priorities = Array.isArray(preferredTeams)
    ? preferredTeams.map((id) => String(id)).filter(Boolean)
    : preferredTeams
      ? [String(preferredTeams)]
      : [];
  const priorityFor = (item) => {
    const teamId = item?.teamId ?? item?.kegiatan?.teamId ?? item?.kegiatan?.team?.id ?? null;
    if (teamId == null) return priorities.length;
    const str = String(teamId);
    const idx = priorities.indexOf(str);
    return idx === -1 ? priorities.length : idx;
  };
  return [...list].sort((a, b) => {
    const aStatus = normalizeStatus(a.status);
    const bStatus = normalizeStatus(b.status);
    if (aStatus === STATUS.BELUM && bStatus !== STATUS.BELUM) return -1;
    if (bStatus === STATUS.BELUM && aStatus !== STATUS.BELUM) return 1;
    const dateDiff = new Date(b.tanggal) - new Date(a.tanggal);
    if (dateDiff !== 0) return dateDiff;
    const aPriority = priorityFor(a);
    const bPriority = priorityFor(b);
    if (aPriority !== bPriority) return aPriority - bPriority;
    return 0;
  });
}

const getCurrentWeek = () => getWeekOfMonth(new Date());

function getDateFromPeriod(minggu, bulan, tahun) {
  const monthIndex = bulan - 1;
  const first = new Date(tahun, monthIndex, 1);
  const offset = first.getDay();
  const daysInMonth = new Date(tahun, monthIndex + 1, 0).getDate();
  const startDay = (minggu - 1) * 7 - offset + 1;
  const day = Math.min(daysInMonth, Math.max(1, startDay));
  const yyyy = tahun;
  const mm = String(bulan).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  return `${yyyy}-${mm}-${dd}`;
}

export default function TugasTambahanPage() {
  const today = useMemo(() => new Date(), []);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [teams, setTeams] = useState([]);
  const [kegiatan, setKegiatan] = useState([]);
  const createInitialForm = useCallback(
    () => ({
      teamId: '',
      kegiatanId: '',
      minggu: getCurrentWeek(),
      bulan: new Date().getMonth() + 1,
      tahun: new Date().getFullYear(),
      deskripsi: '',
      status: STATUS.BELUM,
      capaianKegiatan: '',
    }),
    []
  );
  const [form, setFormState] = useState(() => createInitialForm());
  const [formDraft, setFormDraft] = useState(() => createInitialForm());
  const setForm = useCallback((updater) => {
    setFormState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      setFormDraft(next);
      return next;
    });
  }, []);
  const [formErrors, setFormErrors] = useState({});
  const [formTouched, setFormTouched] = useState({});
  const [search, setSearch] = useState('');
  const [filterBulan, setFilterBulan] = useState(currentMonth);
  const [filterTahun, setFilterTahun] = useState(currentYear);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const debouncedSearch = useDebouncedValue(search);
  const { startRequest, isLatestRequest } = useLatestRequest();

  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const hasUser = Boolean(user);
  const roles = getUserRoles(user);
  const isAdmin = roles.includes(ROLES.ADMIN);
  const isKetua = roles.includes(ROLES.KETUA);
  const isPimpinan = roles.includes(ROLES.PIMPINAN);
  const canManage = !isPimpinan;
  const membershipTeamSignature = Array.isArray(user?.teamIds)
    ? user.teamIds.map(String).join('|')
    : '';
  const leaderTeamSignature = Array.isArray(user?.teamsLed)
    ? user.teamsLed.map(String).join('|')
    : '';
  const membershipTeamIds = useMemo(
    () => (membershipTeamSignature ? membershipTeamSignature.split('|') : []),
    [membershipTeamSignature]
  );
  const leaderTeamIds = useMemo(
    () => (leaderTeamSignature ? leaderTeamSignature.split('|') : []),
    [leaderTeamSignature]
  );
  const baseTeamOrder = useMemo(() => {
    if (leaderTeamIds.length || membershipTeamIds.length) {
      const ordered = [...leaderTeamIds, ...membershipTeamIds];
      return ordered.filter((id, index) => ordered.indexOf(id) === index);
    }
    return [];
  }, [leaderTeamIds, membershipTeamIds]);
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
  const [filterTeam, setFilterTeam] = useState('');
  const [filterMinggu, setFilterMinggu] = useState('');
  const [weekOptions, setWeekOptions] = useState([]);
  const yearOptions = useMemo(() => getFilterYears(today), [today]);
  const allowedFilterMonths = useMemo(
    () => getMonthsForYear(filterTahun, today),
    [filterTahun, today]
  );
  const teamOptions = useMemo(
    () =>
      teams
        .filter((t) => t.namaTim !== 'Pimpinan')
        .map((t) => ({
          value: String(t.id),
          label: t.namaTim,
        })),
    [teams]
  );
  const kegiatanOptions = useMemo(
    () =>
      Array.isArray(kegiatan)
        ? kegiatan.map((k) => ({
            value: String(k.id ?? k.value),
            label: k.namaKegiatan ?? k.label,
          }))
        : [],
    [kegiatan]
  );

  useEffect(() => {
    const successMessage = location.state?.success;
    if (successMessage) {
      showSuccess('Dihapus', successMessage);
      navigate(location.pathname, { replace: true });
    }
  }, [location.pathname, location.state?.success, navigate]);
  const fetchKegiatanForTeam = async (teamId) => {
    if (!teamId) {
      setKegiatan([]);
      return;
    }
    try {
      let res;
      if (isAdmin) {
        res = await apiClient.get(`/master-kegiatan?team=${teamId}&limit=1000`);
      } else {
        res = await apiClient.get(`/master-kegiatan?team=${teamId}&limit=1000`, {
          headers: { 'X-For-Tambahan': '1' },
        });
      }
      const list = res.data.data || res.data;
      setKegiatan(list);
      if (Array.isArray(list) && list.length) {
        setForm((prev) => {
          if (prev.kegiatanId) return prev;
          const firstId = list[0]?.id ?? list[0]?.value;
          return firstId ? { ...prev, kegiatanId: String(firstId) } : prev;
        });
      }
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil kegiatan');
      setKegiatan([]);
    }
  };

  const fetchData = useCallback(async () => {
    if (!hasUser) return;
    const controller = startRequest();
    const { signal } = controller;
    try {
      setLoading(true);
      const params = { page: currentPage, limit: pageSize };
      if (filterTeam) params.teamId = filterTeam;
      if (filterBulan) params.bulan = filterBulan;
      if (filterTahun) params.tahun = filterTahun;
      if (filterMinggu) params.minggu = filterMinggu;
      if (debouncedSearch) params.search = debouncedSearch;
      const tugasReq =
        isAdmin || isPimpinan
          ? apiClient.get('/tugas-tambahan/all', { params, signal })
          : apiClient.get('/tugas-tambahan', { params, signal });

      const [tRes, kRes, teamRes] = await Promise.all([
        tugasReq,
        isAdmin || isKetua
          ? apiClient.get('/master-kegiatan?limit=1000', { signal })
          : Promise.resolve({ data: [] }),
        apiClient.get('/teams/all', { signal }),
      ]);
      if (!isLatestRequest(controller)) return;
      const pageData = Array.isArray(tRes.data)
        ? tRes.data
        : Array.isArray(tRes.data?.data)
          ? tRes.data.data
          : [];
      setItems(sortTambahan(pageData, preferredTeamOrder));
      setTotalItems(tRes.data?.meta?.total ?? pageData.length);
      setTotalPages(tRes.data?.meta?.totalPages || 1);
      const masterKegiatan = kRes.data.data || kRes.data;
      if (Array.isArray(masterKegiatan) && masterKegiatan.length) {
        setKegiatan(masterKegiatan);
      }
      if (Array.isArray(teamRes.data)) {
        const teamsData = teamRes.data.filter(
          (t) => t.namaTim !== 'Admin' && t.namaTim !== 'Pimpinan'
        );
        setTeams(teamsData);
      } else {
        setTeams([]);
      }
    } catch (err) {
      if (isRequestCanceled(err)) return;
      handleAxiosError(err, 'Gagal mengambil data');
    } finally {
      if (isLatestRequest(controller)) setLoading(false);
    }
  }, [
    currentPage,
    debouncedSearch,
    filterBulan,
    filterMinggu,
    filterTahun,
    filterTeam,
    isAdmin,
    isKetua,
    isPimpinan,
    isLatestRequest,
    pageSize,
    preferredTeamOrder,
    startRequest,
    hasUser,
  ]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterBulan, filterMinggu, filterTahun, filterTeam]);

  useEffect(() => {
    setFilterBulan((prev) => clampMonthForYear(filterTahun, prev, today) || '');
  }, [filterTahun, today]);

  useEffect(() => {
    if (!filterBulan || !filterTahun) {
      setWeekOptions([]);
      setFilterMinggu('');
      return;
    }
    const year = parseInt(filterTahun, 10);
    const monthIdx = parseInt(filterBulan, 10) - 1;
    const first = new Date(year, monthIdx, 1);
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const offset = first.getDay();
    const weeks = Math.ceil((daysInMonth + offset) / 7);
    const opts = Array.from({ length: weeks }, (_, i) => i + 1);
    setWeekOptions(opts);
    if (filterMinggu && filterMinggu > opts.length) setFilterMinggu('');
  }, [filterBulan, filterTahun, filterMinggu]);

  useEffect(() => {
    if (!form.teamId || form.kegiatanId) return;
    if (!Array.isArray(kegiatan) || kegiatan.length === 0) return;
    const first = kegiatan[0];
    const firstId = first?.id ?? first?.value;
    if (firstId) {
      setForm((prev) => {
        if (prev.kegiatanId) return prev;
        return { ...prev, kegiatanId: String(firstId) };
      });
    }
  }, [form.teamId, form.kegiatanId, kegiatan, setForm]);

  const openCreate = () => {
    const base = formDraft || createInitialForm();
    setFormState(base);
    setFormDraft(base);
    if (base.teamId) {
      fetchKegiatanForTeam(base.teamId);
    } else {
      setKegiatan([]);
    }
    setShowForm(true);
    setFormErrors({});
    setFormTouched({});
  };

  const handleCancel = async () => {
    const r = await confirmCancel('Batalkan penambahan?');
    if (r.isConfirmed) setShowForm(false);
  };

  const save = async () => {
    const autoSelectedKegiatan =
      form.kegiatanId ||
      (Array.isArray(kegiatan) && kegiatan.length
        ? String(kegiatan[0]?.id ?? kegiatan[0]?.value ?? '')
        : '');
    const formToSave = { ...form, kegiatanId: autoSelectedKegiatan };
    if (!form.kegiatanId && autoSelectedKegiatan) {
      setFormState(formToSave);
      setFormDraft(formToSave);
    }
    const errs = {};
    if (!formToSave.teamId) errs.teamId = 'Tim wajib dipilih';
    if (!formToSave.kegiatanId) errs.kegiatanId = 'Kegiatan wajib dipilih';
    if (!formToSave.deskripsi || !formToSave.deskripsi.trim())
      errs.deskripsi = 'Deskripsi wajib diisi';
    const m = Number(formToSave.minggu);
    if (!Number.isFinite(m) || m < 1 || m > 6) errs.minggu = 'Minggu harus 1-6';
    const b = Number(formToSave.bulan);
    if (!Number.isFinite(b) || b < 1 || b > 12) errs.bulan = 'Bulan tidak valid';
    const t = Number(formToSave.tahun);
    if (!Number.isFinite(t) || t < 2000) errs.tahun = 'Tahun tidak valid';
    setFormErrors(errs);
    setFormTouched({
      teamId: true,
      kegiatanId: true,
      deskripsi: true,
      minggu: true,
      bulan: true,
      tahun: true,
    });
    if (Object.keys(errs).length > 0) return;
    try {
      setSaving(true);
      const payload = { ...formToSave };
      payload.tanggal = getDateFromPeriod(formToSave.minggu, formToSave.bulan, formToSave.tahun);
      payload.status = (payload.status || STATUS.BELUM || '').toString().toUpperCase();
      delete payload.teamId;
      delete payload.minggu;
      delete payload.bulan;
      delete payload.tahun;
      Object.keys(payload).forEach((k) => {
        if (payload[k] === '' && k !== 'capaianKegiatan') delete payload[k];
      });
      await apiClient.post('/tugas-tambahan', payload);
      setShowForm(false);
      const initial = createInitialForm();
      setFormState(initial);
      setFormDraft(initial);
      setKegiatan([]);
      await fetchData();
      showSuccess('Berhasil', 'Data disimpan');
    } catch (err) {
      handleAxiosError(err, 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const openTambahanDetail = useCallback((id) => {
    const win = window.open(`/tugas-tambahan/${id}`, '_blank', 'noopener,noreferrer');
    if (win?.blur) win.blur();
    window.focus();
  }, []);

  const columns = useMemo(() => {
    const base = [
      {
        Header: 'No',
        accessor: (_row, i) => (currentPage - 1) * pageSize + i + 1,
        disableFilters: true,
      },
    ];

    if (isAdmin || isPimpinan) {
      base.push({
        Header: 'Pegawai',
        accessor: (row) => row.user?.nama || '-',
        disableFilters: true,
      });
    }

    base.push(
      { Header: 'Kegiatan', accessor: 'nama', disableFilters: true },
      {
        Header: 'Tim',
        accessor: (row) => row.kegiatan.team?.namaTim || '-',
        disableFilters: true,
      },
      {
        Header: 'Deskripsi',
        accessor: (row) => row.deskripsi || '-',
        disableFilters: true,
      },
      {
        Header: 'Minggu',
        accessor: (row) => getWeekOfMonth(new Date(row.tanggal)),
        disableFilters: true,
      },
      {
        Header: 'Bulan',
        accessor: (row) => {
          const d = new Date(row.tanggal);
          return `${months[d.getMonth()]} ${d.getFullYear()}`;
        },
        disableFilters: true,
      },
      {
        Header: 'Status',
        accessor: 'status',
        Cell: ({ row }) => <StatusBadge status={row.original.status} />,
        disableFilters: true,
      },
      {
        Header: 'Progres',
        accessor: 'progressPercent',
        Cell: ({ row }) => <ProgressIndicator value={row.original.progressPercent} />,
        disableFilters: true,
      }
    );

    if (!isPimpinan) {
      base.push({
        Header: 'Aksi',
        accessor: 'id',
        Cell: ({ row }) => (
          <Button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openTambahanDetail(row.original.id);
            }}
            variant="icon"
            icon
            aria-label="Detail"
          >
            <Eye size={16} />
          </Button>
        ),
        disableFilters: true,
      });
    }

    return base;
  }, [currentPage, pageSize, openTambahanDetail, isAdmin, isPimpinan]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="w-full md:max-w-md">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kegiatan..."
            ariaLabel="Cari kegiatan"
          />
        </div>
        <div className="flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3 w-full md:w-auto md:justify-end">
          {(isAdmin || isPimpinan) && (
            <select
              value={filterTeam}
              onChange={(e) => {
                setFilterTeam(e.target.value);
              }}
              className="filter-select min-w-[150px] sm:w-auto"
            >
              <option value="">Semua Tim</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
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
            <Button onClick={openCreate} className="add-button w-full sm:w-auto justify-center">
              <Plus size={16} />
              <span className="text-sm font-semibold">Tambah</span>
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto md:overflow-x-visible min-h-[120px]">
        {loading ? (
          <TableSkeleton cols={columns.length} />
        ) : items.length === 0 ? (
          <EmptyState
            message="Belum ada tugas tambahan untuk periode ini"
            {...(canManage ? { actionLabel: 'Tambah Tugas Tambahan', onAction: openCreate } : {})}
          />
        ) : (
          <DataTable
            columns={columns}
            data={items}
            showGlobalFilter={false}
            showPagination={false}
            selectable={false}
            getRowHref={(row) => `/tugas-tambahan/${row.id}`}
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

      {canManage && showForm && (
        <Modal
          onClose={() => setShowForm(false)}
          titleId="tugas-tambahan-modal-title"
          closeOnOverlayClick={false}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 id="tugas-tambahan-modal-title" className="text-xl font-semibold">
              Tambah Tugas Tambahan
            </h2>
            <p className="text-xs text-red-600 dark:text-red-500">* Wajib diisi</p>
          </div>

          <div className="space-y-4">
            <div>
              <Label htmlFor="teamId">
                Tim <span className="text-red-500">*</span>
              </Label>
              <Select
                inputId="teamId"
                classNamePrefix="react-select"
                className="mb-1"
                styles={selectStyles}
                menuPortalTarget={document.body}
                menuPosition="fixed"
                menuPlacement="auto"
                isSearchable
                isClearable
                maxMenuHeight={260}
                options={teamOptions}
                value={teamOptions.find((opt) => opt.value === form.teamId) || null}
                onChange={(opt) => {
                  const tId = opt?.value || '';
                  setForm((prev) => ({ ...prev, teamId: tId, kegiatanId: '' }));
                  if (tId) fetchKegiatanForTeam(tId);
                  else setKegiatan([]);
                }}
                onBlur={() => setFormTouched((t) => ({ ...t, teamId: true }))}
                placeholder="Pilih tim..."
                noOptionsMessage={() => 'Tidak ditemukan.'}
                isDisabled={saving}
              />
              <FieldError id="err-team" message={formTouched.teamId ? formErrors.teamId : ''} />
            </div>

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
                isSearchable
                isClearable
                maxMenuHeight={260}
                options={kegiatanOptions}
                value={kegiatanOptions.find((opt) => opt.value === form.kegiatanId) || null}
                onChange={(opt) =>
                  setForm((prev) => ({
                    ...prev,
                    kegiatanId: opt?.value || '',
                  }))
                }
                onBlur={() => setFormTouched((t) => ({ ...t, kegiatanId: true }))}
                placeholder={form.teamId ? 'Pilih kegiatan...' : 'Pilih tim terlebih dahulu'}
                noOptionsMessage={() =>
                  form.teamId ? 'Tidak ditemukan.' : 'Pilih tim terlebih dahulu'
                }
                isDisabled={!form.teamId || saving}
              />
              <FieldError
                id="err-kegiatan"
                message={formTouched.kegiatanId ? formErrors.kegiatanId : ''}
              />
            </div>

            <div>
              <Label htmlFor="deskripsi">
                Deskripsi Kegiatan <span className="text-red-500">*</span>
              </Label>
              <Textarea
                id="deskripsi"
                value={form.deskripsi}
                onChange={(e) => setForm((prev) => ({ ...prev, deskripsi: e.target.value }))}
                onBlur={() => setFormTouched((t) => ({ ...t, deskripsi: true }))}
                placeholder="Deskripsi kegiatan..."
                disabled={saving}
                required
                aria-invalid={Boolean(formErrors.deskripsi) && Boolean(formTouched.deskripsi)}
                aria-describedby="err-deskripsi"
                className={
                  (formErrors.deskripsi && formTouched.deskripsi
                    ? 'border-red-500 focus:ring-red-500 '
                    : '') + ''
                }
              />
              <FieldError
                id="err-deskripsi"
                message={formTouched.deskripsi ? formErrors.deskripsi : ''}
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
                  min="1"
                  max="6"
                  value={form.minggu}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, minggu: parseInt(e.target.value, 10) }))
                  }
                  disabled={saving}
                  onBlur={() => setFormTouched((t) => ({ ...t, minggu: true }))}
                  aria-invalid={Boolean(formErrors.minggu) && Boolean(formTouched.minggu)}
                  aria-describedby="err-minggu"
                  className={
                    formErrors.minggu && formTouched.minggu
                      ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                      : ''
                  }
                />
                <FieldError id="err-minggu" message={formTouched.minggu ? formErrors.minggu : ''} />
              </div>
              <div>
                <Label htmlFor="bulan">
                  Bulan <span className="text-red-500">*</span>
                </Label>
                <select
                  id="bulan"
                  value={form.bulan}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, bulan: parseInt(e.target.value, 10) }))
                  }
                  disabled={saving}
                  className="form-input"
                  onBlur={() => setFormTouched((t) => ({ ...t, bulan: true }))}
                  aria-invalid={Boolean(formErrors.bulan) && Boolean(formTouched.bulan)}
                  aria-describedby="err-bulan"
                >
                  {months.map((m, i) => (
                    <option key={i + 1} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
                <FieldError id="err-bulan" message={formTouched.bulan ? formErrors.bulan : ''} />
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
                    setForm((prev) => ({ ...prev, tahun: parseInt(e.target.value, 10) }))
                  }
                  disabled={saving}
                  onBlur={() => setFormTouched((t) => ({ ...t, tahun: true }))}
                  aria-invalid={Boolean(formErrors.tahun) && Boolean(formTouched.tahun)}
                  aria-describedby="err-tahun"
                  className={
                    formErrors.tahun && formTouched.tahun
                      ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                      : ''
                  }
                />
                <FieldError id="err-tahun" message={formTouched.tahun ? formErrors.tahun : ''} />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <Button variant="secondary" onClick={handleCancel} disabled={saving}>
                Batal
              </Button>
              <Button onClick={save} loading={saving}>
                Simpan
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
