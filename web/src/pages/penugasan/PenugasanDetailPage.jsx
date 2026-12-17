import { Pencil, Trash2, Plus, ExternalLink, CheckCircle, RotateCcw } from 'lucide-react';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Select from 'react-select';

import Loading from '../../components/Loading';
import Button from '../../components/ui/Button';
import DataTable from '../../components/ui/DataTable';
import FieldError from '../../components/ui/FieldError';
import Input from '../../components/ui/Input';
import Label from '../../components/ui/Label';
import Modal from '../../components/ui/Modal';
import ProgressIndicator from '../../components/ui/ProgressIndicator';
import StatusBadge from '../../components/ui/StatusBadge';
import Textarea from '../../components/ui/Textarea';
import apiClient from '../../lib/apiClient';
import {
  showSuccess,
  showError,
  showWarning,
  confirmDelete,
  confirmCancel,
  handleAxiosError,
} from '../../utils/alerts';
import confirmAlert from '../../utils/confirmAlert';
import { getLocalDateInputValue, isSameWeek } from '../../utils/dateUtils';
import formatDate from '../../utils/formatDate';
import {
  getLatestProgressBeforeDate,
  getLaporanFormDateValue,
  getReportProgressValue,
} from '../../utils/laporanProgress';
import months from '../../utils/months';
import { shouldRequireBuktiLink } from '../../utils/reportValidations';
import { ROLES, getUserRoles } from '../../utils/roles';
import selectStyles from '../../utils/selectStyles';
import { STATUS, formatStatus, normalizeStatus } from '../../utils/status';
import { useAuth } from '../auth/useAuth';

const makeLaporanFormDefaults = (assignment) => ({
  id: null,
  dateMode: 'single',
  tanggal: getLocalDateInputValue(),
  startDate: getLocalDateInputValue(),
  endDate: getLocalDateInputValue(),
  deskripsi: '',
  capaianKegiatan: '',
  status: STATUS.BELUM,
  catatan: '',
  buktiLink: '',
  progressPercent: assignment?.progressPercent != null ? String(assignment.progressPercent) : '',
});

const getLaporanDraftKey = (form) =>
  form?.id != null && form.id !== undefined ? String(form.id) : 'new';

