import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, useCallback, useMemo } from 'react';

import Pagination from '../../components/Pagination';
import SearchInput from '../../components/SearchInput';
import Button from '../../components/ui/Button';
import DataTable from '../../components/ui/DataTable';
import FieldError from '../../components/ui/FieldError';
import Input from '../../components/ui/Input';
import Label from '../../components/ui/Label';
import Modal from '../../components/ui/Modal';
import SelectDataShow from '../../components/ui/SelectDataShow';
import TableSkeleton from '../../components/ui/TableSkeleton';
import useModalForm from '../../hooks/useModalForm';
import apiClient from '../../lib/apiClient';
import { showSuccess, confirmDelete, handleAxiosError, confirmCancel } from '../../utils/alerts';
import { ROLES, getUserRoles } from '../../utils/roles';
import { useAuth } from '../auth/useAuth';

export default function MasterKegiatanPage() {
  const { user } = useAuth();
  const roles = getUserRoles(user);
  const isKetua = roles.includes(ROLES.KETUA);
  const isAdmin = roles.includes(ROLES.ADMIN);
  const leaderTeamIds = useMemo(
    () => (Array.isArray(user?.teamsLed) ? user.teamsLed.map(String) : []),
    [user?.teamsLed]
  );
  const accessibleTeamIds = useMemo(() => {
    if (leaderTeamIds.length) return leaderTeamIds;
    return Array.isArray(user?.teamIds) ? user.teamIds.map(String) : [];
  }, [leaderTeamIds, user?.teamIds]);
  const activeTeamId = useMemo(() => {
    if (user?.activeTeamId) return String(user.activeTeamId);
    if (user?.primaryTeamId) return String(user.primaryTeamId);
    if (accessibleTeamIds.length) return accessibleTeamIds[0];
    return '';
  }, [accessibleTeamIds, user?.activeTeamId, user?.primaryTeamId]);
  const [items, setItems] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const {
    showForm,
    form,
    setForm,
    editing,
    openCreate: openCreateForm,
    openEdit: openEditForm,
    closeForm,
  } = useModalForm(
    { teamId: '', namaKegiatan: '', deskripsi: '' },
    { persistKey: 'master-kegiatan-form-create' }
  );
  const [mkErrors, setMkErrors] = useState({});
  const [mkTouched, setMkTouched] = useState({});
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [filterTeam, setFilterTeam] = useState(() => (isKetua ? activeTeamId : ''));
  const [search, setSearch] = useState('');
  const totalPages = lastPage || 1;

  useEffect(() => {
    if (isKetua) {
      setFilterTeam(activeTeamId ?? '');
    }
  }, [activeTeamId, isKetua]);

  const fetchItems = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiClient.get('/master-kegiatan', {
        params: {
          page,
          limit: perPage,
          team: filterTeam || undefined,
          search: search || undefined,
        },
      });
      setItems(res.data.data);
      setLastPage(res.data.lastPage);
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil master kegiatan');
    } finally {
      setLoading(false);
    }
  }, [page, perPage, filterTeam, search]);

  const fetchTeams = useCallback(async () => {
    try {
      let res = await apiClient.get('/teams');
      let teamsData = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.data)
          ? res.data.data
          : [];
      if (teamsData.length === 0) {
        res = await apiClient.get('/teams/member');
        teamsData = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.data)
            ? res.data.data
            : [];
      }
      if (!isAdmin && accessibleTeamIds.length) {
        const allowed = new Set(accessibleTeamIds);
        teamsData = teamsData.filter((team) => {
          const id = String(team?.id ?? team?.teamId ?? team?.uuid ?? team?.kode ?? '');
          return id && allowed.has(id);
        });
      }
      setTeams(teamsData);
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil tim');
    }
  }, [accessibleTeamIds, isAdmin]);

  useEffect(() => {
    fetchItems();
    fetchTeams();
  }, [fetchItems, fetchTeams]);

  const openCreate = () => {
    openCreateForm();
    setForm((prev) => ({ ...prev, teamId: activeTeamId || prev.teamId || '' }));
  };

  const openEdit = useCallback(
    (item) => {
      openEditForm(item, (i) => ({
        teamId: i.teamId,
        namaKegiatan: i.namaKegiatan,
        deskripsi: i.deskripsi || '',
      }));
    },
    [openEditForm]
  );

  const saveItem = async () => {
    const errs = {};
    if (!form.teamId) errs.teamId = 'Tim wajib dipilih';
    if (!form.namaKegiatan || !form.namaKegiatan.trim())
      errs.namaKegiatan = 'Nama kegiatan wajib diisi';
    setMkErrors(errs);
    setMkTouched({ teamId: true, namaKegiatan: true });
    if (Object.keys(errs).length > 0) return;
    try {
      if (editing) {
        await apiClient.put(`/master-kegiatan/${editing.id}`, form);
      } else {
        await apiClient.post('/master-kegiatan', form);
      }
      closeForm();
      fetchItems();
      showSuccess('Berhasil', 'Kegiatan disimpan');
    } catch (err) {
      handleAxiosError(err, 'Gagal menyimpan kegiatan');
    }
  };

  const handleFormDismiss = useCallback(async () => {
    const result = await confirmCancel('Batalkan perubahan?');
    if (!result.isConfirmed) return;
    setMkErrors({});
    setMkTouched({});
    closeForm();
  }, [closeForm]);

  const deleteItem = useCallback(
    async (item) => {
      const r = await confirmDelete('Hapus kegiatan ini?');
      if (!r.isConfirmed) return;
      try {
        await apiClient.delete(`/master-kegiatan/${item.id}`);
        fetchItems();
        showSuccess('Dihapus', 'Kegiatan berhasil dihapus');
      } catch (err) {
        handleAxiosError(err, 'Gagal menghapus kegiatan');
      }
    },
    [fetchItems]
  );

  const columns = useMemo(
    () => [
      {
        Header: 'No',
        accessor: (_row, i) => (page - 1) * perPage + i + 1,
        disableFilters: true,
      },
      {
        Header: 'Tim',
        accessor: (row) => row.team?.namaTim || row.teamId,
        disableFilters: true,
      },
      {
        Header: 'Nama Kegiatan',
        accessor: 'namaKegiatan',
        disableFilters: true,
      },
      {
        Header: 'Deskripsi',
        accessor: (row) => row.deskripsi || '-',
        disableFilters: true,
      },
      {
        Header: 'Aksi',
        accessor: 'id',
        Cell: ({ row }) => (
          <div className="space-x-2">
            <Button onClick={() => openEdit(row.original)} variant="warning" icon aria-label="Edit">
              <Pencil size={16} />
            </Button>
            <Button
              onClick={() => deleteItem(row.original)}
              variant="danger"
              icon
              aria-label="Hapus"
            >
              <Trash2 size={16} />
            </Button>
          </div>
        ),
        disableFilters: true,
      },
    ],
    [page, perPage, openEdit, deleteItem]
  );

  if (!isAdmin && !isKetua) {
    return <div className="p-6 text-center">Anda tidak memiliki akses ke halaman ini.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="w-full md:max-w-md">
          <SearchInput
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Cari kegiatan..."
            ariaLabel="Cari kegiatan"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full md:w-auto md:justify-end">
          <select
            value={filterTeam}
            onChange={(e) => {
              setPage(1);
              setFilterTeam(e.target.value);
            }}
            className="filter-select sm:w-auto text-center"
          >
            {!isKetua && <option value="">Semua</option>}
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.namaTim}
              </option>
            ))}
          </select>
          <Button onClick={openCreate} className="add-button w-full sm:w-auto justify-center">
            <Plus size={16} />
            <span className="text-sm font-semibold">Tambah</span>
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto md:overflow-x-visible">
        {loading ? (
          <TableSkeleton cols={columns.length} />
        ) : (
          <DataTable
            columns={columns}
            data={items}
            showGlobalFilter={false}
            showPagination={false}
            selectable={false}
          />
        )}
      </div>

      <div className="flex items-center justify-between mt-4">
        <SelectDataShow
          pageSize={perPage}
          setPageSize={setPerPage}
          setCurrentPage={setPage}
          options={[5, 10, 25, 50]}
          className="w-32"
        />
        <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
      </div>

      {showForm && (
        <Modal
          onClose={handleFormDismiss}
          titleId="master-kegiatan-form-title"
          closeOnOverlayClick={false}
        >
          <div className="flex items-center justify-between mb-3">
            <h2 id="master-kegiatan-form-title" className="text-xl font-semibold">
              {editing ? 'Edit Kegiatan' : 'Tambah Kegiatan'}
            </h2>
            <p className="text-xs text-red-600 dark:text-red-500">* Wajib diisi</p>
          </div>

          <div className="space-y-2">
            <div>
              <Label htmlFor="teamId" className="dark:text-gray-100">
                Tim <span className="text-red-500">*</span>
              </Label>
              <select
                id="teamId"
                value={form.teamId}
                onChange={(e) => setForm({ ...form, teamId: e.target.value })}
                className="form-input"
                onBlur={() => setMkTouched((t) => ({ ...t, teamId: true }))}
                aria-invalid={Boolean(mkErrors.teamId) && Boolean(mkTouched.teamId)}
                aria-describedby="err-teamId"
              >
                <option value="">Pilih tim</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.namaTim}
                  </option>
                ))}
              </select>
              <FieldError id="err-teamId" message={mkTouched.teamId ? mkErrors.teamId : ''} />
            </div>

            <div>
              <Label htmlFor="namaKegiatan" className="dark:text-gray-100">
                Nama Kegiatan <span className="text-red-500">*</span>
              </Label>
              <Input
                id="namaKegiatan"
                type="text"
                value={form.namaKegiatan}
                onChange={(e) => setForm({ ...form, namaKegiatan: e.target.value })}
                className="w-full border rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-700 dark:text-gray-100"
                onBlur={() => setMkTouched((t) => ({ ...t, namaKegiatan: true }))}
                aria-invalid={Boolean(mkErrors.namaKegiatan) && Boolean(mkTouched.namaKegiatan)}
                aria-describedby="err-namaKegiatan"
              />
              <FieldError
                id="err-namaKegiatan"
                message={mkTouched.namaKegiatan ? mkErrors.namaKegiatan : ''}
              />
            </div>

            <div>
              <Label htmlFor="deskripsi" className="dark:text-gray-100">
                Deskripsi
              </Label>
              <textarea
                id="deskripsi"
                value={form.deskripsi}
                onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
                className="w-full border rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-700 dark:text-gray-100"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <Button variant="secondary" onClick={handleFormDismiss}>
                Batal
              </Button>
              <Button onClick={saveItem}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
