import { ExternalLink, Minus } from 'lucide-react';
import { useEffect, useState, useCallback, useMemo } from 'react';
import { FaFileExcel } from 'react-icons/fa';

import ExportModal from '../../components/ExportModal';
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
import WeekPicker from '../../components/ui/WeekPicker';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import useLatestRequest from '../../hooks/useLatestRequest';
import apiClient, { isRequestCanceled } from '../../lib/apiClient';
import {
  showSuccess,
  showError,
  showWarning,
  handleAxiosError,
  confirmCancel,
} from '../../utils/alerts';
import confirmAlert from '../../utils/confirmAlert';
import { getWeekOfMonth, getLocalDateInputValue } from '../../utils/dateUtils';
import exportFileName from '../../utils/exportFileName';
import { clampMonthForYear, getFilterYears, getMonthsForYear } from '../../utils/filterOptions';
import formatDate from '../../utils/formatDate';
import { shouldRequireBuktiLink } from '../../utils/reportValidations';
import { ROLES, getUserRoles } from '../../utils/roles';
import { STATUS, formatStatus } from '../../utils/status';
import { useAuth } from '../auth/useAuth';

export default function LaporanHarianPage() {
  const { user } = useAuth();
  const hasUser = Boolean(user);
  const roles = getUserRoles(user);
  const isAdmin = roles.includes(ROLES.ADMIN);
  const isPimpinan = roles.includes(ROLES.PIMPINAN);
  const canFilterTeams = isAdmin || isPimpinan;
  const today = useMemo(() => new Date(), []);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  const [laporan, setLaporan] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [bulan, setBulan] = useState(currentMonth);
  const [tahun, setTahun] = useState(currentYear);
  const [minggu, setMinggu] = useState('');
  const [weekOptions, setWeekOptions] = useState([]);
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [serverTotal, setServerTotal] = useState(0);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [teams, setTeams] = useState([]);
  const [teamFilter, setTeamFilter] = useState('');
  const [form, setForm] = useState({
    id: null,
    tanggal: getLocalDateInputValue(),
    deskripsi: '',
    status: STATUS.BELUM,
    buktiLink: '',
    catatan: '',
  });
  const [formErrors, setFormErrors] = useState({});
  const [formTouched, setFormTouched] = useState({});
  const yearOptions = useMemo(() => getFilterYears(today), [today]);
  const allowedMonths = useMemo(() => getMonthsForYear(tahun, today), [tahun, today]);
  const debouncedQuery = useDebouncedValue(query);
  const { startRequest, isLatestRequest } = useLatestRequest();

  useEffect(() => {
    setBulan((prev) => clampMonthForYear(tahun, prev, today) || '');
  }, [tahun, today]);

  useEffect(() => {
    if (!bulan || !tahun) {
      setWeekOptions([]);
      if (minggu) setMinggu('');
      return;
    }
    const monthIdx = bulan - 1;
    const firstOfMonth = new Date(tahun, monthIdx, 1);
    const monthEnd = new Date(tahun, monthIdx + 1, 0);
    const firstMonday = new Date(firstOfMonth);
    firstMonday.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());
    const opts = [];
    for (let d = new Date(firstMonday); d <= monthEnd; d.setDate(d.getDate() + 7)) {
      opts.push(opts.length + 1);
    }
    setWeekOptions(opts);
    if (minggu && minggu > opts.length) setMinggu('');
  }, [bulan, minggu, tahun]);

  useEffect(() => {
    setCurrentPage(1);
  }, [teamFilter]);

  useEffect(() => {
    if (!canFilterTeams) {
      setTeams([]);
      setTeamFilter('');
      return;
    }

    let cancelled = false;
    const loadTeams = async () => {
      try {
        const res = await apiClient.get('/teams/all');
        if (cancelled) return;
        const list = Array.isArray(res.data)
          ? res.data.filter((team) => team.namaTim !== 'Pimpinan')
          : [];
        setTeams(list);
      } catch (err) {
        if (!cancelled) {
          handleAxiosError(err, 'Gagal mengambil daftar tim');
          setTeams([]);
        }
      }
    };

    loadTeams();
    return () => {
      cancelled = true;
    };
  }, [canFilterTeams]);

  const fetchData = useCallback(async () => {
    const controller = startRequest();
    const { signal } = controller;
    try {
      setLoading(true);
      const params = {};
      if (bulan) params.bulan = bulan;
      if (tahun) params.tahun = tahun;
      if (minggu) params.minggu = minggu;

      let res;
      if (isAdmin || isPimpinan) {
        if (teamFilter) params.teamId = teamFilter;
        params.page = currentPage;
        params.limit = pageSize;
        if (debouncedQuery) params.search = debouncedQuery;
        res = await apiClient.get('/laporan-harian/all', { params, signal });
      } else {
        params.tambahan = true;
        res = await apiClient.get('/laporan-harian/mine/filter', { params, signal });
      }
      if (!isLatestRequest(controller)) return;
      const contentType = res.headers['content-type'];
      if (!contentType || !contentType.includes('application/json')) {
        if (res.status === 401) {
          window.location.href = '/login';
        } else {
          handleAxiosError(new Error(), 'Respon server tidak valid');
        }
        setLaporan([]);
        return;
      }
      const data = Array.isArray(res.data) ? res.data : res.data?.data;
      if (Array.isArray(data)) {
        setLaporan(data);
        if (isAdmin || isPimpinan) {
          setServerTotal(res.data?.meta?.total || 0);
          setServerTotalPages(res.data?.meta?.totalPages || 1);
        }
      } else {
        console.warn('Unexpected payload shape:', data);
        showWarning('Peringatan', 'Format data laporan tidak valid');
        setLaporan([]);
      }
    } catch (err) {
      if (isRequestCanceled(err)) return;
      handleAxiosError(err, 'Gagal mengambil laporan');
    } finally {
      if (isLatestRequest(controller)) setLoading(false);
    }
  }, [
    bulan,
    currentPage,
    debouncedQuery,
    isAdmin,
    isLatestRequest,
    isPimpinan,
    minggu,
    pageSize,
    startRequest,
    tahun,
    teamFilter,
  ]);

  const saveForm = async () => {
    try {
      setSaving(true);
      const errs = {};
      if (!form.tanggal) errs.tanggal = 'Tanggal wajib diisi';
      if (!form.deskripsi || !form.deskripsi.trim()) errs.deskripsi = 'Deskripsi wajib diisi';
      if (!form.status) errs.status = 'Status wajib dipilih';
      if (shouldRequireBuktiLink(form.status) && !form.buktiLink.trim()) {
        errs.buktiLink = 'Link bukti wajib diisi';
      }
      setFormErrors(errs);
      setFormTouched({ tanggal: true, deskripsi: true, status: true, buktiLink: true });
      if (Object.keys(errs).length > 0) return;
      if (form.id) {
        await apiClient.put(`/laporan-harian/${form.id}`, form);
      }
      setShowForm(false);
      fetchData();
      showSuccess('Berhasil', 'Laporan diperbarui');
    } catch (err) {
      handleAxiosError(err, 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const exportExcel = async (params = {}) => {
    try {
      const res = await apiClient.get('/laporan-harian/mine/export', {
        params: { ...params, tambahan: true },
        responseType: 'blob',
      });

      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      const idx = params.bulan ? parseInt(params.bulan, 10) : undefined;
      const name = `${exportFileName('LaporanHarian', idx, params.minggu)}.xlsx`;

      link.setAttribute('download', name);
      document.body.appendChild(link);
      link.click();
      link.remove();
      showSuccess('Berhasil', 'Export berhasil disimpan');
    } catch (err) {
      handleAxiosError(err, 'Gagal mengekspor');
    }
  };

  const openExportModal = () => setShowExport(true);
  const handleExportConfirm = async (params) => {
    const check = {};
    if (params.tanggal) {
      const d = new Date(params.tanggal);
      check.bulan = d.getMonth() + 1;
      check.minggu = getWeekOfMonth(d);
      check.tahun = d.getFullYear();
    } else {
      if (params.bulan) check.bulan = params.bulan;
      if (params.minggu) check.minggu = params.minggu;
      if (params.tahun) check.tahun = params.tahun;
    }
    try {
      const res = await apiClient.get('/laporan-harian/mine/filter', {
        params: { ...check, tambahan: true },
      });
      if (!res.data.length) {
        showError('Gagal', 'Tidak ada data untuk diekspor');
        return;
      }
      const r = await confirmAlert({
        title: 'Apakah Anda ingin mengekspor data ini?',
        icon: 'question',
        confirmButtonText: 'Export',
      });
      if (!r.isConfirmed) return;
      await exportExcel(params);
    } catch (err) {
      handleAxiosError(err, 'Gagal mengekspor');
    } finally {
      setShowExport(false);
    }
  };

  useEffect(() => {
    if (hasUser) fetchData();
  }, [hasUser, fetchData]);

  const filtered = useMemo(() => {
    const lowerQuery = query.trim().toLowerCase();

    const getTeamId = (row) => {
      const ids = [
        row.penugasan?.kegiatan?.team?.id,
        row.penugasan?.tim?.id,
        row.tambahan?.kegiatan?.team?.id,
        row.kegiatan?.team?.id,
        row.tambahan?.teamId,
        row.teamId,
      ];
      const found = ids.find((id) => id !== undefined && id !== null);
      return found != null ? String(found) : '';
    };

    const matches = laporan.filter((row) => {
      if (canFilterTeams && teamFilter) {
        const rowTeamId = getTeamId(row);
        if (!rowTeamId || rowTeamId !== teamFilter) {
          return false;
        }
      }

      if (!lowerQuery) return true;

      const peg = row.pegawai?.nama?.toLowerCase() || '';
      const keg =
        row.penugasan?.kegiatan?.namaKegiatan?.toLowerCase() || row.nama?.toLowerCase() || '';
      const desc = row.deskripsi?.toLowerCase() || '';
      const cat = row.catatan?.toLowerCase() || '';
      const stat = row.status?.toLowerCase() || '';
      const txt = `${peg} ${keg} ${desc} ${cat} ${stat}`;
      return txt.includes(lowerQuery);
    });

    const statusWeight = (status) => {
      if (!status) return 1;
      const normalized = status.toLowerCase();
      return normalized === STATUS.BELUM ? 0 : 1;
    };

    const toDateValue = (val) => {
      const d = val ? new Date(val) : null;
      return d && !Number.isNaN(d) ? d.getTime() : 0;
    };

    return [...matches].sort((a, b) => {
      const swA = statusWeight(a.status);
      const swB = statusWeight(b.status);
      if (swA !== swB) return swA - swB;

      const weekA = Number(a.minggu);
      const weekB = Number(b.minggu);
      if (Number.isFinite(weekA) && Number.isFinite(weekB) && weekA !== weekB) {
        return weekB - weekA;
      }

      const dateDiff = toDateValue(b.tanggal) - toDateValue(a.tanggal);
      if (dateDiff !== 0) return dateDiff;
      return 0;
    });
  }, [laporan, query, teamFilter, canFilterTeams]);

  const normalizeCatatan = useCallback((value) => {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (!trimmed) return '';
    if (/^-+$/.test(trimmed)) return '';
    if (/^[\u2013\u2014]+$/.test(trimmed)) return '';
    return trimmed;
  }, []);

  const hasCatatan = useMemo(() => {
    return filtered.some((row) => Boolean(normalizeCatatan(row.catatan)));
  }, [filtered, normalizeCatatan]);

  const truncateText = useCallback((text, maxLength = 50) => {
    if (!text) return '-';
    return text.length > maxLength ? text.slice(0, maxLength) + '...' : text;
  }, []);

  const resolveProgress = useCallback((row) => {
    if (!row) return null;
    const candidates = [
      row.progressPenugasan,
      row.progressPercent,
      row.progress,
      row.penugasan?.progressPenugasan,
      row.penugasan?.progressPercent,
      row.tambahan?.progressPenugasan,
      row.tambahan?.progressPercent,
    ];

    for (const value of candidates) {
      if (value === undefined || value === null || value === '') continue;
      const numeric = typeof value === 'number' ? value : Number(value);
      if (!Number.isNaN(numeric)) return numeric;
    }
    return null;
  }, []);

  const usesServerPagination = isAdmin || isPimpinan;
  const paginated = usesServerPagination
    ? filtered
    : filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const totalPages = usesServerPagination
    ? serverTotalPages
    : Math.ceil(filtered.length / pageSize) || 1;
  const totalRows = usesServerPagination ? serverTotal : filtered.length;

  const columns = useMemo(() => {
    const base = [
      {
        Header: 'No',
        accessor: (_row, i) => (currentPage - 1) * pageSize + i + 1,
        disableFilters: true,
      },
      {
        Header: 'Jenis',
        accessor: (row) =>
          row.type === 'tambahan' || row.tambahan ? 'Tugas Tambahan' : 'Tugas Mingguan',
        disableFilters: true,
      },
      {
        Header: 'Kegiatan',
        accessor: (row) =>
          row.penugasan?.kegiatan?.namaKegiatan || row.tambahan?.nama || row.nama || '-',
        disableFilters: true,
      },
      {
        Header: 'Tim',
        accessor: (row) =>
          row.penugasan?.kegiatan?.team?.namaTim ||
          row.penugasan?.tim?.namaTim ||
          row.tambahan?.kegiatan?.team?.namaTim ||
          row.kegiatan?.team?.namaTim ||
          '-',
        disableFilters: true,
      },
      ...(isAdmin || isPimpinan
        ? [
            {
              Header: 'Pegawai',
              accessor: (row) => row.pegawai?.nama || '-',
              disableFilters: true,
            },
          ]
        : []),
      {
        Header: 'Tanggal',
        accessor: (row) => formatDate(row.tanggal, '-'),
        disableFilters: true,
      },
      {
        Header: 'Deskripsi',
        accessor: (row) =>
          truncateText(
            row.deskripsi ||
              row.penugasan?.kegiatan?.deskripsi ||
              row.tambahan?.kegiatan?.deskripsi ||
              '-'
          ),
        disableFilters: true,
      },
      {
        Header: 'Capaian',
        accessor: (row) => truncateText(row.capaianKegiatan || '-'),
        disableFilters: true,
      },
      {
        Header: 'Status',
        accessor: 'status',
        Cell: ({ row }) => <StatusBadge status={row.original.status} />,
        disableFilters: true,
      },
      {
        Header: 'Bukti',
        accessor: (row) => row.buktiLink,
        Cell: ({ row }) =>
          row.original.buktiLink ? (
            <a href={row.original.buktiLink} target="_blank" rel="noreferrer">
              <ExternalLink size={16} className="mx-auto text-blue-600 dark:text-blue-400" />
            </a>
          ) : (
            <Minus className="w-4 h-4 mx-auto text-gray-500" />
          ),
        disableFilters: true,
        cellClassName: 'text-center',
      },
      {
        Header: 'Progres Penugasan',
        accessor: (row) => resolveProgress(row),
        Cell: ({ row }) => <ProgressIndicator value={resolveProgress(row.original)} />,
        disableFilters: true,
        cellClassName: 'text-center',
      },
    ];

    if (hasCatatan) {
      base.push({
        Header: 'Catatan',
        accessor: (row) => {
          const normalized = normalizeCatatan(row.catatan);
          if (!normalized) {
            return isAdmin || isPimpinan ? '' : '-';
          }
          return truncateText(normalized);
        },
        disableFilters: true,
      });
    }

    return base;
  }, [
    currentPage,
    pageSize,
    hasCatatan,
    truncateText,
    isAdmin,
    isPimpinan,
    resolveProgress,
    normalizeCatatan,
  ]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-br from-white via-slate-50 to-slate-100 dark:from-slate-900 dark:via-slate-900/70 dark:to-slate-950 shadow-md p-5 space-y-3">
        <div className="space-y-1">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Laporan harian ditarik otomatis dari Tugas Mingguan dan Tugas Tambahan. Gunakan filter
            dan ekspor untuk melihat data yang sudah ada.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between mb-4">
        <div className="w-full md:max-w-sm">
          <SearchInput
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari..."
            ariaLabel="Cari"
          />
        </div>

        <div className="flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3 w-full md:w-auto md:justify-end">
          {canFilterTeams && (
            <select
              value={teamFilter}
              onChange={(e) => {
                setTeamFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="filter-select min-w-[150px] sm:w-auto"
            >
              <option value="">Semua Tim</option>
              {teams.map((team) => (
                <option key={team.id} value={String(team.id)}>
                  {team.namaTim}
                </option>
              ))}
            </select>
          )}
          <MonthYearPicker
            month={bulan}
            year={tahun}
            yearOptions={yearOptions}
            monthOptions={allowedMonths}
            onMonthChange={(val) => {
              setBulan(val);
              setMinggu('');
              setCurrentPage(1);
            }}
            onYearChange={(val) => {
              setTahun(val);
              setMinggu('');
              setCurrentPage(1);
            }}
            yearFirst
            className="w-full md:w-auto"
          />

          <WeekPicker
            value={minggu}
            options={weekOptions}
            onChange={(val) => {
              setMinggu(val);
              setCurrentPage(1);
            }}
          />

          {!isPimpinan && (
            <Button
              onClick={openExportModal}
              variant="success"
              className="w-full sm:w-auto justify-center gap-2 text-sm font-semibold"
            >
              <FaFileExcel size={16} />
              <span className="text-sm font-semibold">.xlsx</span>
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto md:overflow-x-visible min-h-[120px]">
        {loading ? (
          <TableSkeleton cols={columns.length} />
        ) : paginated.length === 0 ? (
          <EmptyState message="Belum ada laporan untuk periode ini" />
        ) : (
          <DataTable
            columns={columns}
            data={paginated}
            showGlobalFilter={false}
            showPagination={false}
            selectable={false}
          />
        )}
        {totalRows > 0 && (
          <div className="flex items-center justify-between mt-2">
            <SelectDataShow
              pageSize={pageSize}
              setPageSize={setPageSize}
              setCurrentPage={setCurrentPage}
              options={[5, 10, 25, 50]}
              className="w-32"
            />
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>

      {showForm && (
        <Modal
          onClose={() => setShowForm(false)}
          titleId="laporan-harian-form-title"
          closeOnOverlayClick={false}
        >
          <h3 id="laporan-harian-form-title" className="text-lg font-semibold">
            Edit Laporan Harian
          </h3>
          <div className="space-y-2">
            <div>
              <Label htmlFor="tanggal">
                Tanggal<span className="text-red-500">*</span>
              </Label>
              <Input
                id="tanggal"
                type="date"
                value={form.tanggal}
                onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                disabled={saving}
                onBlur={() => setFormTouched((t) => ({ ...t, tanggal: true }))}
                aria-invalid={Boolean(formErrors.tanggal) && Boolean(formTouched.tanggal)}
                aria-describedby="err-tanggal"
              />
              <FieldError
                id="err-tanggal"
                message={formTouched.tanggal ? formErrors.tanggal : ''}
              />
            </div>
            <div>
              <Label htmlFor="deskripsi">
                Deskripsi <span className="text-red-500">*</span>
              </Label>
              <textarea
                id="deskripsi"
                value={form.deskripsi}
                onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
                className="form-input"
                disabled={saving}
                onBlur={() => setFormTouched((t) => ({ ...t, deskripsi: true }))}
                aria-invalid={Boolean(formErrors.deskripsi) && Boolean(formTouched.deskripsi)}
                aria-describedby="err-deskripsi"
              />
              <FieldError
                id="err-deskripsi"
                message={formTouched.deskripsi ? formErrors.deskripsi : ''}
              />
            </div>
            <div>
              <Label htmlFor="status">
                Status<span className="text-red-500">*</span>
              </Label>
              <select
                id="status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="form-input"
                disabled={saving}
                onBlur={() => setFormTouched((t) => ({ ...t, status: true }))}
                aria-invalid={Boolean(formErrors.status) && Boolean(formTouched.status)}
                aria-describedby="err-status"
              >
                <option value={STATUS.BELUM}>{formatStatus(STATUS.BELUM)}</option>
                <option value={STATUS.SEDANG_DIKERJAKAN}>
                  {formatStatus(STATUS.SEDANG_DIKERJAKAN)}
                </option>
                <option value={STATUS.SELESAI_DIKERJAKAN}>
                  {formatStatus(STATUS.SELESAI_DIKERJAKAN)}
                </option>
              </select>
              <FieldError id="err-status" message={formTouched.status ? formErrors.status : ''} />
            </div>
            {(form.status === STATUS.SEDANG_DIKERJAKAN ||
              form.status === STATUS.SELESAI_DIKERJAKAN) && (
              <div>
                <Label htmlFor="buktiLink">
                  Link Bukti
                  {shouldRequireBuktiLink(form.status) && <span className="text-red-500">*</span>}
                </Label>
                <Input
                  id="buktiLink"
                  type="text"
                  value={form.buktiLink}
                  onChange={(e) => setForm({ ...form, buktiLink: e.target.value })}
                  required={shouldRequireBuktiLink(form.status)}
                  disabled={saving}
                  onBlur={() => setFormTouched((t) => ({ ...t, buktiLink: true }))}
                  aria-invalid={Boolean(formErrors.buktiLink) && Boolean(formTouched.buktiLink)}
                  aria-describedby="err-bukti"
                />
                <FieldError
                  id="err-bukti"
                  message={formTouched.buktiLink ? formErrors.buktiLink : ''}
                />
              </div>
            )}
            <div>
              <Label htmlFor="catatan">Catatan</Label>
              <textarea
                id="catatan"
                value={form.catatan}
                onChange={(e) => setForm({ ...form, catatan: e.target.value })}
                className="form-input"
                disabled={saving}
              />
            </div>
          </div>
          <div className="flex justify-end space-x-2 pt-2">
            <Button
              variant="secondary"
              onClick={async () => {
                const r = await confirmCancel('Batalkan perubahan?');
                if (r.isConfirmed) setShowForm(false);
              }}
              disabled={saving}
            >
              Batal
            </Button>
            <Button onClick={saveForm} loading={saving}>
              Simpan
            </Button>
          </div>
        </Modal>
      )}

      {showExport && (
        <ExportModal onClose={() => setShowExport(false)} onConfirm={handleExportConfirm} />
      )}
    </div>
  );
}
