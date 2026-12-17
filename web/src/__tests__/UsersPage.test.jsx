import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';

import { useAuth } from '../pages/auth/useAuth';
import UsersPage from '../pages/users/UsersPage';

jest.mock('axios');
jest.mock('../pages/auth/useAuth');
jest.mock('../components/ui/DataTable', () => {
  const React = require('react');

  return {
    __esModule: true,
    default: ({ columns = [], data = [] }) => {
      const actionColumn = columns.find((col) => col.Header === 'Aksi');

      return (
        <table data-testid="data-table" data-json={JSON.stringify(data)}>
          <tbody>
            {data.map((row, rowIndex) => (
              <tr key={row.id ?? rowIndex}>
                {columns.map((column, colIndex) => {
                  const key = `${row.id ?? rowIndex}-${colIndex}`;

                  if (column.Header === 'Aksi' && actionColumn?.Cell) {
                    return (
                      <td key={key} data-testid={`actions-${row.id ?? rowIndex}`}>
                        {actionColumn.Cell({ row: { original: row } })}
                      </td>
                    );
                  }

                  const accessor = column.accessor;
                  let value = null;

                  if (typeof accessor === 'function') {
                    value = accessor(row, rowIndex);
                  } else if (typeof accessor === 'string') {
                    value = row[accessor];
                  }

                  return <td key={key}>{value}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      );
    },
  };
});
jest.mock('../components/SearchInput', () => () => <div />);
jest.mock('../components/Pagination', () => () => <div />);
jest.mock('../components/ui/SelectDataShow', () => {
  const React = require('react');
  function SelectDataShow({ setPageSize }) {
    React.useEffect(() => {
      if (typeof setPageSize === 'function') {
        setPageSize(50);
      }
    }, [setPageSize]);
    return <div />;
  }
  return {
    __esModule: true,
    default: SelectDataShow,
  };
});
jest.mock('../components/ui/TableSkeleton', () => () => <div />);

beforeEach(() => {
  jest.clearAllMocks();
  useAuth.mockReturnValue({ user: { roles: ['admin'] } });
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const getTableData = () => {
  const table = screen.queryByTestId('data-table');
  if (!table) return [];
  const json = table.dataset.json || '[]';
  return JSON.parse(json);
};

test('handles non-array responses from /users', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/users') return Promise.resolve({ data: {} });
    if (url === '/teams') return Promise.resolve({ data: [] });
    if (url === '/roles') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  render(<UsersPage />);

  await waitFor(() => expect(axios.get).toHaveBeenCalledWith('/users', { params: { page: 1 } }));
  await waitFor(() => expect(getTableData()).toEqual([]));
  await waitFor(() => expect(warn).toHaveBeenCalledWith('Unexpected users response', {}));

  warn.mockRestore();
});

test('handles non-array responses from /roles', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/roles') return Promise.resolve({ data: {} });
    if (url === '/teams') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  render(<UsersPage />);

  await waitFor(() => expect(axios.get).toHaveBeenCalledWith('/roles'));

  await screen.findByText('Filter role...');

  await waitFor(() => expect(warn).toHaveBeenCalledWith('Unexpected roles response', {}));

  warn.mockRestore();
});

test('fetches teams and renders membership controls', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/teams') return Promise.resolve({ data: [{ id: '1', namaTim: 'Team A' }] });
    if (url === '/roles') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });

  render(<UsersPage />);

  await waitFor(() => expect(axios.get).toHaveBeenCalledWith('/teams'));

  await userEvent.click(screen.getByRole('button', { name: /Tambah Pengguna/i }));
  const teamCheckbox = await screen.findByRole('checkbox', { name: 'Team A' });
  expect(teamCheckbox).not.toBeChecked();

  await userEvent.click(teamCheckbox);
  const leaderCheckbox = await screen.findByRole('checkbox', { name: 'Ketua Team A' });
  expect(leaderCheckbox).not.toBeChecked();
});

test('fetchUsers aggregates paginated responses', async () => {
  const pageOne = Array.from({ length: 10 }, (_, i) => ({
    id: `user-${i + 1}`,
    nama: `User ${i + 1}`,
  }));
  const pageTwo = Array.from({ length: 5 }, (_, i) => ({
    id: `user-${i + 11}`,
    nama: `User ${i + 11}`,
  }));
  axios.get.mockImplementation((url, config) => {
    if (url === '/users') {
      const page = config?.params?.page ?? 1;
      if (page === 1) {
        return Promise.resolve({ data: { data: pageOne, meta: { totalPages: 2 } } });
      }
      if (page === 2) {
        return Promise.resolve({ data: { data: pageTwo, meta: { totalPages: 2 } } });
      }
    }
    if (url === '/teams' || url === '/roles') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });

  render(<UsersPage />);

  await waitFor(() => {
    const data = getTableData();
    expect(data).toHaveLength(15);
  });

  const userCalls = axios.get.mock.calls.filter(([url]) => url === '/users');
  expect(userCalls).toHaveLength(2);
  expect(userCalls[0][1]).toEqual({ params: { page: 1 } });
  expect(userCalls[1][1]).toEqual({ params: { page: 2 } });

  const finalData = getTableData();
  expect(finalData[0].nama).toBe('User 1');
  expect(finalData[14].nama).toBe('User 15');
});

test('renders badge payload with all roles per user', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/users')
      return Promise.resolve({
        data: [
          {
            id: '1',
            nama: 'User Multi',
            email: 'multi@example.com',
            phone: '08123',
            roles: ['admin', 'ketua', 'anggota'],
          },
        ],
      });
    if (url === '/teams' || url === '/roles') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });

  render(<UsersPage />);

  await waitFor(() => expect(getTableData()).toHaveLength(1));

  const [row] = getTableData();
  expect(row.roles).toEqual(['admin', 'ketua', 'anggota']);
});

