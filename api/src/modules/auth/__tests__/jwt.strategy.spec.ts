import { PrismaService } from '@core/database/prisma.service';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ROLES } from '@shared/constants/roles.constants';

import { JwtStrategy } from '../jwt.strategy';

describe('JwtStrategy session validation', () => {
  const prisma = {
    user: { findUnique: jest.fn() },
  };
  const config = {
    get: jest.fn((key: string) => (key === 'JWT_SECRET' ? 'test-secret' : undefined)),
  };
  let strategy: JwtStrategy;

  beforeEach(() => {
    jest.clearAllMocks();
    strategy = new JwtStrategy(
      config as unknown as ConfigService,
      prisma as unknown as PrismaService
    );
  });

  it('accepts a current token and derives current roles from the database', async () => {
    prisma.user.findUnique.mockResolvedValue({
      tokenVersion: 3,
      roles: [{ role: { name: ROLES.ANGGOTA } }],
      members: [{ id: 'membership-1' }],
    });

    await expect(strategy.validate({ sub: 'user-1', tokenVersion: 3 })).resolves.toEqual({
      userId: 'user-1',
      roles: [ROLES.ANGGOTA, ROLES.KETUA],
    });
  });

  it('rejects a stale token version', async () => {
    prisma.user.findUnique.mockResolvedValue({ tokenVersion: 4, roles: [], members: [] });

    await expect(strategy.validate({ sub: 'user-1', tokenVersion: 3 })).rejects.toBeInstanceOf(
      UnauthorizedException
    );
  });

  it('rejects a token for a deleted user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(strategy.validate({ sub: 'user-1', tokenVersion: 0 })).rejects.toBeInstanceOf(
      UnauthorizedException
    );
  });

  it('rejects legacy tokens without a token version', async () => {
    await expect(strategy.validate({ sub: 'user-1' })).rejects.toBeInstanceOf(
      UnauthorizedException
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
