import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HelmetProvider } from 'react-helmet-async';
import { BrowserRouter } from 'react-router-dom';

import apiClient from '../lib/apiClient';
import LoginPage from '../pages/auth/LoginPage';
import { AuthProvider } from '../pages/auth/useAuth';

function renderPage() {
  window.history.replaceState({}, '', '/login');
  return render(
    <HelmetProvider>
      <BrowserRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </BrowserRouter>
    </HelmetProvider>
  );
}

test('renders login form', () => {
  renderPage();
  expect(screen.getByLabelText(/Email atau Username/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Password/i, { selector: 'input' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Login/i })).toBeInTheDocument();
});

test('can toggle password visibility', async () => {
  renderPage();
  const password = screen.getByLabelText(/Password/i, { selector: 'input' });
  expect(password).toHaveAttribute('type', 'password');
  const toggle = screen.getByLabelText(/Lihat Password/i);
  await userEvent.click(toggle);
  expect(password).toHaveAttribute('type', 'text');
});

test('keeps the password when login fails', async () => {
  const user = userEvent.setup();
  const loginError = {
    response: { status: 500, data: { message: 'Internal server error' } },
  };
  const postSpy = jest.spyOn(apiClient, 'post').mockRejectedValueOnce(loginError);
  jest.spyOn(console, 'error').mockImplementation(() => {});

  renderPage();
  await user.type(screen.getByLabelText(/Email atau Username/i), 'operator');
  const password = screen.getByLabelText(/Password/i, { selector: 'input' });
  await user.type(password, 'rahasia');
  await user.click(screen.getByRole('button', { name: /^Login$/i }));

  await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
  expect(password).toHaveValue('rahasia');

  jest.restoreAllMocks();
});
