import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';

import TugasTambahanDetailPage from '../pages/tambahan/TugasTambahanDetailPage';

jest.mock('axios');

const BASE_URL = process.env.BASE_URL || 'https://semakin.databenuanta.id';

const mockNavigate = jest.fn();

const mockConfirmAlert = jest.fn(() => Promise.resolve({ isConfirmed: true }));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
  useParams: () => ({ id: '1' }),
}));

const mockShowSuccess = jest.fn();
const mockConfirmDelete = jest.fn();
const mockShowError = jest.fn();
const mockShowWarning = jest.fn();
const mockHandleAxiosError = jest.fn((error, defaultMessage) => {
  const message = error?.response?.data?.message || defaultMessage;
  mockShowError('Error', message);
});

jest.mock('../utils/alerts', () => ({
  showSuccess: (...args) => mockShowSuccess(...args),
  confirmDelete: (...args) => mockConfirmDelete(...args),
  confirmCancel: jest.fn(),
  handleAxiosError: (...args) => mockHandleAxiosError(...args),
  showError: (...args) => mockShowError(...args),
  showWarning: (...args) => mockShowWarning(...args),
}));

jest.mock(
  '../utils/confirmAlert',
  () =>
    (...args) =>
      mockConfirmAlert(...args)
);

jest.mock('../pages/auth/useAuth', () => ({
  useAuth: () => ({ user: { id: 1, roles: ['admin'], nama: 'Admin User' } }),
}));

afterEach(() => {
  jest.clearAllMocks();
  mockConfirmAlert.mockClear();
});

test('renders fields in correct order with grid layout', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/tugas-tambahan/1') {
      return Promise.resolve({
        data: {
          kegiatanId: 1,
          userId: 1,
          tanggal: '2024-01-01',
          status: 'BELUM',
          nama: 'Test',
          deskripsi: 'Desc',
          progressPercent: 75,
          kegiatan: { team: { namaTim: 'Tim A' } },
          tanggalSelesai: '2024-01-05',
          buktiLink: BASE_URL,
        },
      });
    }
    if (url.startsWith('/master-kegiatan')) {
      return Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: [] });
  });

  render(<TugasTambahanDetailPage />);

  const grid = await screen.findByTestId('detail-grid');
  expect(grid).toHaveClass('grid', 'sm:grid-cols-2', 'lg:grid-cols-3');
  expect(grid.textContent).toMatch(
    /Kegiatan.*Deskripsi Penugasan.*Tim.*Pegawai.*Waktu.*Status.*Progres Tugas/s
  );
  expect(grid.textContent).toMatch(/Minggu\s*1.*Januari\s*2024/);
  expect(grid.textContent).not.toMatch(/Tanggal Selesai|Bukti/);
  expect(screen.getByText('Admin User')).toBeInTheDocument();
  expect(grid.textContent).toMatch(/Minggu\s*1/);
  expect(grid.textContent).toMatch(/Januari\s*2024/);
  expect(screen.getByRole('progressbar', { name: /progress 75%/i })).toBeInTheDocument();
  expect(screen.getByText(/Tanggal Selesai/)).toBeInTheDocument();
  expect(screen.getAllByText(/Bukti/).length).toBeGreaterThan(0);
});

test('renders progress indicator with fallback value when progress is missing', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/tugas-tambahan/1') {
      return Promise.resolve({
        data: {
          kegiatanId: 1,
          userId: 1,
          tanggal: '2024-01-01',
          status: 'BELUM',
          nama: 'Test',
          deskripsi: 'Desc',
          kegiatan: { team: { namaTim: 'Tim A' } },
        },
      });
    }
    if (url.startsWith('/master-kegiatan')) {
      return Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: [] });
  });

  render(<TugasTambahanDetailPage />);

  const progressbar = await screen.findByRole('progressbar', {
    name: /progress 0%/i,
  });
  expect(progressbar).toBeInTheDocument();
});

test('does not show period or status inputs in edit mode', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/tugas-tambahan/1') {
      return Promise.resolve({
        data: {
          kegiatanId: 1,
          userId: 1,
          tanggal: '2024-01-01',
          status: 'BELUM',
          nama: 'Test',
          kegiatan: {
            id: 1,
            namaKegiatan: 'Keg A',
            teamId: 1,
            team: { namaTim: 'Tim A' },
          },
          deskripsi: 'Desc',
        },
      });
    }
    if (url.startsWith('/master-kegiatan')) {
      return Promise.resolve({ data: [{ id: 1, namaKegiatan: 'Kegiatan A' }] });
    }
    return Promise.resolve({ data: [] });
  });

  render(<TugasTambahanDetailPage />);

  const editButton = await screen.findByRole('button', { name: /edit/i });
  fireEvent.click(editButton);

  await waitFor(() => {
    expect(screen.queryByLabelText(/periode/i)).not.toBeInTheDocument();
  });
  expect(screen.queryByLabelText(/tanggal/i)).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/^status/i)).not.toBeInTheDocument();
});

test('navigates to list with success state after deletion', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/tugas-tambahan/1') {
      return Promise.resolve({
        data: {
          kegiatanId: 1,
          userId: 1,
          tanggal: '2024-01-01',
          status: 'BELUM',
          nama: 'Test',
          kegiatan: { team: { namaTim: 'Tim A' } },
        },
      });
    }
    if (url.startsWith('/master-kegiatan')) {
      return Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: [] });
  });
  axios.delete.mockResolvedValue({});
  mockConfirmDelete.mockResolvedValue({ isConfirmed: true });

  render(<TugasTambahanDetailPage />);
  const deleteButton = await screen.findByRole('button', { name: /hapus/i });

  fireEvent.click(deleteButton);

  await waitFor(() =>
    expect(mockNavigate).toHaveBeenCalledWith('/tugas-tambahan', {
      state: { success: 'Kegiatan dihapus' },
    })
  );
  expect(mockShowSuccess).not.toHaveBeenCalled();
});

