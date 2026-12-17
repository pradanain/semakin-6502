import { PrismaService } from '@core/database/prisma.service';
import { AuthService } from '@modules/auth/auth.service';
import { UnauthorizedException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

jest.mock('bcrypt', () => ({ compare: jest.fn() }));

describe('AuthService roles support', () => {
  let prisma: {
    user: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
    };
  };
  let jwt: {
    sign: jest.Mock;
  };
  let service: AuthService;

  beforeEach(() => {
    prisma = {
      user: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    jwt = {
      sign: jest.fn(() => 'token'),
    };

    service = new AuthService(jwt as unknown as JwtService, prisma as unknown as PrismaService);
  });

  afterEach(() => jest.clearAllMocks());

  it('returns roles array and primary role on login', async () => {
    const compareSpy = bcrypt.compare as jest.Mock;
    compareSpy.mockResolvedValue(true);

    prisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      nama: 'User',
      username: 'user',
      email: 'user@example.com',
      phone: '123',
      password: 'hashed',
      members: [
        {
          id: 'member-1',
          teamId: 'team-1',
          isLeader: true,
          team: { id: 'team-1', namaTim: 'Team 1' },
        },
        {
          id: 'member-2',
          teamId: 'team-2',
          isLeader: false,
          team: { id: 'team-2', namaTim: 'Team 2' },
        },
      ],
      roles: [{ role: { name: 'admin' } }, { role: { name: 'ketua' } }],
    } as never);

    const result = await service.login('user@example.com', 'secret');

    expect(compareSpy).toHaveBeenCalledWith('secret', 'hashed');
    expect(jwt.sign).toHaveBeenCalledWith(
      {
        sub: 'user-1',
        roles: ['admin', 'ketua'],
        tokenVersion: 0,
      },
      undefined
    );
    expect(result.user.roles).toEqual(['admin', 'ketua']);
    expect(result.user.role).toBe('admin');
    expect(result.user.teamId).toBe('team-1');
    expect(result.user.teamName).toBe('Team 1');
    expect(result.user.members).toEqual([
      { teamId: 'team-1', teamName: 'Team 1', isLeader: true },
      { teamId: 'team-2', teamName: 'Team 2', isLeader: false },
    ]);
  });

  it('extends JWT lifetime only when remember is requested', async () => {
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      nama: 'User',
      username: 'user',
      email: 'user@example.com',
      phone: '123',
      password: 'hashed',
      members: [],
      roles: [{ role: { name: 'anggota' } }],
    } as never);

    await service.login('user@example.com', 'secret', true);

    expect(jwt.sign).toHaveBeenCalledWith(
      { sub: 'user-1', roles: ['anggota'], tokenVersion: 0 },
      { expiresIn: '30d' }
    );
  });

  it('throws UnauthorizedException when credentials invalid', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.login('user@example.com', 'wrong')).rejects.toThrow(UnauthorizedException);
  });

  it('hydrates roles in me() response', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      nama: 'User',
      username: 'user',
      email: 'user@example.com',
      phone: '123',
      password: 'hashed',
      members: [
        {
          id: 'member-1',
          teamId: 'team-1',
          isLeader: false,
          team: { id: 'team-1', namaTim: 'Team 1' },
        },
        {
          id: 'member-2',
          teamId: 'team-2',
          isLeader: true,
          team: { id: 'team-2', namaTim: 'Team 2' },
        },
      ],
      roles: [{ role: { name: 'pimpinan' } }],
    } as never);

    const result = await service.me('user-1');

    expect(result.roles).toEqual(['pimpinan']);
    expect(result.role).toBe('pimpinan');
    expect(result.teamId).toBe('team-2');
    expect(result.teamName).toBe('Team 2');
    expect(result.members).toEqual([
      { teamId: 'team-1', teamName: 'Team 1', isLeader: false },
      { teamId: 'team-2', teamName: 'Team 2', isLeader: true },
    ]);
  });

  it('throws NotFoundException when user missing in me()', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.me('missing')).rejects.toThrow(NotFoundException);
  });
});
