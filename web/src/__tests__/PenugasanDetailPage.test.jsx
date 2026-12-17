import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';

import PenugasanDetailPage from '../pages/penugasan/PenugasanDetailPage';

jest.mock('axios');

const mockNavigate = jest.fn();
const mockShowWarning = jest.fn();
const mockShowSuccess = jest.fn();
const mockShowError = jest.fn();
const mockConfirmDelete = jest.fn();
const mockConfirmCancel = jest.fn();
const mockHandleAxiosError = jest.fn();
const mockConfirmAlert = jest.fn(() => Promise.resolve({ isConfirmed: true }));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
  useParams: () => ({ id: '1' }),
}));

jest.mock('../pages/auth/useAuth', () => ({
  useAuth: () => ({ user: { id: 1, roles: ['admin'], nama: 'Admin User' } }),
}));

jest.mock('../utils/alerts', () => ({
  showSuccess: (...args) => mockShowSuccess(...args),
  showError: (...args) => mockShowError(...args),
  showWarning: (...args) => mockShowWarning(...args),
  confirmDelete: (...args) => mockConfirmDelete(...args),
  confirmCancel: (...args) => mockConfirmCancel(...args),
  handleAxiosError: (...args) => mockHandleAxiosError(...args),
}));

jest.mock('../utils/confirmAlert', () => ({
  __esModule: true,
  default: (...args) => mockConfirmAlert(...args),
}));

afterEach(() => {
  jest.clearAllMocks();
});

const assignmentDetail = {
  id: 1,
  kegiatanId: 1,
  pegawaiId: 1,
  deskripsi: 'Uraian tugas',
  minggu: 1,
  bulan: 1,
  tahun: 2024,
  status: 'SEDANG_DIKERJAKAN',
  progressPercent: 80,
  progressNote: '',
  kegiatan: { teamId: 1, namaKegiatan: 'Kegiatan A', team: { id: 1, namaTim: 'Tim A' } },
};

const laporanList = [
  { id: 11, tanggal: '2024-01-04', progressPercent: 50 },
  { id: 12, tanggal: '2024-01-05', progressPercent: 70 },
];

const mockGetImplementation = (url) => {
  if (url === '/penugasan/1') {
    return Promise.resolve({ data: assignmentDetail });
  }
  if (url === '/laporan-harian/penugasan/1') {
    return Promise.resolve({ data: laporanList });
  }
  if (url.startsWith('/users')) {
    return Promise.resolve({ data: [], lastPage: 1 });
  }
  if (url.startsWith('/master-kegiatan')) {
    return Promise.resolve({ data: [] });
  }
  return Promise.resolve({ data: [] });
};

test('blocks laporan penugasan when progres mundur', async () => {
  axios.get.mockImplementation(mockGetImplementation);
  axios.post.mockResolvedValue({});
  axios.put.mockResolvedValue({});

  render(<PenugasanDetailPage />);

  const addReportButton = await screen.findByRole('button', { name: /tambah laporan/i });
  fireEvent.click(addReportButton);

  fireEvent.change(await screen.findByLabelText(/deskripsi kegiatan/i), {
    target: { value: 'Deskripsi harian' },
  });
  fireEvent.change(screen.getByLabelText(/capaian kegiatan/i), {
    target: { value: 'Capaian harian' },
  });
  fireEvent.change(screen.getByLabelText(/^Tanggal/i), {
    target: { value: '2024-01-06' },
  });
  fireEvent.change(screen.getByLabelText(/progres penugasan/i), {
    target: { value: '60' },
  });

  fireEvent.click(screen.getByRole('button', { name: /simpan/i }));

  await waitFor(() =>
    expect(mockShowWarning).toHaveBeenCalledWith(
      'Progres tidak valid',
      expect.stringContaining('70%')
    )
  );
  expect(axios.post).not.toHaveBeenCalled();
});
