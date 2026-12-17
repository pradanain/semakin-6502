import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ROLES } from '@shared/constants/roles.constants';

import { MonitoringAccessService } from '../services/monitoring-access.service';

describe('MonitoringAccessService', () => {
  const prisma = {
    member: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const service = new MonitoringAccessService(prisma as never);

  beforeEach(() => jest.clearAllMocks());

  it('prevents ordinary members from requesting another user without a team scope', async () => {
    await expect(
      service.resolveUserScope({
        roles: [ROLES.ANGGOTA],
        currentUserId: 'user-1',
        requestedUserId: 'user-2',
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects access to a team where the current user is not a member', async () => {
    prisma.member.findFirst.mockResolvedValue(null);

    await expect(
      service.resolveUserScope({
        roles: [ROLES.ANGGOTA],
        currentUserId: 'user-1',
        requestedUserId: 'user-2',
        teamId: 'team-2',
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows a leader to scope aggregate monitoring to a team they lead', async () => {
    prisma.member.findFirst.mockResolvedValue({ teamId: 'team-1' });

    await expect(
      service.resolveTeamScope({
        roles: [ROLES.KETUA],
        currentUserId: 'user-1',
        teamId: 'team-1',
      })
    ).resolves.toBe('team-1');
  });

  it('requires an explicit team for leaders of multiple teams', async () => {
    prisma.member.findMany.mockResolvedValue([{ teamId: 'team-1' }, { teamId: 'team-2' }]);

    await expect(
      service.resolveTeamScope({
        roles: [ROLES.KETUA],
        currentUserId: 'user-1',
      })
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
