import { render, waitFor } from '@testing-library/react';
import axios from 'axios';

import { AuthProvider, useAuth, safeParseUser } from '../pages/auth/useAuth';

jest.mock('axios');

function TestComponent() {
  const { user, hasRole } = useAuth();
  return (
    <>
      <div data-testid="user">{user ? 'has-user' : 'no-user'}</div>
      <div data-testid="has-admin">{hasRole('admin') ? 'yes' : 'no'}</div>
    </>
  );
}

beforeEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

test('verifyToken clears storage when user is null', async () => {
  localStorage.setItem('user', JSON.stringify({ id: 1 }));
  const lsSetSpy = jest.spyOn(window.localStorage.__proto__, 'setItem');
  const ssSetSpy = jest.spyOn(window.sessionStorage.__proto__, 'setItem');
  const lsRemoveSpy = jest.spyOn(window.localStorage.__proto__, 'removeItem');
  const ssRemoveSpy = jest.spyOn(window.sessionStorage.__proto__, 'removeItem');

  axios.get.mockResolvedValue({ data: { user: null } });

  const { getByTestId } = render(
    <AuthProvider>
      <TestComponent />
    </AuthProvider>
  );

  await waitFor(() => expect(axios.get).toHaveBeenCalled());

  expect(lsSetSpy).not.toHaveBeenCalled();
  expect(ssSetSpy).not.toHaveBeenCalled();
  expect(lsRemoveSpy).toHaveBeenCalledWith('user');
  expect(ssRemoveSpy).toHaveBeenCalledWith('user');
  expect(localStorage.getItem('user')).toBeNull();
  expect(sessionStorage.getItem('user')).toBeNull();
  await waitFor(() => expect(getByTestId('user').textContent).toBe('no-user'));
  expect(getByTestId('has-admin').textContent).toBe('no');
});

test('verifyToken clears storage when user is undefined', async () => {
  sessionStorage.setItem('user', JSON.stringify({ id: 1 }));
  const lsSetSpy = jest.spyOn(window.localStorage.__proto__, 'setItem');
  const ssSetSpy = jest.spyOn(window.sessionStorage.__proto__, 'setItem');
  const lsRemoveSpy = jest.spyOn(window.localStorage.__proto__, 'removeItem');
  const ssRemoveSpy = jest.spyOn(window.sessionStorage.__proto__, 'removeItem');

  axios.get.mockResolvedValue({ data: {} });

  const { getByTestId } = render(
    <AuthProvider>
      <TestComponent />
    </AuthProvider>
  );

  await waitFor(() => expect(axios.get).toHaveBeenCalled());

  expect(lsSetSpy).not.toHaveBeenCalled();
  expect(ssSetSpy).not.toHaveBeenCalled();
  expect(lsRemoveSpy).toHaveBeenCalledWith('user');
  expect(ssRemoveSpy).toHaveBeenCalledWith('user');
  expect(localStorage.getItem('user')).toBeNull();
  expect(sessionStorage.getItem('user')).toBeNull();
  await waitFor(() => expect(getByTestId('user').textContent).toBe('no-user'));
  expect(getByTestId('has-admin').textContent).toBe('no');
});

test('safeParseUser converts legacy role string into array', () => {
  const parsed = safeParseUser(JSON.stringify({ id: 1, roles: 'admin', name: 'Legacy' }));

  expect(parsed.roles).toEqual(['admin']);
});

test('verifyToken stores normalized role array in persistent storage', async () => {
  localStorage.setItem('user', JSON.stringify({ id: 5 }));
  const setSpy = jest.spyOn(window.localStorage.__proto__, 'setItem');

  axios.get.mockResolvedValue({
    data: {
      user: {
        id: 10,
        roles: ['admin', 'admin'],
        role: 'ketua',
      },
    },
  });

  render(
    <AuthProvider>
      <TestComponent />
    </AuthProvider>
  );

  await waitFor(() => expect(axios.get).toHaveBeenCalled());

  const storedPayload = setSpy.mock.calls
    .filter(([key]) => key === 'user')
    .map(([, value]) => JSON.parse(value))
    .pop();

  expect(storedPayload.roles).toEqual(['admin', 'ketua']);
});

test('verifyToken normalizes missing roles into empty array', async () => {
  const setSpy = jest.spyOn(window.sessionStorage.__proto__, 'setItem');

  axios.get.mockResolvedValue({
    data: {
      user: {
        id: 3,
        name: 'No Roles',
      },
    },
  });

  render(
    <AuthProvider>
      <TestComponent />
    </AuthProvider>
  );

  await waitFor(() => expect(axios.get).toHaveBeenCalled());

  const storedPayload = setSpy.mock.calls
    .filter(([key]) => key === 'user')
    .map(([, value]) => JSON.parse(value))
    .pop();

  expect(storedPayload.roles).toEqual([]);
});