test('create form submits roles as array when selecting multiple options', async () => {
  const user = userEvent.setup();
  axios.get.mockImplementation((url) => {
    if (url === '/users') return Promise.resolve({ data: [] });
    if (url === '/teams')
      return Promise.resolve({ data: [{ id: 'team-1', namaTim: 'Team Biru' }] });
    if (url === '/roles')
      return Promise.resolve({
        data: [
          { id: 'admin', name: 'admin' },
          { id: 'ketua', name: 'ketua' },
          { id: 'anggota', name: 'anggota' },
        ],
      });
    return Promise.resolve({ data: [] });
  });
  axios.post.mockResolvedValue({});

  render(<UsersPage />);

  await waitFor(() => expect(axios.get).toHaveBeenCalledWith('/roles'));

  await user.click(screen.getByRole('button', { name: /Tambah Pengguna/i }));

  await user.type(screen.getByLabelText(/Nama/i), 'Alicia Admin');
  await user.type(screen.getByLabelText(/Username/i), 'alicia');
  await user.type(screen.getByLabelText(/Email/i), 'alicia@example.com');
  await user.type(screen.getByLabelText(/Nomor WhatsApp/i), '628123456789');
  await user.type(screen.getByLabelText(/Password/i), 'password123');

  await user.click(screen.getByRole('checkbox', { name: 'Team Biru' }));
  await user.click(screen.getByRole('checkbox', { name: 'Ketua Team Biru' }));

  const roleSelect = screen.getByLabelText(/Role/i);
  await user.click(roleSelect);
  await user.click(await screen.findByRole('option', { name: 'admin' }));
  await user.click(roleSelect);
  await user.click(await screen.findByRole('option', { name: 'ketua' }));

  await user.click(screen.getByRole('button', { name: /Simpan/i }));

  expect(axios.post).toHaveBeenCalledWith(
    '/users',
    expect.objectContaining({
      nama: 'Alicia Admin',
      username: 'alicia',
      email: 'alicia@example.com',
      phone: '628123456789',
      roles: ['admin', 'ketua'],
      memberships: [{ teamId: 'team-1', isLeader: true }],
    })
  );
});

test('update form preserves memberships and leader flags', async () => {
  const user = userEvent.setup();
  axios.get.mockImplementation((url) => {
    if (url === '/users')
      return Promise.resolve({
        data: [
          {
            id: '1',
            nama: 'User Lama',
            username: 'user-lama',
            email: 'lama@example.com',
            phone: '62811111111',
            roles: ['ketua'],
            members: [
              {
                teamId: 'team-1',
                isLeader: true,
                team: { id: 'team-1', namaTim: 'Tim Lama' },
              },
              {
                teamId: 'team-2',
                isLeader: false,
                team: { id: 'team-2', namaTim: 'Tim Baru' },
              },
            ],
          },
        ],
      });
    if (url === '/teams')
      return Promise.resolve({
        data: [
          { id: 'team-1', namaTim: 'Tim Lama' },
          { id: 'team-2', namaTim: 'Tim Baru' },
        ],
      });
    if (url === '/roles')
      return Promise.resolve({
        data: [
          { id: 'admin', name: 'admin' },
          { id: 'ketua', name: 'ketua' },
          { id: 'anggota', name: 'anggota' },
        ],
      });
    return Promise.resolve({ data: [] });
  });
  axios.put.mockResolvedValue({});

  render(<UsersPage />);

  await waitFor(() => expect(getTableData()).toHaveLength(1));

  await user.click(screen.getByRole('button', { name: /Edit/i }));

  const modal = await screen.findByRole('dialog');

  expect(await within(modal).findByText('ketua')).toBeInTheDocument();

  const teamLamaCheckbox = await within(modal).findByRole('checkbox', { name: 'Tim Lama' });
  const teamBaruCheckbox = within(modal).getByRole('checkbox', { name: 'Tim Baru' });
  expect(teamLamaCheckbox).toBeChecked();
  expect(teamBaruCheckbox).toBeChecked();

  const leaderLamaCheckbox = within(modal).getByRole('checkbox', { name: 'Ketua Tim Lama' });
  const leaderBaruCheckbox = within(modal).getByRole('checkbox', { name: 'Ketua Tim Baru' });
  expect(leaderLamaCheckbox).toBeChecked();
  expect(leaderBaruCheckbox).not.toBeChecked();

  await user.click(leaderBaruCheckbox);
  const roleSelect = within(modal).getByLabelText(/Role/i);
  await user.click(roleSelect);
  await user.click(await screen.findByRole('option', { name: 'anggota' }));

  await user.click(screen.getByRole('button', { name: /Simpan/i }));

  expect(axios.put).toHaveBeenCalledWith(
    '/users/1',
    expect.objectContaining({
      roles: ['ketua', 'anggota'],
      nama: 'User Lama',
      username: 'user-lama',
      email: 'lama@example.com',
      memberships: [
        { teamId: 'team-1', isLeader: true },
        { teamId: 'team-2', isLeader: true },
      ],
    })
  );
});

test('renders combined team names in the table', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/users')
      return Promise.resolve({
        data: [
          {
            id: '1',
            nama: 'User Tim Ganda',
            email: 'multi@teams.com',
            members: [
              { teamId: 'team-1', teamName: 'Team Alpha' },
              { teamId: 'team-2', team: { namaTim: 'Team Beta' } },
            ],
          },
        ],
      });
    if (url === '/teams' || url === '/roles') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });

  render(<UsersPage />);

  await waitFor(() => expect(getTableData()).toHaveLength(1));

  expect(screen.getByText('Team Alpha, Team Beta')).toBeInTheDocument();
});
