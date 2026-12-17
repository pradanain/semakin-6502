import { Pencil, Trash2, Plus, ExternalLink, CheckCircle, RotateCcw } from 'lucide-react';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Select from 'react-select';

import Spinner from '../../components/Spinner';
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
  confirmDelete,
  confirmCancel,
  handleAxiosError,
  showWarning,
  showError,
} from '../../utils/alerts';
import confirmAlert from '../../utils/confirmAlert';
import { getWeekOfMonth, getLocalDateInputValue, isSameWeek } from '../../utils/dateUtils';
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

const makeLaporanFormDefaults = (currentItem) => {
  const baseDate =
    typeof currentItem?.tanggal === 'string' && currentItem.tanggal
      ? currentItem.tanggal.slice(0, 10)
      : getLocalDateInputValue();

  return {
    id: null,
    dateMode: 'single',
    tanggal: baseDate,
    startDate: baseDate,
    endDate: baseDate,
    deskripsi: '',
    capaianKegiatan: '',
    status: STATUS.BELUM,
    catatan: '',
    buktiLink: '',
    progressPercent:
      currentItem?.progressPercent != null ? String(currentItem.progressPercent) : '',
    progressNote: currentItem?.progressNote ?? '',
  };
};

const getLaporanDraftKey = (form) =>
  form?.id != null && form.id !== undefined ? String(form.id) : 'new';

