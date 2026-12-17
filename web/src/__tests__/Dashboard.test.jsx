import { render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';

import { useAuth } from '../pages/auth/useAuth';
import Dashboard from '../pages/dashboard/Dashboard';
import { STATUS } from '../utils/status';

jest.mock('axios');
jest.mock('../pages/auth/useAuth');
jest.mock('../pages/dashboard/components/StatsSummary', () => () => <div />);
jest.mock('../pages/dashboard/components/MonitoringTabs', () => {
  const DailyOverview = require('../pages/dashboard/components/DailyOverview').default;
  return {
    __esModule: true,
    default: ({ dailyData }) => <DailyOverview data={dailyData} />,
  };
});
jest.mock('recharts', () => {
  const createElement =
    (role) =>
    ({ children, ...props }) => (
      <div data-mock-role={role} {...props}>
        {children}
      </div>
    );

  return {
    __esModule: true,
    ResponsiveContainer: createElement('ResponsiveContainer'),
    LineChart: createElement('LineChart'),
    Line: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    Legend: () => null,
    XAxis: () => null,
    YAxis: () => null,
  };
});

const mockedUseAuth = useAuth;

beforeAll(() => {
  jest.useFakeTimers().setSystemTime(new Date('2024-04-15T00:00:00.000Z'));
});

afterAll(() => {
  jest.useRealTimers();
});

afterEach(() => {
  jest.clearAllMocks();
});

test('dates with reports appear green', async () => {
  mockedUseAuth.mockReturnValue({ user: { roles: ['anggota'] } });
  axios.get.mockImplementation((url) => {
    if (url === '/monitoring/harian') {
      return Promise.resolve({
        data: [{ tanggal: '2024-04-02T00:00:00.000Z', adaKegiatan: true }],
      });
    }
    if (url === '/monitoring/mingguan') {
      return Promise.resolve({
        data: {
          tanggal: '2024-04-01 - 2024-04-07',
          detail: [],
          totalSelesai: 0,
          totalTugas: 0,
          totalProgress: 0,
        },
      });
    }
    if (url === '/monitoring/bulanan') {
      return Promise.resolve({ data: [] });
    }
    if (url === '/monitoring/penugasan/minggu') {
      return Promise.resolve({ data: {} });
    }
    return Promise.resolve({ data: [] });
  });

  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );

  const dayText = await screen.findByText(/02 April 2024/);
  const dayBox = dayText.parentElement;
  expect(dayBox).toHaveClass('bg-green-100');
});

test('admin sees strategic management dashboard', async () => {
  mockedUseAuth.mockReturnValue({ user: { roles: ['admin'], nama: 'Admin' } });
  axios.get.mockImplementation((url) => {
    if (url === '/teams/all') {
      return Promise.resolve({
        data: [
          {
            id: 1,
            namaTim: 'Tim A',
            members: [{ user: { id: 10, nama: 'Pegawai A', role: 'anggota' } }],
          },
        ],
      });
    }
    if (url === '/penugasan') {
      return Promise.resolve({
        data: [
          {
            id: 1,
            kegiatan: { namaKegiatan: 'Project Strategis' },
            status: STATUS.BELUM,
            pegawaiId: 10,
          },
          {
            id: 2,
            kegiatan: { namaKegiatan: 'Project Strategis' },
            status: STATUS.SELESAI_DIKERJAKAN,
            pegawaiId: 10,
          },
        ],
      });
    }
    if (url === '/monitoring/mingguan/all') {
      return Promise.resolve({ data: [{ userId: 10, total: 5, selesai: 3 }] });
    }
    if (url === '/monitoring/bulanan/all') {
      return Promise.resolve({ data: [{ userId: 10, total: 20, selesai: 15 }] });
    }
    if (url === '/monitoring/bulanan/matrix') {
      return Promise.resolve({
        data: [
          {
            userId: 10,
            months: Array.from({ length: 12 }, () => ({ persen: 70 })),
          },
        ],
      });
    }
    return Promise.resolve({ data: [] });
  });

  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );

  expect(await screen.findByText(/Dashboard Strategis/i)).toBeInTheDocument();
  const projectTexts = await screen.findAllByText(/Project Strategis/);
  expect(projectTexts.length).toBeGreaterThan(0);
  expect(await screen.findByTestId('trends-chart')).toBeInTheDocument();
});

test('pimpinan with additional roles still sees management dashboard', async () => {
  mockedUseAuth.mockReturnValue({
    user: { roles: ['ketua', 'pimpinan'], nama: 'Pimpinan' },
  });
  axios.get.mockImplementation((url) => {
    if (url === '/teams/all') {
      return Promise.resolve({
        data: [
          {
            id: 2,
            namaTim: 'Tim B',
            members: [{ user: { id: 20, nama: 'Pegawai B', role: 'anggota' } }],
          },
        ],
      });
    }
    if (url === '/penugasan') {
      return Promise.resolve({
        data: [
          {
            id: 3,
            kegiatan: { namaKegiatan: 'Program Tahunan' },
            status: STATUS.BELUM,
            pegawaiId: 20,
          },
        ],
      });
    }
    if (url === '/monitoring/mingguan/all') {
      return Promise.resolve({ data: [{ userId: 20, total: 4, selesai: 2 }] });
    }
    if (url === '/monitoring/bulanan/all') {
      return Promise.resolve({ data: [{ userId: 20, total: 12, selesai: 9 }] });
    }
    if (url === '/monitoring/bulanan/matrix') {
      return Promise.resolve({
        data: [
          {
            userId: 20,
            months: Array.from({ length: 12 }, () => ({ persen: 80 })),
          },
        ],
      });
    }
    return Promise.resolve({ data: [] });
  });

  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );

  expect(await screen.findByText(/Dashboard Strategis/i)).toBeInTheDocument();
});

test('shows skeleton placeholder when trend data is unavailable', async () => {
  mockedUseAuth.mockReturnValue({ user: { roles: ['admin'], nama: 'Admin' } });
  axios.get.mockImplementation((url) => {
    if (url === '/teams/all') {
      return Promise.resolve({ data: [] });
    }
    if (url === '/penugasan') {
      return Promise.resolve({ data: [] });
    }
    if (url === '/monitoring/mingguan/all') {
      return Promise.resolve({ data: [] });
    }
    if (url === '/monitoring/bulanan/all') {
      return Promise.resolve({ data: [] });
    }
    if (url === '/monitoring/bulanan/matrix') {
      return Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: [] });
  });

  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );

  expect(await screen.findByTestId('trends-skeleton')).toBeInTheDocument();
});
