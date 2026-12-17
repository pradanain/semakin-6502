import { render, screen } from '@testing-library/react';

import { useAuth } from '../pages/auth/useAuth';
import FilterToolbar from '../pages/monitoring/components/FilterToolbar';

jest.mock('../pages/auth/useAuth');
const mockedUseAuth = useAuth;

global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

beforeEach(() => {
  jest.clearAllMocks();
});

test('hides team selector for team leader', () => {
  mockedUseAuth.mockReturnValue({
    user: {
      roles: ['ketua'],
      members: [{ teamId: '1', isLeader: true, teamName: 'Tim A' }],
      teamIds: ['1'],
      teamsLed: ['1'],
      primaryTeamId: '1',
      activeTeamId: '1',
    },
  });
  render(
    <FilterToolbar
      tab="harian"
      monthlyMode="current"
      monthIndex={0}
      setMonthIndex={() => {}}
      weekIndex={0}
      setWeekIndex={() => {}}
      weekStarts={[]}
      year={2024}
      setYear={() => {}}
      teamId="1"
      setTeamId={() => {}}
      teams={[{ id: '1', namaTim: 'Tim A' }]}
    />
  );
  expect(screen.queryByLabelText(/Pilih Tim/i)).not.toBeInTheDocument();
});

test('shows team selector for admin', () => {
  mockedUseAuth.mockReturnValue({ user: { roles: ['admin'], teamIds: [], teamsLed: [] } });
  render(
    <FilterToolbar
      tab="harian"
      monthlyMode="current"
      monthIndex={0}
      setMonthIndex={() => {}}
      weekIndex={0}
      setWeekIndex={() => {}}
      weekStarts={[]}
      year={2024}
      setYear={() => {}}
      teamId=""
      setTeamId={() => {}}
      teams={[]}
    />
  );
  expect(screen.getByLabelText(/Pilih Tim/i)).toBeInTheDocument();
});
