import { TeamsService } from '@modules/teams/teams.service';
import { NotFoundException } from '@nestjs/common';

import type { PrismaService } from '@core/database/prisma.service';
import type { InvalidatableCache } from '@shared/cache/cache-invalidation';

const prisma = {
  team: { findUnique: jest.fn() },
  member: { create: jest.fn() },
};

const service = new TeamsService(prisma as unknown as PrismaService);

beforeEach(() => {
  jest.resetAllMocks();
});

describe('TeamsService findOne', () => {
  it('throws NotFoundException when team missing', async () => {
    prisma.team.findUnique.mockResolvedValue(null);
    await expect(service.findOne('1')).rejects.toThrow(NotFoundException);
  });

  it('returns team when found', async () => {
    prisma.team.findUnique.mockResolvedValue({ id: '1', members: [] });
    const res = await service.findOne('1');
    expect(res).toEqual({ id: '1', members: [] });
  });
});

describe('TeamsService addMember', () => {
  it('creates member with given data', async () => {
    prisma.member.create.mockResolvedValue({ id: '2' });
    const data = { user_id: '3', isLeader: true };
    const res = await service.addMember('1', data);
    expect(prisma.member.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ teamId: '1', userId: '3', isLeader: true }),
      })
    );
    expect(res).toEqual({ id: '2' });
  });

  it('invalidates monitoring cache after membership mutation', async () => {
    const cache = { clear: jest.fn().mockResolvedValue(true) };
    const serviceWithCache = new TeamsService(
      prisma as unknown as PrismaService,
      cache as unknown as InvalidatableCache
    );
    prisma.member.create.mockResolvedValue({ id: '2' });

    await serviceWithCache.addMember('1', { user_id: '3', isLeader: false });

    expect(cache.clear).toHaveBeenCalledTimes(1);
  });
});
