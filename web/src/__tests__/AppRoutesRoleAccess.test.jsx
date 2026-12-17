import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { useAuth } from '../pages/auth/useAuth';
import AppRoutes from '../routes/AppRoutes';

jest.mock('../pages/auth/useAuth');

jest.mock('../components/Loading', () => ({
  __esModule: true,
  default: () => <div>Loading...</div>,
}));

jest.mock('../pages/layout/Layout', () => {
  const React = require('react');
  const { Outlet } = require('react-router-dom');

  return {
    __esModule: true,
    default: () => (
      <div data-testid="layout">
        <Outlet />
      </div>
    ),
  };
});

jest.mock('../pages/dashboard/Dashboard', () => ({
  __esModule: true,
  default: () => <div>Dashboard Page</div>,
}));

jest.mock('../pages/users/UsersPage', () => ({
  __esModule: true,
  default: () => <div>Users Page</div>,
}));

const mockedUseAuth = useAuth;

describe('RoleRoute access control', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  test('allows entry when user has at least one required role', async () => {
    mockedUseAuth.mockReturnValue({ user: { roles: ['ketua', 'admin'] } });

    render(
      <MemoryRouter initialEntries={['/users']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText('Users Page')).toBeInTheDocument();
  });

  test('redirects to dashboard when user lacks required roles', async () => {
    mockedUseAuth.mockReturnValue({ user: { roles: ['ketua'] } });

    render(
      <MemoryRouter initialEntries={['/users']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText('Dashboard Page')).toBeInTheDocument();
    expect(screen.queryByText('Users Page')).not.toBeInTheDocument();
  });

  test('dashboard route is accessible to members with a single allowed role', async () => {
    mockedUseAuth.mockReturnValue({ user: { roles: ['anggota'] } });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText('Dashboard Page')).toBeInTheDocument();
  });
});
