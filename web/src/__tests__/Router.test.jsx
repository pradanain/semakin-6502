import { render, screen } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';

import { AuthProvider } from '../pages/auth/useAuth';
import AppRoutes from '../routes/AppRoutes';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

test('renders login page at /login', async () => {
  render(
    <HelmetProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </HelmetProvider>
  );

  expect(screen.getByText(/Sabar, ambil nafas dulu/i)).toBeInTheDocument();

  expect(await screen.findByText(/Masuk untuk melanjutkan/i)).toBeInTheDocument();
});
