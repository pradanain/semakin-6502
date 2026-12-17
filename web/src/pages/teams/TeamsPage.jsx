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
import {
  showSuccess,
  showWarning,
  confirmDelete,
  confirmCancel,
  handleAxiosError,
} from '../../utils/alerts';
import { ROLES, getUserRoles } from '../../utils/roles';
import { useAuth } from '../auth/useAuth';

export default function TeamsPage() {
  const { user } = useAuth();
  const roles = getUserRoles(user);
  const isAdmin = roles.includes(ROLES.ADMIN);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const {
    showForm,
    form,
    setForm,
    editing: editingTeam,
    openCreate: openTeamCreate,
    openEdit: openTeamEdit,
    closeForm,
    resetForm,
  } = useModalForm({ namaTim: '' }, { persistKey: 'teams-form-create' });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [query, setQuery] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const fetchTeams = useCallback(async () => {
    try {
      setLoading(true);
      let res = await apiClient.get('/teams');
      let data = res.data;
      if (!Array.isArray(data)) {
        showWarning('Data tidak valid', 'Format data tim tidak valid');
        data = [];
      } else if (data.length === 0) {
        res = await apiClient.get('/teams/member');
        data = res.data;
        if (!Array.isArray(data)) {
          showWarning('Data tidak valid', 'Format data tim tidak valid');
          data = [];
        }
      }
      setTeams(data);
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil tim');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTeams();
  }, [fetchTeams]);

  const openCreate = useCallback(() => {
    setErrors({});
    setTouched({});
    openTeamCreate();
  }, [openTeamCreate]);

  const openEdit = useCallback(
    (t) => {
      setErrors({});
      setTouched({});
      openTeamEdit(t, (team) => ({ namaTim: team?.namaTim ?? '' }));
    },
    [openTeamEdit]
  );

  const saveTeam = async () => {
    const namaTim = form.namaTim.trim();
    const errs = {};
    if (!namaTim) errs.namaTim = 'Nama tim wajib diisi';
    setErrors(errs);
    setTouched({ namaTim: true });
    if (Object.keys(errs).length > 0) return;
    try {
      const payload = { ...form, namaTim };
      if (editingTeam) {
        await apiClient.put(`/teams/${editingTeam.id}`, payload);
      } else {
        await apiClient.post('/teams', payload);
      }
      closeForm();
      resetForm();
      setErrors({});
      setTouched({});
      fetchTeams();
      showSuccess('Berhasil', 'Tim disimpan');
    } catch (err) {
      if (apiClient.isAxiosError(err) && err.response?.status === 409) {
        const message = err.response?.data?.message || 'Nama tim sudah ada';
        showWarning('Nama tim sudah ada', message);
        return;
      }
      handleAxiosError(err, 'Gagal menyimpan tim');
    }
  };

  const deleteTeam = useCallback(
    async (id) => {
      const r = await confirmDelete('Hapus tim ini?');
      if (!r.isConfirmed) return;
      try {
        await apiClient.delete(`/teams/${id}`);
        fetchTeams();
        showSuccess('Dihapus', 'Tim berhasil dihapus');
      } catch (err) {
        handleAxiosError(err, 'Gagal menghapus tim');
      }
    },
    [fetchTeams]
  );

  const filtered = teams.filter((t) => t.namaTim.toLowerCase().includes(query.toLowerCase()));
  const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;

  const columns = useMemo(
    () => [
      {
        Header: 'No',
        accessor: (_row, i) => (currentPage - 1) * pageSize + i + 1,
        disableFilters: true,
      },
      { Header: 'Nama Tim', accessor: 'namaTim', disableFilters: true },
      {
        Header: 'Jumlah Anggota',
        accessor: (row) => row.members?.length || 0,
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
              onClick={() => deleteTeam(row.original.id)}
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
    [currentPage, pageSize, openEdit, deleteTeam]
  );

  if (!isAdmin) {
    return <div className="p-6 text-center">Anda tidak memiliki akses ke halaman ini.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-2">
        <SearchInput
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCurrentPage(1);
          }}
          placeholder="Cari tim..."
          ariaLabel="Cari tim"
        />

        <Button onClick={openCreate} className="add-button w-full sm:w-auto justify-center">
          <Plus size={16} />
          <span className="text-sm font-semibold">Tambah</span>
        </Button>
      </div>

      <div className="overflow-x-auto md:overflow-x-visible">
        {loading ? (
          <TableSkeleton cols={columns.length} />
        ) : (
          <DataTable
            columns={columns}
            data={paginated}
            showGlobalFilter={false}
            showPagination={false}
            selectable={false}
          />
        )}
      </div>

      <div className="flex items-center justify-between mt-4">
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

      {showForm && (
        <Modal onClose={closeForm} titleId="team-form-title">
          <div className="flex items-center justify-between mb-3">
            <h2 id="team-form-title" className="text-xl font-semibold">
              {editingTeam ? 'Edit Tim' : 'Tambah Tim'}
            </h2>
            <p className="text-xs text-red-600 dark:text-red-500">* Wajib diisi</p>
          </div>

          <div className="space-y-2">
            <div>
              <Label htmlFor="namaTim" className="dark:text-gray-100">
                Nama Tim <span className="text-red-500">*</span>
              </Label>
              <Input
                id="namaTim"
                type="text"
                value={form.namaTim}
                onChange={(e) => setForm({ ...form, namaTim: e.target.value })}
                required
                className="w-full border rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-700 dark:text-gray-100"
                onBlur={() => setTouched((t) => ({ ...t, namaTim: true }))}
                aria-invalid={Boolean(errors.namaTim) && Boolean(touched.namaTim)}
                aria-describedby="err-namaTim"
              />
              <FieldError id="err-namaTim" message={touched.namaTim ? errors.namaTim : ''} />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <Button
              variant="secondary"
              onClick={async () => {
                const r = await confirmCancel('Batalkan perubahan?');
                if (r.isConfirmed) closeForm();
              }}
            >
              Batal
            </Button>
            <Button onClick={saveTeam}>Simpan</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
