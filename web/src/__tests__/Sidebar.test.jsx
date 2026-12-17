import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { useAuth } from '../pages/auth/useAuth';
import Sidebar from '../pages/layout/Sidebar';

jest.mock('../pages/auth/useAuth');

const mockedUseAuth = useAuth;

describe('Sidebar menu structure', () => {
  test.each([['admin'], ['pimpinan'], ['ketua'], ['anggota']])(
    'role %s sees Panduan link',
    (role) => {
      mockedUseAuth.mockReturnValue({ user: { roles: [role] } });
      render(
        <MemoryRouter>
          <Sidebar setSidebarOpen={() => {}} />
        </MemoryRouter>
      );
      expect(screen.getByText(/Panduan/i)).toBeVisible();
    }
  );

  test('admin sees sections in order with dividers', () => {
    mockedUseAuth.mockReturnValue({ user: { roles: ['admin'] } });
    render(
      <MemoryRouter>
        <Sidebar setSidebarOpen={() => {}} />
      </MemoryRouter>
    );

    const nav = screen.getByRole('navigation');
    const linkTexts = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(linkTexts).toEqual([
      'Dashboard',
      'Tugas Mingguan',
      'Tugas Tambahan',
      'Laporan Harian',
      'Monitoring',
      'Keterlambatan',
      'Master Kegiatan',
      'Kelola Pengguna',
      'Kelola Tim',
      'Panduan',
    ]);

    const dataPegawaiHeading = screen.getByText('Data Pegawai');
    const monitoringHeading = screen.getByText('Monitoring', { selector: 'div' });
    const masterHeading = screen.getByText('Master');
    const lainnyaHeading = screen.getByText('Lainnya');

    expect(dataPegawaiHeading.previousElementSibling).toBeInstanceOf(HTMLHRElement);
    expect(monitoringHeading.previousElementSibling).toBeInstanceOf(HTMLHRElement);
    expect(masterHeading.previousElementSibling).toBeInstanceOf(HTMLHRElement);
    expect(lainnyaHeading.previousElementSibling).toBeInstanceOf(HTMLHRElement);
  });

  test('pimpinan sees limited menu without master management', () => {
    mockedUseAuth.mockReturnValue({ user: { roles: ['pimpinan'] } });
    render(
      <MemoryRouter>
        <Sidebar setSidebarOpen={() => {}} />
      </MemoryRouter>
    );

    const nav = screen.getByRole('navigation');
    const linkTexts = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(linkTexts).toEqual([
      'Dashboard',
      'Tugas Mingguan',
      'Tugas Tambahan',
      'Laporan Harian',
      'Monitoring',
      'Keterlambatan',
      'Panduan',
    ]);

    const dataPegawaiHeading = screen.getByText('Data Pegawai');
    const monitoringHeading = screen.getByText('Monitoring', { selector: 'div' });
    const lainnyaHeading = screen.getByText('Lainnya');

    expect(dataPegawaiHeading.previousElementSibling).toBeInstanceOf(HTMLHRElement);
    expect(monitoringHeading.previousElementSibling).toBeInstanceOf(HTMLHRElement);
    expect(lainnyaHeading.previousElementSibling).toBeInstanceOf(HTMLHRElement);

    expect(screen.queryByText(/Master Kegiatan/i)).not.toBeInTheDocument();
  });
});

test('user with multiple non-admin roles sees shared links but not admin-only ones', () => {
  mockedUseAuth.mockReturnValue({ user: { roles: ['ketua', 'anggota'] } });
  render(
    <MemoryRouter>
      <Sidebar setSidebarOpen={() => {}} />
    </MemoryRouter>
  );

  expect(screen.getByRole('link', { name: 'Tugas Mingguan' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Monitoring' })).toBeVisible();
  expect(screen.queryByText('Kelola Pengguna')).not.toBeInTheDocument();
});