export default function PenugasanDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const roles = getUserRoles(user);
  const [item, setItem] = useState(null);
  const assignmentTeamId = useMemo(() => {
    if (!item) return null;
    return item.kegiatan?.teamId ?? item.kegiatan?.team?.id ?? item.teamId ?? item.team?.id ?? null;
  }, [item]);
  const isAdmin = roles.includes(ROLES.ADMIN);
  const isKetua = roles.includes(ROLES.KETUA);
  const leaderTeamIds = useMemo(
    () => (Array.isArray(user?.teamsLed) ? user.teamsLed.map(String) : []),
    [user?.teamsLed]
  );
  const membershipTeamIds = useMemo(
    () => (Array.isArray(user?.teamIds) ? user.teamIds.map(String) : []),
    [user?.teamIds]
  );
  const assignmentTeamIdStr = assignmentTeamId != null ? String(assignmentTeamId) : '';
  const activeTeamId = useMemo(() => {
    if (user?.activeTeamId) return String(user.activeTeamId);
    if (user?.primaryTeamId) return String(user.primaryTeamId);
    if (leaderTeamIds.length) return leaderTeamIds[0];
    if (membershipTeamIds.length) return membershipTeamIds[0];
    return '';
  }, [leaderTeamIds, membershipTeamIds, user?.activeTeamId, user?.primaryTeamId]);
  const isAssignedPegawai =
    item?.pegawaiId != null && user?.id != null
      ? String(user.id) === String(item.pegawaiId)
      : false;
  const canManage =
    isAdmin || (isKetua && (!assignmentTeamIdStr || leaderTeamIds.includes(assignmentTeamIdStr)));
  const assignmentStatus = normalizeStatus(item?.status);
  const assignmentCompleted = assignmentStatus === STATUS.SELESAI_DIKERJAKAN;
  const lockedForNonAdmin = assignmentCompleted && !isAdmin;
  const canManageAssignment = canManage && !lockedForNonAdmin;
  const canManageLaporan = (canManage || isAssignedPegawai) && !lockedForNonAdmin;
  const canAddReport = (canManage || isAssignedPegawai) && (!assignmentCompleted || isAdmin);
  const canCancelCompletion = assignmentCompleted && (canManage || isAssignedPegawai);
  const [kegiatan, setKegiatan] = useState([]);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({
    kegiatanId: '',
    pegawaiId: '',
    deskripsi: '',
    minggu: 1,
    bulan: 1,
    tahun: new Date().getFullYear(),
    status: STATUS.BELUM,
    progressPercent: '0',
    progressNote: '',
  });
  const [editing, setEditing] = useState(false);
  const [laporan, setLaporan] = useState(null);
  const laporanSorted = useMemo(() => {
    const arr = Array.isArray(laporan) ? [...laporan] : [];
    return arr.sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
  }, [laporan]);

  const hasVisibleCatatan = useMemo(() => {
    return laporanSorted.some((row) => {
      if (typeof row.catatan !== 'string') return false;
      const note = row.catatan.trim();
      if (!note) return false;
      if (/^-+$/.test(note)) return false;
      if (/^[\u2013\u2014]+$/.test(note)) return false;
      return true;
    });
  }, [laporanSorted]);
  const [showLaporanForm, setShowLaporanForm] = useState(false);
  const [laporanForm, setLaporanFormState] = useState(() => makeLaporanFormDefaults(null));
  const [laporanDrafts, setLaporanDrafts] = useState({});
  const setLaporanForm = useCallback((updater) => {
    setLaporanFormState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const key = getLaporanDraftKey(next);
      setLaporanDrafts((drafts) => ({ ...drafts, [key]: next }));
      return next;
    });
  }, []);
  const [laporanErrors, setLaporanErrors] = useState({});
  const [laporanTouched, setLaporanTouched] = useState({});
  const [saving, setSaving] = useState(false);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [markingComplete, setMarkingComplete] = useState(false);
  const [cancellingComplete, setCancellingComplete] = useState(false);
  const [deletingAssignment, setDeletingAssignment] = useState(false);
  const [deletingLaporanId, setDeletingLaporanId] = useState(null);

  const normalizeLaporanResponse = useCallback((raw) => {
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.data)) return raw.data;
    return [];
  }, []);

  const progressPercentValue =
    item?.progressPercent != null && !Number.isNaN(Number(item.progressPercent))
      ? Math.min(100, Math.max(0, Math.round(Number(item.progressPercent))))
      : 0;
  const progressNoteDisplay = item?.progressNote?.trim() || '';

  const closeLaporanForm = useCallback(() => {
    setShowLaporanForm(false);
  }, []);

  const dateRef = useRef(null);

  const validateLaporan = useCallback((f) => {
    const errs = {};
    if (!f.deskripsi || !f.deskripsi.trim()) errs.deskripsi = 'Deskripsi wajib diisi';
    if (!f.capaianKegiatan || !f.capaianKegiatan.trim())
      errs.capaianKegiatan = 'Capaian kegiatan wajib diisi';
    if (f.id || f.dateMode === 'single') {
      if (!f.tanggal) errs.tanggal = 'Tanggal wajib diisi';
    } else {
      if (!f.startDate) errs.startDate = 'Tanggal mulai wajib diisi';
      if (!f.endDate) errs.endDate = 'Tanggal selesai wajib diisi';
      if (f.startDate && f.endDate) {
        const start = new Date(f.startDate);
        const end = new Date(f.endDate);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
          errs.endDate = 'Rentang tanggal tidak valid';
        } else {
          if (end.getTime() < start.getTime()) errs.endDate = 'Tanggal selesai lebih awal';
          const span = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
          if (span > 7) errs.endDate = 'Rentang maksimal 7 hari';
          if (!isSameWeek(start, end)) errs.endDate = 'Rentang harus dalam minggu yang sama';
        }
      }
    }
    if (!f.status) errs.status = 'Status wajib dipilih';
    if (shouldRequireBuktiLink(f.status)) {
      const v = typeof f.buktiLink === 'string' ? f.buktiLink.trim() : '';
      if (!v) errs.buktiLink = 'Link bukti wajib diisi';
    }
    if (f.progressPercent !== '' && f.progressPercent !== null && f.progressPercent !== undefined) {
      const num = Number(f.progressPercent);
      if (Number.isNaN(num) || num < 0 || num > 100) {
        errs.progressPercent = 'Progres harus 0–100';
      }
    }
    return errs;
  }, []);

  const fetchDetail = useCallback(async () => {
    try {
      const res = await apiClient.get(`/penugasan/${id}`);
      const normalized = {
        ...res.data,
        kegiatanId: String(res.data.kegiatanId),
        pegawaiId: String(res.data.pegawaiId),
        bulan: parseInt(res.data.bulan, 10) || 1,
        progressPercent:
          typeof res.data.progressPercent === 'number'
            ? res.data.progressPercent
            : Number(res.data.progressPercent) || 0,
        progressNote: res.data.progressNote || '',
      };
      setItem(normalized);
      setForm({
        kegiatanId: normalized.kegiatanId,
        pegawaiId: normalized.pegawaiId,
        deskripsi: res.data.deskripsi || '',
        minggu: res.data.minggu,
        bulan: normalized.bulan,
        tahun: res.data.tahun,
        status: res.data.status,
        progressPercent: String(normalized.progressPercent ?? 0),
        progressNote: normalized.progressNote || '',
      });
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil data');
    }
  }, [id]);

  const fetchLaporan = useCallback(async () => {
    try {
      const response = await apiClient.get(`/laporan-harian/penugasan/${id}`);
      setLaporan(normalizeLaporanResponse(response.data));
    } catch (err) {
      console.error('Failed to fetch laporan penugasan', err?.response?.data || err);
      setLaporan([]);
    }
  }, [id, normalizeLaporanResponse]);

  const fetchUsers = useCallback(async () => {
    if (!canManage) {
      if (user) setUsers([user]);
      return;
    }
    try {
      const pageSize = 1000;
      let page = 1;
      let lastPage = 1;
      let all = [];
      do {
        const res = await apiClient.get('/users', { params: { page, pageSize } });
        const data = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.data)
            ? res.data.data
            : [];
        all = all.concat(data);
        lastPage =
          res.data?.lastPage ||
          res.data?.totalPages ||
          res.data?.meta?.totalPages ||
          res.data?.meta?.lastPage ||
          1;
        page += 1;
      } while (page <= lastPage);
      const sorted = all.sort((a, b) => a.nama.localeCompare(b.nama));
      setUsers(sorted);
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil pengguna');
    }
  }, [canManage, user]);

  useEffect(() => {
    fetchDetail();
    fetchLaporan();
    fetchUsers();
  }, [fetchDetail, fetchLaporan, fetchUsers]);

  useEffect(() => {
    if (!canManage) return;
    const fetchKegiatan = async () => {
      try {
        let url = '/master-kegiatan?limit=1000';
        if (!isAdmin) {
          const teamId = assignmentTeamIdStr || activeTeamId;
          if (!teamId) {
            setKegiatan([]);
            return;
          }
          url = `/master-kegiatan?team=${teamId}&limit=1000`;
        }
        const r = await apiClient.get(url);
        const kData = r.data.data || r.data;
        const sorted = [...kData].sort((a, b) => a.namaKegiatan.localeCompare(b.namaKegiatan));
        setKegiatan(sorted);
      } catch (err) {
        console.error('Failed to fetch kegiatan list', err);
      }
    };
    fetchKegiatan();
  }, [assignmentTeamId, assignmentTeamIdStr, activeTeamId, canManage, isAdmin, user]);

  const save = async () => {
    if (savingAssignment) return;
    setSavingAssignment(true);
    try {
      const progressInput =
        form.progressPercent === '' ||
        form.progressPercent === null ||
        form.progressPercent === undefined
          ? undefined
          : Number(form.progressPercent);
      if (
        progressInput !== undefined &&
        (Number.isNaN(progressInput) || progressInput < 0 || progressInput > 100)
      ) {
        showWarning('Lengkapi data', 'Progres penugasan harus berada di antara 0 hingga 100%');
        return;
      }

      const sanitizedProgress =
        progressInput !== undefined
          ? Math.min(100, Math.max(0, Math.round(progressInput)))
          : undefined;

      const payload = {
        kegiatanId: form.kegiatanId,
        pegawaiId: form.pegawaiId,
        deskripsi: form.deskripsi,
        minggu: form.minggu,
        bulan: form.bulan,
        tahun: form.tahun,
        status: form.status,
        progressNote: form.progressNote ?? '',
      };

      if (sanitizedProgress !== undefined) {
        payload.progressPercent = sanitizedProgress;
      }

      await apiClient.put(`/penugasan/${id}`, payload);
      showSuccess('Berhasil', 'Penugasan diperbarui');
      setForm((prev) => ({
        ...prev,
        progressPercent:
          sanitizedProgress !== undefined ? String(sanitizedProgress) : prev.progressPercent,
        progressNote: form.progressNote ?? '',
      }));
      setEditing(false);
      setTimeout(() => {
        fetchDetail();
      }, 200);
    } catch (err) {
      handleAxiosError(err, 'Gagal memperbarui');
    } finally {
      setSavingAssignment(false);
    }
  };

  const markAssignmentComplete = async () => {
    if (markingComplete) return;
    if (laporan == null) {
      showWarning(
        'Memuat laporan',
        'Tunggu hingga data laporan selesai dimuat sebelum menandai tugas selesai.'
      );
      return;
    }

    if (laporan.length === 0) {
      showWarning(
        'Tidak dapat menandai selesai',
        'Tidak dapat menandai selesai tanpa laporan harian'
      );
      return;
    }
    const isDark =
      typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const theme = isDark
      ? { text: '#e5e7eb', boxBg: '#111827', boxBorder: '#374151', accent: '#22c55e' }
      : { text: '#374151', boxBg: '#f9fafb', boxBorder: '#e5e7eb', accent: '#16a34a' };
    const htmlConfirmDone = `
      <div style="text-align:left; font-size:0.95rem; line-height:1.6; color:${theme.text};">
        <p style="margin:0 0 0.75rem 0;">Apakah Anda yakin ingin menandai <strong>penugasan ini</strong> sebagai selesai?</p>
              <div style="background:${theme.boxBg}; border:1px solid ${theme.boxBorder}; border-radius:8px; padding:0.75rem 1rem; margin-top:0.75rem;">
                Jika <strong>"Ya"</strong>, status penugasan akan berubah menjadi 
                <strong style="color:${theme.accent};">Selesai (100%)</strong> dan Anda tidak dapat menambahkan laporan baru setelahnya.<br>
                Jika <strong>"Belum"</strong>, lengkapi terlebih dahulu laporan dan progres penugasan sebelum menandainya selesai.
              </div>
      </div>
    `;
    const confirmation = await confirmAlert({
      title: 'Konfirmasi Penyelesaian',
      html: htmlConfirmDone,
      icon: 'warning',
      confirmButtonText: ' Ya, tandai selesai',
      cancelButtonText: 'Belum',
      showCancelButton: true,
      reverseButtons: false,
      focusCancel: true,
    });

    if (!confirmation.isConfirmed) return;
    try {
      setMarkingComplete(true);
      const progressNoteValue =
        form.progressNote && form.progressNote.length
          ? form.progressNote
          : item?.progressNote || '';
      const payload = {
        kegiatanId: form.kegiatanId,
        pegawaiId: form.pegawaiId,
        deskripsi: form.deskripsi,
        minggu: form.minggu,
        bulan: form.bulan,
        tahun: form.tahun,
        status: STATUS.SELESAI_DIKERJAKAN,
        progressPercent: 100,
        progressNote: progressNoteValue,
      };

      await apiClient.put(`/penugasan/${id}`, payload);
      showSuccess('Berhasil', 'Penugasan ditandai selesai');
      setForm((prev) => ({
        ...prev,
        status: STATUS.SELESAI_DIKERJAKAN,
        progressPercent: '100',
        progressNote: progressNoteValue,
      }));
      setItem((prev) =>
        prev
          ? {
              ...prev,
              status: STATUS.SELESAI_DIKERJAKAN,
              progressPercent: 100,
              progressNote: progressNoteValue,
            }
          : prev
      );
      await Promise.all([fetchDetail(), fetchLaporan()]);
    } catch (err) {
      handleAxiosError(err, 'Gagal menandai penugasan selesai');
    } finally {
      setMarkingComplete(false);
    }
  };

  const cancelAssignmentCompletion = async () => {
    if (!item || cancellingComplete) return;
    setCancellingComplete(true);

    const isDark =
      typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const theme = isDark
      ? { text: '#e5e7eb', boxBg: '#111827', boxBorder: '#374151', accent: '#f97316' }
      : { text: '#374151', boxBg: '#f9fafb', boxBorder: '#e5e7eb', accent: '#d97706' };
    const htmlCancel = `
      <div style="text-align:left; font-size:0.95rem; line-height:1.6; color:${theme.text};">
        <p style="margin:0 0 0.75rem 0;">Apakah Anda ingin membatalkan status selesai untuk <strong>penugasan ini</strong>?</p>
        <div style="background:${theme.boxBg}; border:1px solid ${theme.boxBorder}; border-radius:8px; padding:0.75rem 1rem; margin-top:0.75rem;">
          Jika <strong>"Ya"</strong>, status penugasan akan berubah menjadi
          <strong style="color:${theme.accent};">Sedang Dikerjakan</strong> dan Anda dapat kembali melakukan perubahan, menambah, atau mengedit laporan.<br>
          Jika <strong>"Tidak"</strong>, penugasan tetap dalam keadaan selesai.
        </div>
      </div>
    `;

    const confirmation = await confirmAlert({
      title: 'Batalkan status selesai?',
      html: htmlCancel,
      icon: 'warning',
      confirmButtonText: 'Ya, batalkan selesai',
      cancelButtonText: 'Tidak',
      showCancelButton: true,
      focusCancel: true,
      reverseButtons: false,
    });

    if (!confirmation.isConfirmed) {
      setCancellingComplete(false);
      return;
    }

    let progressValue;
    if (
      item.progressPercent !== '' &&
      item.progressPercent !== null &&
      item.progressPercent !== undefined
    ) {
      const numericProgress = Number(item.progressPercent);
      if (!Number.isNaN(numericProgress)) {
        progressValue = Math.min(100, Math.max(0, Math.round(numericProgress)));
        if (progressValue >= 100) {
          progressValue = 99;
        }
      }
    }

    try {
      const payload = {
        kegiatanId: item.kegiatanId,
        pegawaiId: item.pegawaiId,
        deskripsi: item.deskripsi,
        minggu: item.minggu,
        bulan: item.bulan,
        tahun: item.tahun,
        status: STATUS.SEDANG_DIKERJAKAN,
        progressNote: item.progressNote || '',
      };
      if (progressValue !== undefined) {
        payload.progressPercent = progressValue;
      }

      await apiClient.put(`/penugasan/${id}`, payload);
      showSuccess('Berhasil', 'Penugasan dikembalikan ke status sedang dikerjakan.');
      setForm((prev) => ({
        ...prev,
        status: STATUS.SEDANG_DIKERJAKAN,
        progressPercent: progressValue !== undefined ? String(progressValue) : prev.progressPercent,
        progressNote: item.progressNote || '',
      }));
      setItem((prev) =>
        prev
          ? {
              ...prev,
              status: STATUS.SEDANG_DIKERJAKAN,
              progressPercent: progressValue !== undefined ? progressValue : prev.progressPercent,
              progressNote: item.progressNote || prev.progressNote || '',
            }
          : prev
      );
      await Promise.all([fetchDetail(), fetchLaporan()]);
    } catch (err) {
      handleAxiosError(err, 'Gagal membatalkan status selesai');
    } finally {
      setCancellingComplete(false);
    }
  };

  const openLaporan = () => {
    const key = 'new';
    let base = makeLaporanFormDefaults(item);
    if (laporanDrafts[key]) {
      base = { ...laporanDrafts[key] };
    }
    setLaporanDrafts((drafts) => ({ ...drafts, [key]: base }));
    setLaporanFormState(base);
    setSaving(false);
    setShowLaporanForm(true);
    setLaporanErrors({});
    setLaporanTouched({});
  };

  const saveLaporan = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const errs = validateLaporan(laporanForm);
      setLaporanErrors(errs);
      setLaporanTouched({
        deskripsi: true,
        capaianKegiatan: true,
        tanggal: laporanForm.dateMode === 'single' || laporanForm.id ? true : false,
        startDate: laporanForm.dateMode === 'range' ? true : false,
        endDate: laporanForm.dateMode === 'range' ? true : false,
        status: true,
        buktiLink: true,
        progressPercent: true,
      });
      if (Object.keys(errs).length > 0) {
        const order = [
          ['deskripsi', 'laporanDeskripsi'],
          ['capaianKegiatan', 'capaianKegiatan'],
          ['tanggal', 'laporanTanggal'],
          ['startDate', 'laporanStartDate'],
          ['endDate', 'laporanEndDate'],
          ['status', 'laporanStatus'],
          ['buktiLink', 'buktiLink'],
          ['progressPercent', 'laporanProgress'],
        ];
        for (const [key, id] of order) {
          if (errs[key]) {
            const el = document.getElementById(id);
            el?.focus?.();
            break;
          }
        }
        return;
      }
      if (laporanForm.deskripsi.trim() === '') {
        showWarning('Lengkapi data', 'Deskripsi Kegiatan wajib diisi');
        return;
      }
      if (laporanForm.capaianKegiatan.trim() === '') {
        showWarning('Lengkapi data', 'Capaian Kegiatan wajib diisi');
        return;
      }
      if (
        shouldRequireBuktiLink(laporanForm.status) &&
        !(typeof laporanForm.buktiLink === 'string' ? laporanForm.buktiLink : '').trim()
      ) {
        showWarning('Lengkapi data', 'Link bukti wajib diisi');
        return;
      }

      const progressInput =
        laporanForm.progressPercent === '' ||
        laporanForm.progressPercent === null ||
        laporanForm.progressPercent === undefined
          ? undefined
          : Number(laporanForm.progressPercent);
      if (
        progressInput !== undefined &&
        (Number.isNaN(progressInput) || progressInput < 0 || progressInput > 100)
      ) {
        showWarning('Lengkapi data', 'Progres penugasan harus berada di antara 0 hingga 100%');
        return;
      }

      const normalizedProgress =
        progressInput !== undefined
          ? Math.min(100, Math.max(0, Math.round(progressInput)))
          : undefined;

      const { id: laporanId, progressPercent: _progress } = laporanForm;
      void _progress;

      if (normalizedProgress !== undefined) {
        const previousProgress = getLatestProgressBeforeDate(
          Array.isArray(laporan) ? laporan : [],
          getLaporanFormDateValue(laporanForm),
          laporanId
        );
        if (
          previousProgress != null &&
          Number.isFinite(previousProgress) &&
          normalizedProgress < previousProgress
        ) {
          const formattedPrev = Number(previousProgress).toLocaleString('id-ID', {
            maximumFractionDigits: 2,
          });
          showWarning(
            'Progres tidak valid',
            `Progres penugasan tidak boleh mundur. Laporan sebelumnya sudah mencapai ${formattedPrev}%.`
          );
          return;
        }
      }

      if (laporanForm.status === STATUS.SELESAI_DIKERJAKAN && normalizedProgress === undefined) {
        showWarning('Perbarui progres', 'Isi progres penugasan sebelum menyimpan laporan selesai.');
        return;
      }

      if (laporanId) {
        const payload = {
          status: laporanForm.status,
          deskripsi: laporanForm.deskripsi,
          capaianKegiatan: laporanForm.capaianKegiatan,
          buktiLink: laporanForm.buktiLink || '',
          catatan: laporanForm.catatan || '',
          ...(laporanForm.dateMode === 'range'
            ? { startDate: laporanForm.startDate, endDate: laporanForm.endDate }
            : { tanggal: laporanForm.tanggal }),
        };
        if (normalizedProgress !== undefined) {
          payload.progressPercent = normalizedProgress;
        }
        await apiClient.put(`/laporan-harian/${laporanId}`, payload);
      } else {
        const payload = {
          assignmentType: 'weekly',
          dateMode: laporanForm.dateMode || 'single',
          penugasanId: id,
          status: laporanForm.status,
          deskripsi: laporanForm.deskripsi,
          capaianKegiatan: laporanForm.capaianKegiatan,
          pegawaiId: item.pegawaiId,
        };
        if (laporanForm.dateMode === 'range') {
          payload.startDate = laporanForm.startDate;
          payload.endDate = laporanForm.endDate;
        } else {
          payload.date = laporanForm.tanggal;
        }
        if (laporanForm.buktiLink) payload.buktiLink = laporanForm.buktiLink;
        if (laporanForm.catatan) payload.catatan = laporanForm.catatan;
        if (normalizedProgress !== undefined) {
          payload.progressPercent = normalizedProgress;
        } else if (laporanForm.status === STATUS.SELESAI_DIKERJAKAN) {
          payload.progressPercent = 100;
        }
        await apiClient.post('/laporan-harian/batch', payload);
      }

      showSuccess('Berhasil', 'Laporan disimpan');
      const draftKey = laporanId != null ? String(laporanId) : 'new';
      setLaporanDrafts((drafts) => {
        const next = { ...drafts };
        delete next[draftKey];
        return next;
      });
      setLaporanFormState(makeLaporanFormDefaults(item));
      setShowLaporanForm(false);

      setTimeout(() => {
        fetchLaporan();
        fetchDetail();
      }, 200);
    } catch (err) {
      console.error('Failed to save report', err?.response?.data || err);
      if (err?.response?.status >= 500) {
        console.error(err.response);
      }
      handleAxiosError(err, 'Gagal menyimpan laporan');
    } finally {
      setSaving(false);
    }
  };

  const editLaporan = useCallback(
    (lap) => {
      const key = String(lap.id);
      let base = {
        id: lap.id,
        dateMode: 'single',
        tanggal: lap.tanggal.slice(0, 10),
        startDate: lap.tanggal.slice(0, 10),
        endDate: lap.tanggal.slice(0, 10),
        deskripsi: lap.deskripsi || '',
        capaianKegiatan: lap.capaianKegiatan || '',
        status: lap.status,
        catatan: lap.catatan ?? '',
        buktiLink: lap.status === STATUS.SELESAI_DIKERJAKAN ? (lap.buktiLink ?? '') : '',
        progressPercent: item?.progressPercent != null ? String(item.progressPercent) : '',
      };
      if (laporanDrafts[key]) {
        base = { ...laporanDrafts[key] };
      }
      setLaporanDrafts((drafts) => ({ ...drafts, [key]: base }));
      setLaporanFormState(base);
      setShowLaporanForm(true);
      setLaporanErrors({});
      setLaporanTouched({});
      setSaving(false);
    },
    [item, laporanDrafts]
  );

  const deleteLaporan = useCallback(
    async (laporanId) => {
      const r = await confirmDelete('Hapus laporan ini?');
      if (!r.isConfirmed) return;
      try {
        setDeletingLaporanId(laporanId);
        await apiClient.delete(`/laporan-harian/${laporanId}`);
        setLaporan((prev) =>
          Array.isArray(prev) ? prev.filter((row) => row.id !== laporanId) : prev
        );
        setTimeout(() => {
          fetchLaporan();
          fetchDetail();
        }, 250);
        showSuccess('Dihapus', 'Laporan dihapus');
      } catch (err) {
        handleAxiosError(err, 'Gagal menghapus laporan');
      } finally {
        setDeletingLaporanId(null);
      }
    },
    [fetchDetail, fetchLaporan]
  );

  const resolveProgressValue = useCallback((row) => getReportProgressValue(row), []);

  const columns = useMemo(() => {
    const formatCatatan = (value) => {
      if (typeof value !== 'string') return '-';
      const trimmed = value.trim();
      if (!trimmed || /^-+$/.test(trimmed) || /^[\u2013\u2014]+$/.test(trimmed)) return '-';
      return trimmed;
    };

    const cols = [
      {
        Header: 'No',
        accessor: (_row, i) => i + 1,
        disableFilters: true,
      },
      {
        Header: 'Deskripsi',
        accessor: 'deskripsi',
        disableFilters: true,
      },
      {
        Header: 'Capaian',
        accessor: 'capaianKegiatan',
        disableFilters: true,
      },
      {
        Header: 'Tanggal',
        accessor: (row) => formatDate(row.tanggal),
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
        accessor: 'buktiLink',
        Cell: ({ row }) =>
          row.original.buktiLink ? (
            <a
              href={row.original.buktiLink}
              target="_blank"
              rel="noreferrer"
              aria-label="Lihat bukti dukung"
            >
              <ExternalLink
                size={16}
                className="mx-auto text-blue-600 dark:text-blue-400 hover:scale-110 transition-transform"
              />
            </a>
          ) : (
            '-'
          ),
        disableFilters: true,
      },
      {
        Header: 'Progres Penugasan',
        accessor: (row) => resolveProgressValue(row),
        Cell: ({ row }) => <ProgressIndicator value={resolveProgressValue(row.original)} />,
        disableFilters: true,
      },
    ];

    if (hasVisibleCatatan) {
      cols.push({
        Header: 'Catatan',
        accessor: (row) => formatCatatan(row.catatan),
        disableFilters: true,
      });
    }

    if (canManageLaporan) {
      cols.push({
        Header: 'Aksi',
        accessor: 'id',
        Cell: ({ row }) => (
          <div className="space-x-2">
            <Button
              onClick={() => editLaporan(row.original)}
              variant="warning"
              icon
              aria-label="Edit laporan"
            >
              <Pencil size={14} />
            </Button>
            <Button
              onClick={() => deleteLaporan(row.original.id)}
              variant="danger"
              icon
              aria-label="Hapus laporan"
              loading={deletingLaporanId === row.original.id}
            >
              <Trash2 size={14} />
            </Button>
          </div>
        ),
        disableFilters: true,
      });
    }
    return cols;
  }, [
    editLaporan,
    deleteLaporan,
    canManageLaporan,
    hasVisibleCatatan,
    resolveProgressValue,
    deletingLaporanId,
  ]);

  const remove = async () => {
    if (deletingAssignment) return;
    const r = await confirmDelete('Hapus penugasan ini?');
    if (!r.isConfirmed) return;
    try {
      setDeletingAssignment(true);
      await apiClient.delete(`/penugasan/${id}`, { suppressToast: true });
      navigate('/tugas-mingguan', {
        state: { success: 'Penugasan dihapus' },
      });
    } catch (err) {
      if (err?.response?.status === 403) {
        showError('Tidak diizinkan', 'Hanya admin atau ketua tim yang dapat menghapus penugasan.');
      } else {
        handleAxiosError(err, 'Gagal menghapus penugasan');
      }
    } finally {
      setDeletingAssignment(false);
    }
  };

  if (!item) {
    return <Loading fullScreen />;
  }

  return (
    <div className="p-3 space-y-4">
      <div className="flex justify-between items-center gap-2 flex-wrap">
        <h2 className="text-xl font-semibold">Detail Penugasan</h2>
        <div className="flex items-center gap-2 flex-wrap">
          {canCancelCompletion && !editing && (
            <Button
              onClick={cancelAssignmentCompletion}
              variant="warning"
              className="flex items-center gap-2"
              aria-label="Batalkan status selesai"
              loading={cancellingComplete}
            >
              <RotateCcw size={16} />
              <span className="hidden sm:inline">Batalkan Selesai</span>
            </Button>
          )}
          {!assignmentCompleted && canManageLaporan && !editing && (
            <Button
              onClick={markAssignmentComplete}
              className="flex items-center gap-2"
              aria-label="Tandai penugasan selesai"
              loading={markingComplete}
            >
              <CheckCircle size={16} />
              <span className="hidden sm:inline">Tandai Selesai</span>
            </Button>
          )}
          {canManageAssignment && !editing && (
            <div className="flex items-center gap-2">
              <Button onClick={() => setEditing(true)} variant="warning" icon aria-label="Edit">
                <Pencil size={16} />
              </Button>
              <Button
                onClick={remove}
                variant="danger"
                icon
                aria-label="Hapus"
                loading={deletingAssignment}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          )}
        </div>
      </div>
      {!editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 lg:gap-4 bg-white dark:bg-gray-800 p-3 sm:p-4 rounded-lg shadow">
          <div>
            <div className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-gray-400"
              >
                <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
                <path d="M16 4h1a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h1"></path>
                <line x1="9" y1="12" x2="15" y2="12"></line>
                <line x1="9" y1="16" x2="15" y2="16"></line>
              </svg>
              Kegiatan
            </div>
            <div className="font-medium">{item.kegiatan?.namaKegiatan}</div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <div className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-gray-400"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
              </svg>
              Deskripsi Penugasan
            </div>
            <div className="font-medium">{item.deskripsi || '-'}</div>
          </div>

          <div>
            <div className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-gray-400"
              >
                <path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              Tim
            </div>
            <div className="font-medium">{item.kegiatan?.team?.namaTim}</div>
          </div>

          <div>
            <div className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-gray-400"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              Pegawai
            </div>
            <div className="font-medium">{item.pegawai?.nama}</div>
          </div>

          <div>
            <div className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-gray-400"
              >
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              Waktu
            </div>
            <div className="font-medium">{`Minggu ${item.minggu} • ${
              months[item.bulan - 1]
            } ${item.tahun}`}</div>
          </div>

          <div>
            <div className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="12"
                height="12"
                fill="currentColor"
                className="text-gray-400"
              >
                <circle cx="12" cy="12" r="5" />
              </svg>
              Status
            </div>
            <div className="font-medium">
              <StatusBadge status={item.status} />
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <div className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-gray-400"
              >
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M12 6v6l3 3"></path>
              </svg>
              Progres Penugasan
            </div>
            <div className="mt-1 space-y-2">
              <ProgressIndicator value={progressPercentValue} />
              {progressNoteDisplay ? (
                <div className="text-sm text-gray-600 dark:text-gray-300">
                  {progressNoteDisplay}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2 bg-white dark:bg-gray-800 p-4 rounded-lg shadow">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
              Edit Penugasan
            </h2>
            <p className="text-xs text-red-600 dark:text-red-500">* Wajib diisi</p>
          </div>
          <div>
            <Label htmlFor="kegiatan">
              Kegiatan <span className="text-red-500">*</span>
            </Label>
            <Select
              inputId="kegiatan"
              classNamePrefix="react-select"
              styles={selectStyles}
              menuPortalTarget={document.body}
              menuPosition="fixed"
              menuPlacement="auto"
              maxMenuHeight={260}
              options={kegiatan.map((k) => ({
                value: String(k.id),
                label: k.namaKegiatan,
              }))}
              value={
                form.kegiatanId
                  ? {
                      value: form.kegiatanId,
                      label:
                        kegiatan.find((k) => String(k.id) === String(form.kegiatanId))
                          ?.namaKegiatan || '',
                    }
                  : null
              }
              onChange={(o) =>
                setForm({
                  ...form,
                  kegiatanId: o ? o.value : '',
                })
              }
              isSearchable
            />
          </div>
          <div>
            <Label htmlFor="pegawai">
              Pegawai <span className="text-red-500">*</span>
            </Label>
            <Select
              inputId="pegawai"
              classNamePrefix="react-select"
              styles={selectStyles}
              menuPortalTarget={document.body}
              menuPosition="fixed"
              menuPlacement="auto"
              maxMenuHeight={260}
              options={users
                .filter((u) => {
                  const memberRoles = getUserRoles(u);
                  return !memberRoles.some(
                    (role) => role === ROLES.ADMIN || role === ROLES.PIMPINAN
                  );
                })
                .map((u) => ({ value: String(u.id), label: u.nama }))}
              value={
                form.pegawaiId
                  ? {
                      value: form.pegawaiId,
                      label: users.find((u) => String(u.id) === String(form.pegawaiId))?.nama || '',
                    }
                  : null
              }
              onChange={(o) =>
                setForm({
                  ...form,
                  pegawaiId: o ? o.value : '',
                })
              }
              isSearchable
            />
          </div>
          <div>
            <Label htmlFor="deskripsi">Deskripsi Penugasan</Label>
            <textarea
              id="deskripsi"
              value={form.deskripsi}
              onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
              className="form-input"
            />
          </div>
          <div>
            <Label htmlFor="statusEdit">Status Penugasan</Label>
            <select
              id="statusEdit"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="form-input"
            >
              {Object.values(STATUS).map((statusValue) => (
                <option key={statusValue} value={statusValue}>
                  {formatStatus(statusValue)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="progressPercentEdit">Progres Penugasan (%)</Label>
            <Input
              id="progressPercentEdit"
              type="number"
              min="0"
              max="100"
              value={form.progressPercent}
              onChange={(e) => {
                const value = e.target.value;
                if (value === '') {
                  setForm({ ...form, progressPercent: '' });
                  return;
                }
                const num = Number(value);
                if (Number.isNaN(num)) return;
                const clamped = Math.min(100, Math.max(0, num));
                setForm({ ...form, progressPercent: String(clamped) });
              }}
              className="w-full border rounded px-3 py-2 bg-white dark:bg-gray-700 dark:text-white"
            />
          </div>
          <div>
            <Label htmlFor="progressNoteEdit">Catatan Progres</Label>
            <Textarea
              id="progressNoteEdit"
              value={form.progressNote}
              onChange={(e) => setForm({ ...form, progressNote: e.target.value })}
              placeholder="Ringkas progres terbaru"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label htmlFor="minggu">
                Minggu <span className="text-red-500">*</span>
              </Label>
              <Input
                id="minggu"
                type="number"
                value={form.minggu}
                min="1"
                max="5"
                onChange={(e) => setForm({ ...form, minggu: parseInt(e.target.value, 10) })}
                className="w-full border rounded px-3 py-2 bg-white dark:bg-gray-700 dark:text-white"
              />
            </div>
            <div>
              <Label htmlFor="bulan">
                Bulan <span className="text-red-500">*</span>
              </Label>
              <select
                id="bulan"
                value={form.bulan}
                onChange={(e) => setForm({ ...form, bulan: parseInt(e.target.value, 10) })}
                className="form-input"
              >
                {months.map((m, i) => (
                  <option key={i + 1} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="tahun">
                Tahun <span className="text-red-500">*</span>
              </Label>
              <Input
                id="tahun"
                type="number"
                value={form.tahun}
                onChange={(e) => setForm({ ...form, tahun: parseInt(e.target.value, 10) })}
                className="w-full border rounded px-3 py-2 bg-white dark:bg-gray-700 dark:text-white"
              />
            </div>
          </div>
          <div className="flex justify-end space-x-2 pt-2">
            <Button
              variant="secondary"
              onClick={async () => {
                const r = await confirmCancel('Batalkan perubahan?');
                if (r.isConfirmed) {
                  setForm({
                    kegiatanId: item.kegiatanId,
                    pegawaiId: item.pegawaiId,
                    deskripsi: item.deskripsi || '',
                    minggu: item.minggu,
                    bulan: item.bulan,
                    tahun: item.tahun,
                    status: item.status,
                    progressPercent: String(item.progressPercent ?? 0),
                    progressNote: item.progressNote || '',
                  });
                  setEditing(false);
                }
              }}
            >
              Batal
            </Button>
            <Button onClick={save} loading={savingAssignment}>
              Simpan
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-4 bg-white dark:bg-gray-800 p-6 rounded-xl shadow-md">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">Laporan Harian</h3>
          {canAddReport && (
            <Button
              onClick={openLaporan}
              className="flex items-center gap-2 px-3 py-2 sm:px-4"
              aria-label="Tambah Laporan"
            >
              <Plus size={18} />
              <span className="hidden sm:inline">Tambah Laporan</span>
            </Button>
          )}
        </div>

        <div>
          <DataTable
            columns={columns}
            data={laporanSorted}
            showGlobalFilter={false}
            showPagination={true}
            initialPageSize={5}
            selectable={false}
          />
        </div>
      </div>

      {showLaporanForm && (
        <Modal onClose={closeLaporanForm} titleId="laporan-form-title" closeOnOverlayClick={false}>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3
                id="laporan-form-title"
                className="text-lg font-semibold text-gray-800 dark:text-gray-100"
              >
                {laporanForm.id ? 'Edit' : 'Tambah'} Laporan Harian
              </h3>
              <span className="text-xs text-red-500">* Wajib diisi</span>
            </div>

            <form className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="col-span-1 md:col-span-2">
                <Label htmlFor="laporanDeskripsi">
                  Deskripsi Kegiatan <span className="text-red-500">*</span>
                </Label>
                <Textarea
                  id="laporanDeskripsi"
                  value={laporanForm.deskripsi}
                  onChange={(e) =>
                    setLaporanForm({
                      ...laporanForm,
                      deskripsi: e.target.value,
                    })
                  }
                  onBlur={() => setLaporanTouched((t) => ({ ...t, deskripsi: true }))}
                  placeholder="Tuliskan deskripsi kegiatan..."
                  required
                  aria-invalid={
                    Boolean(laporanErrors.deskripsi) && Boolean(laporanTouched.deskripsi)
                  }
                  aria-describedby="err-laporan-deskripsi"
                  className={
                    (laporanErrors.deskripsi && laporanTouched.deskripsi
                      ? 'border-red-500 focus:ring-red-500 '
                      : '') + ''
                  }
                />
                <FieldError
                  id="err-laporan-deskripsi"
                  message={laporanTouched.deskripsi ? laporanErrors.deskripsi : ''}
                />
              </div>

              <div className="col-span-1 md:col-span-2">
                <Label htmlFor="capaianKegiatan">
                  Capaian Kegiatan <span className="text-red-500">*</span>
                </Label>
                <Textarea
                  id="capaianKegiatan"
                  value={laporanForm.capaianKegiatan}
                  onChange={(e) =>
                    setLaporanForm({
                      ...laporanForm,
                      capaianKegiatan: e.target.value,
                    })
                  }
                  onBlur={() => setLaporanTouched((t) => ({ ...t, capaianKegiatan: true }))}
                  placeholder="Tuliskan capaian kegiatan..."
                  required
                  aria-invalid={
                    Boolean(laporanErrors.capaianKegiatan) &&
                    Boolean(laporanTouched.capaianKegiatan)
                  }
                  aria-describedby="err-laporan-capaian"
                  className={
                    (laporanErrors.capaianKegiatan && laporanTouched.capaianKegiatan
                      ? 'border-red-500 focus:ring-red-500 '
                      : '') + ''
                  }
                />
                <FieldError
                  id="err-laporan-capaian"
                  message={laporanTouched.capaianKegiatan ? laporanErrors.capaianKegiatan : ''}
                />
              </div>

              <div className="col-span-1 md:col-span-2 lg:col-span-1 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 p-3">
                <div className="flex items-center justify-between">
                  <Label className="font-semibold">
                    Mode Tanggal <span className="text-red-500">*</span>
                  </Label>
                  <span className="text-xs text-slate-500">≤7 hari, satu minggu</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={laporanForm.dateMode === 'single' ? 'primary' : 'secondary'}
                    className="w-full justify-center rounded-full"
                    disabled={Boolean(laporanForm.id)}
                    onClick={() =>
                      setLaporanForm((prev) => ({
                        ...prev,
                        dateMode: 'single',
                        tanggal: prev.tanggal || prev.startDate || getLocalDateInputValue(),
                      }))
                    }
                  >
                    Satuan
                  </Button>
                  <Button
                    type="button"
                    variant={laporanForm.dateMode === 'range' ? 'primary' : 'secondary'}
                    className="w-full justify-center rounded-full"
                    disabled={Boolean(laporanForm.id)}
                    onClick={() =>
                      setLaporanForm((prev) => ({
                        ...prev,
                        dateMode: 'range',
                        startDate: prev.startDate || prev.tanggal || getLocalDateInputValue(),
                        endDate:
                          prev.endDate ||
                          prev.startDate ||
                          prev.tanggal ||
                          getLocalDateInputValue(),
                      }))
                    }
                  >
                    Periode
                  </Button>
                </div>

                {laporanForm.id || laporanForm.dateMode === 'single' ? (
                  <div>
                    <Label htmlFor="laporanTanggal">
                      Tanggal <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="laporanTanggal"
                      type="date"
                      ref={dateRef}
                      value={laporanForm.tanggal}
                      onChange={(e) => setLaporanForm({ ...laporanForm, tanggal: e.target.value })}
                      onFocus={() => dateRef.current?.showPicker()}
                      onBlur={() => setLaporanTouched((t) => ({ ...t, tanggal: true }))}
                      required
                      aria-invalid={
                        Boolean(laporanErrors.tanggal) && Boolean(laporanTouched.tanggal)
                      }
                      aria-describedby="err-laporan-tanggal"
                      className={
                        (laporanErrors.tanggal && laporanTouched.tanggal
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                          : '') +
                        'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                      }
                    />
                    <FieldError
                      id="err-laporan-tanggal"
                      message={laporanTouched.tanggal ? laporanErrors.tanggal : ''}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <Label htmlFor="laporanStartDate">
                        Tanggal Mulai <span className="text-red-500">*</span>
                      </Label>
                      <Input
                        id="laporanStartDate"
                        type="date"
                        value={laporanForm.startDate}
                        onChange={(e) =>
                          setLaporanForm((prev) => {
                            const val = e.target.value;
                            const next = { ...prev, startDate: val };
                            if (prev.endDate && new Date(prev.endDate) < new Date(val)) {
                              next.endDate = val;
                            }
                            return next;
                          })
                        }
                        onBlur={() => setLaporanTouched((t) => ({ ...t, startDate: true }))}
                        aria-invalid={
                          Boolean(laporanErrors.startDate) && Boolean(laporanTouched.startDate)
                        }
                        aria-describedby="err-laporan-startDate"
                        className={
                          (laporanErrors.startDate && laporanTouched.startDate
                            ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                            : '') +
                          'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                        }
                      />
                      <FieldError
                        id="err-laporan-startDate"
                        message={laporanTouched.startDate ? laporanErrors.startDate : ''}
                      />
                    </div>
                    <div>
                      <Label htmlFor="laporanEndDate">
                        Tanggal Selesai <span className="text-red-500">*</span>
                      </Label>
                      <Input
                        id="laporanEndDate"
                        type="date"
                        value={laporanForm.endDate}
                        onChange={(e) =>
                          setLaporanForm((prev) => ({ ...prev, endDate: e.target.value }))
                        }
                        onBlur={() => setLaporanTouched((t) => ({ ...t, endDate: true }))}
                        aria-invalid={
                          Boolean(laporanErrors.endDate) && Boolean(laporanTouched.endDate)
                        }
                        aria-describedby="err-laporan-endDate"
                        className={
                          (laporanErrors.endDate && laporanTouched.endDate
                            ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                            : '') +
                          'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                        }
                      />
                      <FieldError
                        id="err-laporan-endDate"
                        message={laporanTouched.endDate ? laporanErrors.endDate : ''}
                      />
                      <p className="text-xs text-slate-500 mt-1">
                        Maksimal 7 hari dan harus dalam minggu yang sama.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="col-span-1 md:col-span-2 lg:col-span-1 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-3">
                <div className="grid gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="laporanStatus">
                      Status <span className="text-red-500">*</span>
                    </Label>
                    <select
                      id="laporanStatus"
                      value={laporanForm.status}
                      onChange={(e) => {
                        const newStatus = e.target.value;
                        setLaporanForm((prev) => ({
                          ...prev,
                          status: newStatus,
                          ...(newStatus === STATUS.SELESAI_DIKERJAKAN ? {} : { buktiLink: '' }),
                        }));
                      }}
                      onBlur={() => setLaporanTouched((t) => ({ ...t, status: true }))}
                      required
                      aria-invalid={Boolean(laporanErrors.status) && Boolean(laporanTouched.status)}
                      aria-describedby="err-laporan-status"
                      className={`form-input ${
                        laporanErrors.status && laporanTouched.status
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                          : ''
                      }`}
                    >
                      <option value={STATUS.BELUM}>{formatStatus(STATUS.BELUM)}</option>
                      <option value={STATUS.SEDANG_DIKERJAKAN}>
                        {formatStatus(STATUS.SEDANG_DIKERJAKAN)}
                      </option>
                      <option value={STATUS.SELESAI_DIKERJAKAN}>
                        {formatStatus(STATUS.SELESAI_DIKERJAKAN)}
                      </option>
                    </select>
                    <FieldError
                      id="err-laporan-status"
                      message={laporanTouched.status ? laporanErrors.status : ''}
                    />
                  </div>

                  {laporanForm.status === STATUS.SELESAI_DIKERJAKAN && (
                    <div className="space-y-1">
                      <Label htmlFor="buktiLink">
                        Link Bukti
                        {shouldRequireBuktiLink(laporanForm.status) && (
                          <span className="text-red-500">*</span>
                        )}
                      </Label>
                      <Input
                        id="buktiLink"
                        type="url"
                        value={laporanForm.buktiLink}
                        onChange={(e) =>
                          setLaporanForm({
                            ...laporanForm,
                            buktiLink: e.target.value,
                          })
                        }
                        onBlur={() => setLaporanTouched((t) => ({ ...t, buktiLink: true }))}
                        placeholder="https://..."
                        required={shouldRequireBuktiLink(laporanForm.status)}
                        aria-invalid={
                          Boolean(laporanErrors.buktiLink) && Boolean(laporanTouched.buktiLink)
                        }
                        aria-describedby="err-laporan-bukti"
                        className={
                          (laporanErrors.buktiLink && laporanTouched.buktiLink
                            ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                            : '') +
                          'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                        }
                      />
                      <FieldError
                        id="err-laporan-bukti"
                        message={laporanTouched.buktiLink ? laporanErrors.buktiLink : ''}
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label htmlFor="laporanProgress">Progres Penugasan (%)</Label>
                    <Input
                      id="laporanProgress"
                      type="number"
                      min="0"
                      max="100"
                      value={laporanForm.progressPercent}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '') {
                          setLaporanForm({
                            ...laporanForm,
                            progressPercent: '',
                          });
                          return;
                        }
                        const num = Number(value);
                        if (Number.isNaN(num)) return;
                        const clamped = Math.min(100, Math.max(0, num));
                        setLaporanForm({
                          ...laporanForm,
                          progressPercent: String(clamped),
                        });
                      }}
                      onBlur={() => setLaporanTouched((t) => ({ ...t, progressPercent: true }))}
                      placeholder="Contoh: 25"
                      aria-invalid={
                        Boolean(laporanErrors.progressPercent) &&
                        Boolean(laporanTouched.progressPercent)
                      }
                      aria-describedby="err-laporan-progress"
                      className={
                        (laporanErrors.progressPercent && laporanTouched.progressPercent
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500 '
                          : '') +
                        'w-full rounded-md border px-3 py-2 bg-white dark:bg-gray-700 dark:text-white'
                      }
                    />
                    <FieldError
                      id="err-laporan-progress"
                      message={laporanTouched.progressPercent ? laporanErrors.progressPercent : ''}
                    />
                  </div>
                </div>
              </div>

              <details className="col-span-1 md:col-span-2 mt-2">
                <summary className="cursor-pointer text-sm text-blue-600 dark:text-blue-400">
                  Tambah Catatan Kendala (Opsional)
                </summary>
                <div className="mt-2">
                  <Label htmlFor="catatan">Catatan</Label>
                  <Textarea
                    id="catatan"
                    value={laporanForm.catatan}
                    onChange={(e) =>
                      setLaporanForm({
                        ...laporanForm,
                        catatan: e.target.value,
                      })
                    }
                    placeholder="Catatan kendala..."
                  />
                </div>
              </details>
            </form>

            <div className="flex justify-end gap-2 mt-6">
              <Button
                variant="secondary"
                onClick={async () => {
                  const r = await confirmCancel(
                    laporanForm.id ? 'Batalkan perubahan?' : 'Batalkan penambahan laporan?'
                  );
                  if (r.isConfirmed) setShowLaporanForm(false);
                }}
              >
                Batal
              </Button>
              <Button type="button" onClick={saveLaporan} loading={saving}>
                Simpan
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
