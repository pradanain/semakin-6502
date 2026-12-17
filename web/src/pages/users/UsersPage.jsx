import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, useCallback, useMemo } from 'react';
import Select from 'react-select';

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
import selectStyles from '../../utils/selectStyles';
import { useAuth } from '../auth/useAuth';

export default function UsersPage() {
  const { user } = useAuth();
  const userRoles = useMemo(() => getUserRoles(user), [user]);
  const isAdmin = userRoles.includes(ROLES.ADMIN);
  const emailRegex = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  const phoneRegex = /^62\d{8,13}$/; // e.g., 62812...
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const {
    showForm,
    form,
    setForm,
    editing: editingUser,
    openCreate: openCreateForm,
    openEdit: openEditForm,
    closeForm,
  } = useModalForm(
    {
      nama: '',
      username: '',
      email: '',
      phone: '',
      password: '',
      roles: [],
      memberships: [],
    },
    { persistKey: 'users-form-create' }
  );
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [query, setQuery] = useState('');
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (
      editingUser ||
      !form.email ||
      !form.email.includes('@') ||
      (form.username && form.username.trim().length > 0)
    ) {
      return;
    }

    const suggestedUsername = form.email.split('@')[0];
    if (!suggestedUsername) return;

    setForm((prev) => {
      if (prev.username === suggestedUsername) return prev;
      return { ...prev, username: suggestedUsername };
    });
  }, [editingUser, form.email, form.username, setForm]);

  useEffect(() => {
    setShowPassword(false);
  }, [showForm, editingUser]);

  useEffect(() => {
    fetchUsers();
    fetchRoles();
    fetchTeams();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      let page = 1;
      let totalPages = 1;
      let combined = [];
      let invalidResponse = false;

      do {
        const res = await apiClient.get('/users', { params: { page } });
        const payload = res.data;
        const usersData = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.data)
            ? payload.data
            : null;

        if (Array.isArray(usersData)) {
          combined = combined.concat(usersData);
        } else {
          console.warn('Unexpected users response', payload);
          invalidResponse = true;
          break;
        }

        const pageCount = Number(payload?.meta?.totalPages);
        totalPages = Number.isFinite(pageCount) && pageCount > 0 ? Math.floor(pageCount) : 1;
        page += 1;
      } while (page <= totalPages);

      const normalized = invalidResponse
        ? []
        : combined.map((u) => {
            const normalizedRoles = getUserRoles(u);
            const members = Array.isArray(u.members) ? u.members : [];
            return {
              ...u,
              roles: normalizedRoles,
              username: typeof u.username === 'string' ? u.username : '',
              members,
            };
          });

      setUsers(normalized);
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil pengguna');
    } finally {
      setLoading(false);
    }
  };

  const fetchRoles = async () => {
    try {
      const res = await apiClient.get('/roles');
      if (Array.isArray(res.data)) {
        setRoles(res.data);
      } else {
        console.warn('Unexpected roles response', res.data);
        setRoles([]);
      }
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil role');
    }
  };

  const fetchTeams = async () => {
    try {
      const res = await apiClient.get('/teams');
      if (Array.isArray(res.data)) {
        setTeams(res.data);
      } else {
        console.warn('Unexpected teams response', res.data);
        setTeams([]);
      }
    } catch (err) {
      handleAxiosError(err, 'Gagal mengambil tim');
    }
  };
  const openEdit = useCallback(
    (u) => {
      openEditForm(u, (v) => {
        const members = Array.isArray(v.members) ? v.members : [];
        const memberships = members
          .map((member) => {
            const teamId =
              member?.teamId ||
              member?.team?.id ||
              member?.team?.teamId ||
              member?.team?.uuid ||
              member?.team_id;
            if (!teamId) return null;
            const leaderFlag =
              member?.isLeader ??
              member?.pivot?.isLeader ??
              member?.pivot?.is_leader ??
              member?.is_leader ??
              false;
            return {
              teamId,
              isLeader: Boolean(leaderFlag),
            };
          })
          .filter(Boolean);

        return {
          nama: v.nama,
          username: v.username || '',
          email: v.email,
          phone: v.phone || '',
          password: '',
          roles: getUserRoles(v),
          memberships,
        };
      });
    },
    [openEditForm]
  );

  const toggleMembership = useCallback(
    (teamId, checked) => {
      setForm((prev) => {
        const currentMemberships = Array.isArray(prev.memberships) ? prev.memberships : [];

        if (checked) {
          if (currentMemberships.some((membership) => membership.teamId === teamId)) {
            return prev;
          }
          return {
            ...prev,
            memberships: [...currentMemberships, { teamId, isLeader: false }],
          };
        }

        const filteredMemberships = currentMemberships.filter(
          (membership) => membership.teamId !== teamId
        );

        return {
          ...prev,
          memberships: filteredMemberships,
        };
      });
    },
    [setForm]
  );

  const toggleLeader = useCallback(
    (teamId, isLeader) => {
      setForm((prev) => {
        const currentMemberships = Array.isArray(prev.memberships) ? prev.memberships : [];
        const hasMembership = currentMemberships.some((membership) => membership.teamId === teamId);

        if (!hasMembership) {
          return prev;
        }

        const updatedMemberships = currentMemberships.map((membership) =>
          membership.teamId === teamId ? { ...membership, isLeader } : membership
        );

        return {
          ...prev,
          memberships: updatedMemberships,
        };
      });
    },
    [setForm]
  );

  const saveUser = async () => {
    const membershipsCount = Array.isArray(form.memberships)
      ? form.memberships.filter((m) => m && m.teamId).length
      : 0;
    const errs = {};
    if (!form.nama || !form.nama.trim()) errs.nama = 'Nama wajib diisi';
    if (!form.username || !form.username.trim()) errs.username = 'Username wajib diisi';
    if (!form.email || !form.email.trim()) errs.email = 'Email wajib diisi';
    else if (!emailRegex.test(form.email)) errs.email = 'Format email tidak valid';
    if (!form.phone || !form.phone.trim()) errs.phone = 'Nomor WhatsApp wajib diisi';
    else if (!phoneRegex.test(form.phone.trim()))
      errs.phone = 'Format nomor tidak valid. Gunakan 62xxxxxxxxxx (contoh: 6281234567890)';
    if (!editingUser && (!form.password || !form.password.trim()))
      errs.password = 'Password wajib diisi';
    if (!Array.isArray(form.roles) || form.roles.length === 0)
      errs.roles = 'Pilih minimal satu role';
    if (membershipsCount === 0) errs.memberships = 'Pilih minimal satu tim';
    setErrors(errs);
    setTouched({
      nama: true,
      username: true,
      email: true,
      phone: true,
      password: true,
      roles: true,
      memberships: true,
    });
    if (Object.keys(errs).length > 0) return;
    try {
      const memberships = Array.isArray(form.memberships)
        ? form.memberships
            .filter((membership) => membership && membership.teamId)
            .map((membership) => ({
              teamId: membership.teamId,
              isLeader: Boolean(membership.isLeader),
            }))
        : [];

      const payload = {
        nama: form.nama,
        username: form.username.trim(),
        email: form.email,
        phone: form.phone,
        roles: form.roles,
        memberships,
      };
      if (editingUser) {
        if (form.password) {
          payload.password = form.password;
        }
        await apiClient.put(`/users/${editingUser.id}`, payload);
      } else {
        payload.password = form.password;
        await apiClient.post('/users', payload);
      }
      closeForm();
      fetchUsers();
      showSuccess('Berhasil', 'Pengguna disimpan');
    } catch (err) {
      handleAxiosError(err, 'Gagal menyimpan pengguna');
    }
  };

  const deleteUser = useCallback(async (userToDelete) => {
    if (!userToDelete?.id) {
      showWarning('Tidak dapat menghapus', 'Data pengguna tidak valid.');
      return;
    }
    const preferredLabel =
      userToDelete?.nama || userToDelete?.username || userToDelete?.email || null;
    const userLabel = preferredLabel ? preferredLabel : null;
    const confirmationTitle = userLabel ? `Hapus pengguna "${userLabel}"?` : 'Hapus pengguna ini?';
    const result = await confirmDelete(confirmationTitle);
    if (!result.isConfirmed) return;
    try {
      await apiClient.delete(`/users/${userToDelete.id}`);
      fetchUsers();
      showSuccess('Dihapus', 'Pengguna berhasil dihapus');
    } catch (err) {
      handleAxiosError(err, 'Gagal menghapus pengguna');
    }
  }, []);

  const filtered = users.filter((u) => {
    const txt = `${u.nama ?? ''} ${u.username ?? ''} ${u.email ?? ''}`.toLowerCase();
    const matchQuery = txt.includes(query.toLowerCase());
    const userRoleList = getUserRoles(u);
    const matchRole =
      Array.isArray(selectedRoles) && selectedRoles.length > 0
        ? selectedRoles.some((r) => userRoleList.includes(r))
        : true;
    return matchQuery && matchRole;
  });

  const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;

  const columns = useMemo(
    () => [
      {
        Header: 'No',
        accessor: (_row, i) => (currentPage - 1) * pageSize + i + 1,
      },
      { Header: 'Nama', accessor: 'nama' },
      { Header: 'Username', accessor: 'username' },
      { Header: 'Email', accessor: 'email' },
      { Header: 'WhatsApp', accessor: 'phone' },
      {
        Header: 'Tim',
        accessor: (row) => {
          const names = Array.isArray(row.members)
            ? row.members
                .map(
                  (member) =>
                    member?.teamName ||
                    member?.team?.namaTim ||
                    member?.team?.nama ||
                    member?.team?.name
                )
                .filter(Boolean)
            : [];
          return names.length ? names.join(', ') : '-';
        },
      },
      {
        Header: 'Roles',
        accessor: (row) => {
          const normalizedRoles = getUserRoles(row);
          return normalizedRoles.length ? normalizedRoles.join(', ') : '-';
        },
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
              onClick={() => deleteUser(row.original)}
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
    [currentPage, pageSize, openEdit, deleteUser]
  );

  const roleOptions = useMemo(() => {
    const arr = Array.isArray(roles) ? roles : [];
    const unique = new Map();
    arr.forEach((role) => {
      const value =
        typeof role === 'string'
          ? role
          : typeof role?.name === 'string'
            ? role.name
            : typeof role?.value === 'string'
              ? role.value
              : '';
      if (!value) return;
      unique.set(value, { value, label: value });
    });
    return Array.from(unique.values());
  }, [roles]);

  const selectedRoleOptions = useMemo(
    () => roleOptions.filter((option) => selectedRoles.some((value) => value === option.value)),
    [roleOptions, selectedRoles]
  );

  // Align role filter style with native select style used in Master Kegiatan
  const roleFilterStyles = useMemo(() => {
    return {
      ...selectStyles,
      control: (base, state) => {
        const ctrl = selectStyles.control(base, state);
        return {
          ...ctrl,
          minHeight: 40,
          borderRadius: 12,
          borderColor: '#d1d5db',
          boxShadow: state.isFocused ? '0 0 0 2px #3b82f6' : ctrl.boxShadow,
        };
      },
      valueContainer: (base) => {
        const vc = selectStyles.valueContainer(base);
        return { ...vc, minHeight: 40 };
      },
    };
  }, []);

  if (!isAdmin) {
    return <div className="p-6 text-center">Anda tidak memiliki akses ke halaman ini.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-2">
        <div className="flex items-end gap-2 flex-wrap">
          <SearchInput
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari pengguna..."
            ariaLabel="Cari pengguna"
          />
          <div className="w-64 max-w-full">
            <Select
              inputId="role-filter"
              classNamePrefix="react-select"
              styles={roleFilterStyles}
              isMulti
              isClearable
              placeholder="Filter role..."
              options={roleOptions}
              value={selectedRoleOptions}
              onChange={(options) => {
                const values = Array.isArray(options) ? options.map((opt) => opt.value) : [];
                setSelectedRoles(values);
                setCurrentPage(1);
              }}
              menuPortalTarget={document.body}
              menuPosition="fixed"
              menuPlacement="auto"
              maxMenuHeight={260}
            />
          </div>
        </div>

        <Button
          onClick={openCreateForm}
          className="add-button w-full sm:w-auto justify-center"
          aria-label="Tambah Pengguna"
        >
          <Plus size={16} />
          <span className="text-sm font-semibold">Tambah</span>
        </Button>
      </div>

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
        <Modal
          onClose={closeForm}
          titleId="user-form-title"
          widthClass="w-full max-w-3xl"
          closeOnOverlayClick={false}
        >
          <div className="flex items-center justify-between mb-3">
            <h2 id="user-form-title" className="text-xl font-semibold">
              {editingUser ? 'Edit Pengguna' : 'Tambah Pengguna'}
            </h2>
            <p className="text-xs text-red-600 dark:text-red-500">* Wajib diisi</p>
          </div>

          <div className="space-y-2">
            <div>
              <Label htmlFor="nama">
                Nama <span className="text-red-500">*</span>
              </Label>
              <Input
                id="nama"
                type="text"
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                className="w-full border rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-700 dark:text-gray-100"
                onBlur={() => setTouched((t) => ({ ...t, nama: true }))}
                aria-invalid={Boolean(errors.nama) && Boolean(touched.nama)}
                aria-describedby="err-nama"
              />
              <FieldError id="err-nama" message={touched.nama ? errors.nama : ''} />
            </div>
            <div>
              <Label htmlFor="username">
                Username <span className="text-red-500">*</span>
              </Label>
              <Input
                id="username"
                type="text"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                className="w-full border rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-700 dark:text-gray-100"
                onBlur={() => setTouched((t) => ({ ...t, username: true }))}
                aria-invalid={Boolean(errors.username) && Boolean(touched.username)}
                aria-describedby="err-username"
              />
              <FieldError id="err-username" message={touched.username ? errors.username : ''} />
            </div>
            <div>
              <Label htmlFor="email">
                Email <span className="text-red-500">*</span>
              </Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full border rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-700 dark:text-gray-100"
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                aria-invalid={Boolean(errors.email) && Boolean(touched.email)}
                aria-describedby="err-email"
              />
              <FieldError id="err-email" message={touched.email ? errors.email : ''} />
            </div>
            <div>
              <Label htmlFor="phone">
                Nomor WhatsApp <span className="text-red-500">*</span>
              </Label>
              <Input
                id="phone"
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full border rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-700 dark:text-gray-100"
                onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
                aria-invalid={Boolean(errors.phone) && Boolean(touched.phone)}
                aria-describedby="err-phone"
              />
              <FieldError id="err-phone" message={touched.phone ? errors.phone : ''} />
            </div>
            <div>
              <Label className="mb-1">
                Tim <span className="text-red-500">*</span>
              </Label>
              <p className="text-xs text-gray-500 mb-2">
                Pilih minimal satu tim (centang setidaknya satu)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[40vh] overflow-y-auto pr-1">
                {teams.length === 0 && (
                  <p className="text-sm text-gray-500">Belum ada tim tersedia.</p>
                )}
                {teams.map((team) => {
                  const membership = Array.isArray(form.memberships)
                    ? form.memberships.find((item) => item.teamId === team.id)
                    : null;
                  const teamCheckboxId = `team-${team.id}`;
                  const leaderCheckboxId = `leader-${team.id}`;

                  return (
                    <div
                      key={team.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-gray-200 px-3 py-2 dark:border-gray-600"
                    >
                      <label htmlFor={teamCheckboxId} className="flex items-center gap-2 text-sm">
                        <input
                          id={teamCheckboxId}
                          type="checkbox"
                          checked={Boolean(membership)}
                          onChange={(e) => toggleMembership(team.id, e.target.checked)}
                          className="h-4 w-4"
                        />
                        <span>{team.namaTim || team.name}</span>
                      </label>
                      {membership && (
                        <label
                          htmlFor={leaderCheckboxId}
                          className="flex items-center gap-2 text-sm"
                        >
                          <input
                            id={leaderCheckboxId}
                            type="checkbox"
                            checked={Boolean(membership.isLeader)}
                            onChange={(e) => toggleLeader(team.id, e.target.checked)}
                            className="h-4 w-4"
                          />
                          <span>{`Ketua ${team.namaTim || team.name}`}</span>
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
              <FieldError
                id="err-memberships"
                message={touched.memberships ? errors.memberships : ''}
              />
            </div>
            <div>
              <Label htmlFor="password">
                Password <span className="text-red-500">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full border rounded px-3 py-2 pr-10 bg-white text-gray-900 dark:bg-gray-700 dark:text-gray-100"
                  onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                  aria-invalid={
                    Boolean(errors.password) && Boolean(touched.password) && !editingUser
                  }
                  aria-describedby="err-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 dark:text-gray-300 dark:hover:text-gray-100"
                  title={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
              {!editingUser && (
                <FieldError id="err-password" message={touched.password ? errors.password : ''} />
              )}
            </div>
            <div>
              <Label htmlFor="roles">
                Role <span className="text-red-500">*</span>
              </Label>
              <Select
                inputId="roles"
                classNamePrefix="react-select"
                styles={selectStyles}
                isMulti
                placeholder="Pilih role..."
                options={roleOptions}
                value={roleOptions.filter((option) => form.roles.includes(option.value))}
                onChange={(options) => {
                  const values = Array.isArray(options) ? options.map((opt) => opt.value) : [];
                  setForm({ ...form, roles: values });
                }}
                menuPortalTarget={document.body}
                onBlur={() => setTouched((t) => ({ ...t, roles: true }))}
              />
              <FieldError id="err-roles" message={touched.roles ? errors.roles : ''} />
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
              <Button onClick={saveUser}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
