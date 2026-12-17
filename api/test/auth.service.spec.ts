import { AuthService } from '@modules/auth/auth.service';
import { UnauthorizedException, NotFoundException } from '@nestjs/common';
import { ROLES } from '@shared/constants/roles.constants';
import * as bcrypt from 'bcrypt';

import type { PrismaService } from '@core/database/prisma.service';
import type { JwtService } from '@nestjs/jwt';

type MockedPrisma = {
  user: {
    findFirst: jest.Mock;
    findUnique: jest.Mock;
  };
};

const prisma = {
  user: { findFirst: jest.fn(), findUnique: jest.fn() },
} as unknown as MockedPrisma;

const jwtService = { sign: jest.fn(() => 'signed') };

const service = new AuthService(
  jwtService as unknown as JwtService,
  prisma as unknown as PrismaService
);

describe('AuthService login', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jwtService.sign.mockReturnValue('signed');
  });

  it('throws UnauthorizedException when user not found', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.login('a', 'b')).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when password mismatch', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: '1',
      nama: 'User',
      username: 'user',
      email: 'user@example.com',
      phone: null,
      password: await bcrypt.hash('correct', 1),
      members: [],
      roles: [],
    });

    await expect(service.login('user@example.com', 'wrong')).rejects.toThrow(UnauthorizedException);
  });

  it('returns token and user with roles array on success', async () => {
    const password = await bcrypt.hash('secret', 1);
    prisma.user.findFirst.mockResolvedValue({
      id: '1',
      nama: 'User',
      username: 'user',
      email: 'user@example.com',
      phone: '08123',
      password,
      members: [
        {
          teamId: 'team-1',
          isLeader: true,
          team: { namaTim: 'Team 1' },
        },
        {
          teamId: 'team-2',
          isLeader: false,
          team: { namaTim: 'Team 2' },
        },
      ],
      roles: [{ role: { name: ROLES.ADMIN } }],
    });

    const result = await service.login('user@example.com', 'secret');

    expect(jwtService.sign).toHaveBeenCalledWith(
      {
        sub: '1',
        roles: [ROLES.ADMIN, ROLES.KETUA],
        tokenVersion: 0,
      },
      undefined
    );
    expect(result).toEqual({
      access_token: 'signed',
      user: {
        id: '1',
        nama: 'User',
        username: 'user',
        email: 'user@example.com',
        phone: '08123',
        roles: [ROLES.ADMIN, ROLES.KETUA],
        role: ROLES.ADMIN,
        teamId: 'team-1',
        teamName: 'Team 1',
        members: [
          { teamId: 'team-1', teamName: 'Team 1', isLeader: true },
          { teamId: 'team-2', teamName: 'Team 2', isLeader: false },
        ],
      },
    });
  });
});

describe('AuthService me', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('throws NotFoundException when user missing', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.me('1')).rejects.toThrow(NotFoundException);
  });

  it('returns sanitized user with roles array', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: '1',
      nama: 'A',
      username: 'a',
      email: 'a@b.c',
      phone: null,
      members: [
        { teamId: '2', isLeader: true, team: { namaTim: 'Tim' } },
        { teamId: '3', isLeader: false, team: { namaTim: 'Tim B' } },
      ],
      roles: [{ role: { name: ROLES.ADMIN } }],
    });

    const res = await service.me('1');

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: '1' },
      select: {
        id: true,
        nama: true,
        username: true,
        email: true,
        phone: true,
        members: {
          select: {
            teamId: true,
            isLeader: true,
            team: { select: { namaTim: true } },
          },
        },
        roles: { select: { role: { select: { name: true } } } },
      },
    });
    expect(res).toEqual({
      id: '1',
      nama: 'A',
      username: 'a',
      email: 'a@b.c',
      phone: null,
      members: [
        { teamId: '2', teamName: 'Tim', isLeader: true },
        { teamId: '3', teamName: 'Tim B', isLeader: false },
      ],
      roles: [ROLES.ADMIN],
      role: ROLES.ADMIN,
      teamId: '2',
      teamName: 'Tim',
    });
    expect(res).not.toHaveProperty('password');
  });
});
