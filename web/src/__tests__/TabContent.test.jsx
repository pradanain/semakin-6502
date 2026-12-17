import { render, waitFor } from '@testing-library/react';
import axios from 'axios';
import React, { createRef } from 'react';

import { useAuth } from '../pages/auth/useAuth';
import TabContent from '../pages/monitoring/components/TabContent';
import WeeklyProgressTable from '../pages/monitoring/components/WeeklyProgressTable';
import { showWarning } from '../utils/alerts';
import { ROLES } from '../utils/roles';

jest.mock('axios');
jest.mock('../pages/auth/useAuth');
jest.mock('../utils/alerts', () => ({
  handleAxiosError: jest.fn(),
  showWarning: jest.fn(),
  showError: jest.fn(),
  showSuccess: jest.fn(),
}));
jest.mock('../pages/monitoring/DailyMatrix', () => () => null);
jest.mock('../pages/monitoring/WeeklyMatrix', () => () => null);
jest.mock('../pages/monitoring/components/MonthlyMatrix', () => () => null);
jest.mock('../pages/monitoring/components/WeeklyProgressTable', () => ({
  __esModule: true,
  default: jest.fn(() => null),
}));
jest.mock('../components/ui/TableSkeleton', () => () => null);
jest.mock('../pages/monitoring/components/DailyMatrixSkeleton', () => () => null);

const mockedUseAuth = useAuth;
const mockedShowWarning = showWarning;

beforeEach(() => {
  axios.get.mockReset();
  mockedShowWarning.mockReset();
  WeeklyProgressTable.mockClear();
});

test('ketua filtering another team uses personal tambahan endpoint without warnings', async () => {
  mockedUseAuth.mockReturnValue({
    user: {
      roles: [ROLES.KETUA],
      role: ROLES.KETUA,
      members: [{ teamId: '1', isLeader: true, teamName: 'Tim A' }],
      teamIds: ['1'],
      teamsLed: ['1'],
      primaryTeamId: '1',
      activeTeamId: '1',
    },
  });

  axios.get.mockImplementation((url) => {
    switch (url) {
      case '/tugas-tambahan':
        return Promise.resolve({ data: [] });
      case '/monitoring/harian/bulan':
        return Promise.resolve({ data: [] });
      case '/monitoring/mingguan/all':
      case '/penugasan/minggu/all':
      case '/monitoring/mingguan/bulan':
      case '/monitoring/bulanan/matrix':
      case '/teams/all':
      case '/teams':
      case '/teams/member':
      case '/monitoring/bulanan/all':
        return Promise.resolve({ data: [] });
      default:
        return Promise.resolve({ data: [] });
    }
  });

  render(
    <TabContent
      activeTab="harian"
      monthIndex={0}
      weekIndex={0}
      weekStarts={[]}
      year={2024}
      teamId="2"
      teams={[]}
      onMonthlyModeChange={() => {}}
      contentRef={createRef()}
    />
  );

  await waitFor(() =>
    expect(axios.get).toHaveBeenCalledWith(
      '/tugas-tambahan',
      expect.objectContaining({
        params: { __refresh: undefined },
        signal: expect.any(Object),
      })
    )
  );

  const allCalls = axios.get.mock.calls.filter(([url]) => url === '/tugas-tambahan/all');
  expect(allCalls).toHaveLength(0);
  expect(mockedShowWarning).not.toHaveBeenCalled();
});

test('weekly monitoring fetch includes team filter for assignments', async () => {
  mockedUseAuth.mockReturnValue({
    user: { roles: [ROLES.ADMIN], role: ROLES.ADMIN },
  });

  axios.get.mockImplementation((url, config) => {
    switch (url) {
      case '/tugas-tambahan/all':
      case '/monitoring/harian/bulan':
      case '/monitoring/mingguan/bulan':
      case '/monitoring/bulanan/matrix':
      case '/monitoring/bulanan/all':
      case '/monitoring/mingguan/all':
        return Promise.resolve({ data: [] });
      case '/penugasan/minggu/all':
        expect(config?.params?.teamId).toBe('4');
        expect(config?.params?.minggu).toBeDefined();
        return Promise.resolve({ data: [] });
      case '/tugas-tambahan':
        return Promise.resolve({ data: [] });
      default:
        return Promise.resolve({ data: [] });
    }
  });

  render(
    <TabContent
      activeTab="mingguan"
      monthIndex={0}
      weekIndex={0}
      weekStarts={[new Date('2024-02-05').toISOString()]}
      year={2024}
      teamId="4"
      teams={[]}
      onMonthlyModeChange={() => {}}
      contentRef={createRef()}
    />
  );

  await waitFor(() =>
    expect(axios.get).toHaveBeenCalledWith(
      '/penugasan/minggu/all',
      expect.objectContaining({
        params: expect.objectContaining({ teamId: '4' }),
      })
    )
  );
});