test('shows backend error message when deletion fails', async () => {
  const backendMessage = 'Backend error';

  axios.get.mockImplementation((url) => {
    if (url === '/tugas-tambahan/1') {
      return Promise.resolve({
        data: {
          kegiatanId: 1,
          userId: 1,
          tanggal: '2024-01-01',
          status: 'BELUM',
          nama: 'Test',
          kegiatan: { team: { namaTim: 'Tim A' } },
        },
      });
    }
    if (url.startsWith('/master-kegiatan')) {
      return Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: [] });
  });
  axios.delete.mockRejectedValue({
    response: { status: 400, data: { message: backendMessage } },
  });
  mockConfirmDelete.mockResolvedValue({ isConfirmed: true });

  render(<TugasTambahanDetailPage />);
  const deleteButton = await screen.findByRole('button', { name: /hapus/i });

  fireEvent.click(deleteButton);

  await waitFor(() =>
    expect(mockShowError).toHaveBeenCalledWith(
      'Gagal',
      'Harap hapus laporan harian terlebih dahulu!'
    )
  );
  expect(axios.delete).toHaveBeenCalledWith('/tugas-tambahan/1', {
    suppressToast: true,
  });
  expect(mockHandleAxiosError).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(mockShowSuccess).not.toHaveBeenCalled();
});

test('submits progress percent when saving laporan harian', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/tugas-tambahan/1') {
      return Promise.resolve({
        data: {
          kegiatanId: 1,
          userId: 1,
          tanggal: '2024-01-01',
          status: 'SEDANG_DIKERJAKAN',
          nama: 'Test',
          kegiatan: { team: { namaTim: 'Tim A' } },
          progressPercent: 20,
          progressNote: '',
        },
      });
    }
    if (url.startsWith('/master-kegiatan')) {
      return Promise.resolve({ data: [] });
    }
    if (url === '/laporan-harian/tambahan/1') {
      return Promise.resolve({ data: [] });
    }
    if (url === '/teams/all') {
      return Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: [] });
  });
  axios.post.mockResolvedValue({});

  render(<TugasTambahanDetailPage />);

  const addButton = await screen.findByRole('button', {
    name: /tambah laporan/i,
  });
  fireEvent.click(addButton);

  const progressInput = await screen.findByLabelText(/progres tugas/i);
  expect(progressInput).toHaveAttribute('type', 'number');

  fireEvent.change(screen.getByLabelText(/deskripsi kegiatan/i), {
    target: { value: 'Deskripsi' },
  });
  fireEvent.change(screen.getByLabelText(/capaian kegiatan/i), {
    target: { value: 'Capaian' },
  });
  fireEvent.change(progressInput, { target: { value: '75' } });

  fireEvent.click(screen.getByRole('button', { name: /simpan/i }));

  await waitFor(() => expect(axios.post).toHaveBeenCalled());
  expect(axios.post).toHaveBeenCalledWith(
    '/laporan-harian/batch',
    expect.objectContaining({
      assignmentType: 'extra',
      tambahanId: '1',
      progressPercent: 75,
      progressNote: '',
    })
  );
});

test('prevents saving laporan when progress goes backward', async () => {
  axios.get.mockImplementation((url) => {
    if (url === '/tugas-tambahan/1') {
      return Promise.resolve({
        data: {
          kegiatanId: 1,
          userId: 1,
          tanggal: '2024-01-01',
          status: 'SEDANG_DIKERJAKAN',
          nama: 'Test',
          kegiatan: { team: { namaTim: 'Tim A' } },
          progressPercent: 70,
        },
      });
    }
    if (url.startsWith('/master-kegiatan')) {
      return Promise.resolve({ data: [] });
    }
    if (url === '/laporan-harian/tambahan/1') {
      return Promise.resolve({
        data: [
          { id: 1, tanggal: '2024-01-01', progressPercent: 30 },
          { id: 2, tanggal: '2024-01-02', progressPercent: 60 },
        ],
      });
    }
    if (url === '/teams/all') {
      return Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: [] });
  });
  axios.post.mockResolvedValue({});

  render(<TugasTambahanDetailPage />);

  const addButton = await screen.findByRole('button', {
    name: /tambah laporan/i,
  });
  fireEvent.click(addButton);

  fireEvent.change(screen.getByLabelText(/deskripsi kegiatan/i), {
    target: { value: 'Deskripsi' },
  });
  fireEvent.change(screen.getByLabelText(/capaian kegiatan/i), {
    target: { value: 'Capaian' },
  });
  fireEvent.change(screen.getByLabelText(/^Tanggal/i), {
    target: { value: '2024-01-03' },
  });
  fireEvent.change(screen.getByLabelText(/progres tugas/i), {
    target: { value: '40' },
  });

  fireEvent.click(screen.getByRole('button', { name: /simpan/i }));

  await waitFor(() =>
    expect(mockShowWarning).toHaveBeenCalledWith(
      'Progres tidak valid',
      expect.stringContaining('60%')
    )
  );
  expect(axios.post).not.toHaveBeenCalled();
});