export default function TugasTambahanDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const roles = getUserRoles(user);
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
  const [item, setItem] = useState(null);
  const itemTeamId = item?.kegiatan?.teamId ?? item?.teamId ?? null;
  const itemTeamIdStr = itemTeamId != null ? String(itemTeamId) : '';
  const canLeadTeam = itemTeamIdStr
    ? leaderTeamIds.includes(itemTeamIdStr)
    : leaderTeamIds.length > 0;
  const canManage = isAdmin || canLeadTeam || user?.id === item?.userId;
  const canManageLaporanBase = isAdmin || canLeadTeam || String(user?.id) === String(item?.userId);
  const tambahanStatus = normalizeStatus(item?.status);
  const tambahanCompleted = tambahanStatus === STATUS.SELESAI_DIKERJAKAN;
  const lockedForNonAdmin = tambahanCompleted && !isAdmin;
  const canManageAssignment = canManage && !lockedForNonAdmin;
  const canManageLaporan = canManageLaporanBase && !lockedForNonAdmin;
  const canCancelCompletion = tambahanCompleted && canManageLaporanBase;
  const [editing, setEditing] = useState(false);
  const [kegiatan, setKegiatan] = useState([]);
  const [teams, setTeams] = useState([]);
  const [laporan, setLaporan] = useState([]);
  const laporanSorted = useMemo(() => {
    const arr = Array.isArray(laporan) ? [...laporan] : [];
    return arr.sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
  }, [laporan]);
  const hasLaporanBukti = useMemo(
    () =>
      laporanSorted.some((row) => {
        if (typeof row?.buktiLink !== 'string') return false;
        return Boolean(row.buktiLink.trim());
      }),
    [laporanSorted]
  );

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
  const [laporanLoaded, setLaporanLoaded] = useState(false);
  const canAddLaporan = laporanLoaded && canManageLaporan;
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
  const [deletingTambahan, setDeletingTambahan] = useState(false);
  const [deletingLaporanId, setDeletingLaporanId] = useState(null);
  const [form, setForm] = useState({
    teamId: '',
    kegiatanId: '',
    deskripsi: '',
    buktiLink: '',
    minggu: 1,
    bulan: new Date().getMonth() + 1,
    tahun: new Date().getFullYear(),
  });
  const laporanTanggalRef = useRef(null);

  const validateLaporan = useCallback(
    (f) => {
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

      const anchorDate = f.dateMode === 'range' ? f.startDate : f.tanggal;
      if (item?.tanggal && anchorDate) {
        const anchor = new Date(anchorDate);
        const base = new Date(item.tanggal);
        if (!Number.isNaN(anchor.getTime()) && !Number.isNaN(base.getTime())) {
          if (!isSameWeek(anchor, base)) {
            const key = f.dateMode === 'range' ? 'startDate' : 'tanggal';
            errs[key] = 'Tanggal harus berada dalam minggu tugas tambahan';
          }
        }
      }

      if (!f.status) errs.status = 'Status wajib dipilih';
      if (shouldRequireBuktiLink(f.status)) {
        const v = typeof f.buktiLink === 'string' ? f.buktiLink.trim() : '';
        if (!v) errs.buktiLink = 'Link bukti wajib diisi';
      }
      if (
        f.progressPercent !== '' &&
        f.progressPercent !== null &&
        f.progressPercent !== undefined
      ) {
        const num = Number(f.progressPercent);
        if (Number.isNaN(num) || num < 0 || num > 100) {
          errs.progressPercent = 'Progres harus 0-100';
        }
      }
      return errs;
    },
    [item?.tanggal]
  );

  const { minggu, bulan, tahun } = useMemo(() => {
    if (!item?.tanggal) return { minggu: '', bulan: '', tahun: '' };
    const d = new Date(item.tanggal);
    return {
      minggu: getWeekOfMonth(d),
      bulan: months[d.getMonth()],
      tahun: d.getFullYear(),
    };
  }, [item?.tanggal]);

  const progressPercent = useMemo(() => {
    const value = Number(item?.progressPercent);
    return Number.isFinite(value) ? value : 0;
  }, [item?.progressPercent]);

  const fetchKegiatanForTeam = useCallback(
    async (teamId) => {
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
        setKegiatan(res.data.data || res.data);
      } catch (err) {
        if (err.response?.status === 403) {
          setKegiatan([]);
          return;
        }
        handleAxiosError(err, 'Gagal mengambil kegiatan');
        setKegiatan([]);
      }
    },
    [isAdmin]
  );

  const fetchDetail = useCallback(async () => {
    try {
      const dRes = await apiClient.get(`/tugas-tambahan/${id}`);
      setItem(dRes.data);

      const teamId = dRes.data.kegiatan?.teamId || '';
      const normalizedTeamId = teamId
        ? String(teamId)
        : leaderTeamIds[0] || membershipTeamIds[0] || '';
      await fetchKegiatanForTeam(normalizedTeamId);

      const d = dRes.data.tanggal ? new Date(dRes.data.tanggal) : new Date();
      setForm({
        teamId: normalizedTeamId,
        kegiatanId: String(dRes.data.kegiatanId),
        deskripsi: dRes.data.deskripsi || '',
        buktiLink: dRes.data.buktiLink || '',
        minggu: dRes.data.tanggal ? getWeekOfMonth(d) : 1,
        bulan: d.getMonth() + 1,
        tahun: d.getFullYear(),
      });
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil data');
    }
  }, [id, fetchKegiatanForTeam, leaderTeamIds, membershipTeamIds]);

  useEffect(() => {
    const fetchTeams = async () => {
      try {
        const res = await apiClient.get('/teams/all');
        if (Array.isArray(res.data)) {
          const filtered = res.data.filter(
            (t) => t.namaTim !== 'Admin' && t.namaTim !== 'Pimpinan'
          );
          setTeams(filtered);
        } else {
          setTeams([]);
        }
      } catch (err) {
        handleAxiosError(err, 'Gagal mengambil tim');
      }
    };
    fetchTeams();
  }, [leaderTeamIds, membershipTeamIds, isAdmin]);

  const fetchLaporan = useCallback(async () => {
    try {
      setLaporanLoaded(false);
      const response = await apiClient.get(`/laporan-harian/tambahan/${id}`);
      setLaporan(response.data);
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil laporan harian');
      setLaporan([]);
    } finally {
      setLaporanLoaded(true);
    }
  }, [id]);

  useEffect(() => {
    fetchDetail();
    fetchLaporan();
  }, [fetchDetail, fetchLaporan]);

  const handleTeamChange = async (o) => {
    const teamId = o ? o.value : '';
    setForm({ ...form, teamId, kegiatanId: '' });
    if (isAdmin || isKetua) {
      await fetchKegiatanForTeam(teamId);
    }
  };

  const save = async () => {
    if (savingAssignment) return;
    setSavingAssignment(true);
    try {
      if (
        form.teamId === '' ||
        form.kegiatanId === '' ||
        form.deskripsi.trim() === '' ||
        !form.minggu ||
        !form.bulan ||
        !form.tahun
      ) {
        showWarning('Lengkapi data', 'Semua field wajib diisi');
        return;
      }
      const normalizedLink = typeof form.buktiLink === 'string' ? form.buktiLink.trim() : '';
      const payload = {
        kegiatanId: form.kegiatanId,
        deskripsi: form.deskripsi,
        tanggal: getDateFromPeriod(form.minggu, form.bulan, form.tahun),
        buktiLink: normalizedLink || undefined,
      };
      await apiClient.put(`/tugas-tambahan/${id}`, payload);
      showSuccess('Berhasil', 'Kegiatan diperbarui');
      setEditing(false);
      setTimeout(() => {
        fetchDetail();
      }, 200);
    } catch (err) {
      handleAxiosError(err, 'Gagal menyimpan');
    } finally {
      setSavingAssignment(false);
    }
  };

  const closeLaporanForm = useCallback(() => {
    setShowLaporanForm(false);
  }, []);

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
        showWarning('Lengkapi data', 'Progres tugas harus berada di antara 0 hingga 100%');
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
            `Progres tugas tidak boleh mundur. Laporan sebelumnya sudah mencapai ${formattedPrev}%.`
          );
          return;
        }
      }

      if (laporanForm.status === STATUS.SELESAI_DIKERJAKAN && normalizedProgress === undefined) {
        showWarning('Perbarui progres', 'Isi progres tugas sebelum menyimpan laporan selesai.');
        return;
      }

      if (laporanId) {
        const payload = {
          status: laporanForm.status,
          deskripsi: laporanForm.deskripsi,
          capaianKegiatan: laporanForm.capaianKegiatan,
          buktiLink: laporanForm.buktiLink || '',
          catatan: laporanForm.catatan || '',
          progressNote: laporanForm.progressNote ?? item?.progressNote ?? '',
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
          assignmentType: 'extra',
          dateMode: laporanForm.dateMode || 'single',
          tambahanId: id,
          status: laporanForm.status,
          deskripsi: laporanForm.deskripsi,
          capaianKegiatan: laporanForm.capaianKegiatan,
          progressNote: laporanForm.progressNote ?? item?.progressNote ?? '',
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
      closeLaporanForm();

      setTimeout(() => {
        fetchLaporan();
        fetchDetail();
      }, 200);
    } catch (err) {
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
        progressNote: item?.progressNote ?? '',
      };
      if (laporanDrafts[key]) {
        base = { ...laporanDrafts[key] };
      }
      setLaporanDrafts((drafts) => ({ ...drafts, [key]: base }));
      setLaporanFormState(base);
      setLaporanErrors({});
      setLaporanTouched({});
      setSaving(false);
      setShowLaporanForm(true);
    },
    [item, laporanDrafts]
  );

  const deleteLaporan = useCallback(
    async (laporanId) => {
      const r = await confirmDelete('Hapus laporan ini?');
      if (!r.isConfirmed) return;
      try {
        setDeletingLaporanId(laporanId);
        await apiClient.delete(`/laporan-harian/${laporanId}`, {
          suppressToast: true,
        });
        setLaporan((prev) => prev.filter((row) => row.id !== laporanId));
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
    [fetchLaporan, fetchDetail]
  );

  const markTambahanComplete = async () => {
    if (markingComplete) return;
    if (!laporanLoaded) {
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

    const assignmentBukti = typeof item?.buktiLink === 'string' ? item.buktiLink.trim() : '';
    const latestReportWithBukti = laporanSorted.find(
      (row) => typeof row.buktiLink === 'string' && row.buktiLink.trim()
    );
    const laporanBukti =
      typeof latestReportWithBukti?.buktiLink === 'string'
        ? latestReportWithBukti.buktiLink.trim()
        : '';
    const buktiLinkForCompletion = assignmentBukti || laporanBukti;

    if (!buktiLinkForCompletion) {
      showWarning(
        'Lengkapi bukti',
        'Tambahkan link bukti pada laporan harian terbaru terlebih dahulu.'
      );
      return;
    }

    {
      const isDark =
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
      const theme = isDark
        ? { text: '#e5e7eb', boxBg: '#111827', boxBorder: '#374151', accent: '#22c55e' }
        : { text: '#374151', boxBg: '#f9fafb', boxBorder: '#e5e7eb', accent: '#16a34a' };
      const html = `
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
        html,
        icon: 'warning',
        confirmButtonText: ' Ya, tandai selesai',
        cancelButtonText: 'Belum',
        showCancelButton: true,
        reverseButtons: false,
        focusCancel: true,
      });
      if (!confirmation.isConfirmed) return;
    }

    try {
      setMarkingComplete(true);
      await apiClient.put(`/tugas-tambahan/${id}`, {
        status: STATUS.SELESAI_DIKERJAKAN,
        buktiLink: buktiLinkForCompletion,
      });
      showSuccess('Berhasil', 'Tugas tambahan ditandai selesai');
      setItem((prev) =>
        prev
          ? {
              ...prev,
              status: STATUS.SELESAI_DIKERJAKAN,
              buktiLink: buktiLinkForCompletion,
            }
          : prev
      );
      await Promise.all([fetchDetail(), fetchLaporan()]);
    } catch (err) {
      handleAxiosError(err, 'Gagal menandai tugas selesai');
    } finally {
      setMarkingComplete(false);
    }
  };

  const cancelTambahanCompletion = async () => {
    if (!item || cancellingComplete) return;

    const isDark =
      typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const theme = isDark
      ? { text: '#e5e7eb', boxBg: '#111827', boxBorder: '#374151', accent: '#f97316' }
      : { text: '#374151', boxBg: '#f9fafb', boxBorder: '#e5e7eb', accent: '#d97706' };
    const htmlCancel = `
      <div style="text-align:left; font-size:0.95rem; line-height:1.6; color:${theme.text};">
        <p style="margin:0 0 0.75rem 0;">Apakah Anda ingin membatalkan status selesai untuk <strong>tugas tambahan ini</strong>?</p>
        <div style="background:${theme.boxBg}; border:1px solid ${theme.boxBorder}; border-radius:8px; padding:0.75rem 1rem; margin-top:0.75rem;">
          Jika <strong>"Ya"</strong>, status tugas kembali menjadi
          <strong style="color:${theme.accent};">Sedang Dikerjakan</strong> dan Anda dapat melakukan perubahan maupun menambah laporan kembali.<br>
          Jika <strong>"Tidak"</strong>, tugas tetap berstatus selesai.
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

    if (!confirmation.isConfirmed) return;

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

    const payload = {
      status: STATUS.SEDANG_DIKERJAKAN,
      buktiLink: item?.buktiLink || '',
    };
    if (progressValue !== undefined) {
      payload.progressPercent = progressValue;
    }

    try {
      setCancellingComplete(true);
      await apiClient.put(`/tugas-tambahan/${id}`, payload);
      showSuccess('Berhasil', 'Status tugas tambahan dikembalikan ke sedang dikerjakan.');
      setItem((prev) =>
        prev
          ? {
              ...prev,
              status: STATUS.SEDANG_DIKERJAKAN,
              progressPercent: progressValue !== undefined ? progressValue : prev.progressPercent,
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
    if (deletingTambahan) return;
    const r = await confirmDelete('Hapus kegiatan ini?');
    if (!r.isConfirmed) return;
    try {
      setDeletingTambahan(true);
      await apiClient.delete(`/tugas-tambahan/${id}`, { suppressToast: true });
      navigate('/tugas-tambahan', {
        state: { success: 'Kegiatan dihapus' },
      });
    } catch (err) {
      if ([400, 403].includes(err?.response?.status)) {
        showError('Gagal', 'Harap hapus laporan harian terlebih dahulu!');
      } else {
        handleAxiosError(err, 'Gagal menghapus');
      }
    } finally {
      setDeletingTambahan(false);
    }
  };

  if (!item)
    return (
      <div className="p-6 text-center">
        <Spinner className="h-6 w-6 mx-auto" />
      </div>
    );

  const showCompleteButton = !editing && canManageLaporan && !tambahanCompleted;
  const showCancelButton = !editing && canCancelCompletion;
  const showManageButtons = canManageAssignment && !editing;

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold">Detail Tugas Tambahan</h2>
        {(showManageButtons || showCompleteButton || showCancelButton) && (
          <div className="space-x-2">
            {showCancelButton && (
              <Button
                onClick={cancelTambahanCompletion}
                variant="warning"
                aria-label="Batalkan selesai"
                loading={cancellingComplete}
              >
                <RotateCcw size={16} />
                <span className="ml-2">Batalkan Selesai</span>
              </Button>
            )}
            {showCompleteButton && (
              <Button
                onClick={markTambahanComplete}
                aria-label="Tandai selesai"
                loading={markingComplete}
              >
                <CheckCircle size={16} />
                <span className="ml-2">Tandai Selesai</span>
              </Button>
            )}
            {showManageButtons && (
              <>
                <Button onClick={() => setEditing(true)} variant="warning" icon aria-label="Edit">
                  <Pencil size={16} />
                </Button>
                <Button
                  onClick={remove}
                  variant="danger"
                  icon
                  aria-label="Hapus"
                  loading={deletingTambahan}
                >
                  <Trash2 size={16} />
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {!editing ? (
        <div className="space-y-4">
          <div
            data-testid="detail-grid"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 lg:gap-4 bg-white dark:bg-gray-800 p-3 sm:p-4 rounded-lg shadow"
          >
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
              <div className="font-medium">{item.nama}</div>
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
              <div className="font-medium">{item.kegiatan.team?.namaTim || '-'}</div>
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
              <div className="font-medium">{item.user?.nama || user.nama}</div>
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
              <div className="font-medium">{`Minggu ${minggu} • ${bulan} ${tahun}`}</div>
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
                Progres Tugas
              </div>
              <div className="mt-1">
                <ProgressIndicator value={progressPercent} />
              </div>
            </div>
          </div>
          {item.tanggalSelesai && (
            <div className="bg-white dark:bg-gray-800 p-4 rounded-lg shadow">
              <div className="text-sm text-gray-500 dark:text-gray-400">Tanggal Selesai</div>
              <div className="font-medium">
                {formatDate(item.tanggalSelesai)}
                {item.tanggalSelesaiAkhir && ` - ${formatDate(item.tanggalSelesaiAkhir)}`}
              </div>
            </div>
          )}
          {item.buktiLink && !hasLaporanBukti && (
            <div className="bg-white dark:bg-gray-800 p-4 rounded-lg shadow">
              <div className="text-sm text-gray-500 dark:text-gray-400">Bukti</div>
              <a
                href={item.buktiLink}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-blue-600 underline dark:text-blue-400"
              >
                Link
              </a>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2 bg-white dark:bg-gray-800 p-4 rounded-lg shadow">
          <div>
            <label htmlFor="team" className="block text-sm mb-1">
              Tim <span className="text-red-500">*</span>
            </label>
            <Select
              inputId="team"
              classNamePrefix="react-select"
              styles={selectStyles}
              menuPortalTarget={document.body}
              menuPosition="fixed"
              menuPlacement="auto"
              maxMenuHeight={260}
              options={teams.map((t) => ({
                value: t.id.toString(),
                label: t.namaTim,
              }))}
              value={
                form.teamId
                  ? {
                      value: form.teamId,
                      label: teams.find((t) => t.id.toString() === form.teamId)?.namaTim,
                    }
                  : null
              }
              onChange={handleTeamChange}
              placeholder="Pilih tim..."
            />
          </div>
          <div>
            <label htmlFor="kegiatan" className="block text-sm mb-1">
              Kegiatan <span className="text-red-500">*</span>
            </label>
            <Select
              inputId="kegiatan"
              classNamePrefix="react-select"
              styles={selectStyles}
              menuPortalTarget={document.body}
              menuPosition="fixed"
              menuPlacement="auto"
              maxMenuHeight={260}
              options={kegiatan.map((k) => ({
                value: k.id.toString(),
                label: k.namaKegiatan,
              }))}
              value={
                form.kegiatanId
                  ? {
                      value: form.kegiatanId,
                      label: kegiatan.find((k) => k.id.toString() === form.kegiatanId)
                        ?.namaKegiatan,
                    }
                  : null
              }
              onChange={(o) => setForm({ ...form, kegiatanId: o ? o.value : '' })}
              placeholder={form.teamId ? 'Pilih kegiatan...' : 'Pilih tim terlebih dahulu'}
              isDisabled={!form.teamId}
            />
          </div>
          <div>
            <label htmlFor="deskripsi" className="block text-sm mb-1">
              Deskripsi <span className="text-red-500">*</span>
            </label>
            <textarea
              id="deskripsi"
              value={form.deskripsi}
              onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
              className="form-input"
              required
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
                  setForm({
                    ...form,
                    minggu: parseInt(e.target.value || '0', 10),
                  })
                }
                required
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
                required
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
                onChange={(e) =>
                  setForm({
                    ...form,
                    tahun: parseInt(e.target.value || '0', 10),
                  })
                }
                required
              />
            </div>
          </div>
          <div className="flex justify-end space-x-2 pt-2">
            <Button
              variant="secondary"
              onClick={async () => {
                const r = await confirmCancel('Batalkan perubahan?');
                if (r.isConfirmed) setEditing(false);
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
      <div className="space-y-2 bg-white dark:bg-gray-800 p-4 rounded-lg shadow">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-semibold">Laporan Harian</h3>
          {canAddLaporan && (
            <Button onClick={openLaporan} className="add-button">
              <Plus size={16} />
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
              <h3 id="laporan-form-title" className="text-lg font-semibold">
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
                      ref={laporanTanggalRef}
                      value={laporanForm.tanggal}
                      onChange={(e) => setLaporanForm({ ...laporanForm, tanggal: e.target.value })}
                      onFocus={() => laporanTanggalRef.current?.showPicker?.()}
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
                <div>
                  <Label htmlFor="laporanStatus">
                    Status <span className="text-red-500">*</span>
                  </Label>
                  <select
                    id="laporanStatus"
                    value={laporanForm.status}
                    onChange={(e) => {
                      const newStatus = e.target.value;
                      const shouldClearBukti = newStatus !== STATUS.SELESAI_DIKERJAKAN;

                      setLaporanForm((prev) => ({
                        ...prev,
                        status: newStatus,
                        ...(shouldClearBukti ? { buktiLink: '' } : {}),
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
                  <div className="col-span-1 md:col-span-2">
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
                <div className="col-span-1 md:col-span-2">
                  <Label htmlFor="laporanProgress">Progres Tugas (%)</Label>
                  <Input
                    id="laporanProgress"
                    type="number"
                    min="0"
                    max="100"
                    value={laporanForm.progressPercent}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === '') {
                        setLaporanForm((prev) => ({
                          ...prev,
                          progressPercent: '',
                        }));
                        return;
                      }
                      const num = Number(value);
                      if (Number.isNaN(num)) return;
                      const clamped = Math.min(100, Math.max(0, num));
                      setLaporanForm((prev) => ({
                        ...prev,
                        progressPercent: String(clamped),
                      }));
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
                  if (r.isConfirmed) closeLaporanForm();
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
