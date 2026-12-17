import { AuthController } from '@modules/auth/auth.controller';
import { AuthService } from '@modules/auth/auth.service';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Request, Response } from 'express';

const service = {
  login: jest.fn(),
  me: jest.fn(),
};

const controller = new AuthController(service as unknown as AuthService, new ConfigService());

describe('AuthController login', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('sets cookie and returns user', async () => {
    const res = { cookie: jest.fn() };
    service.login.mockResolvedValue({
      access_token: 'tok',
      user: { id: '1', roles: [] },
    });
    const result = await controller.login(
      { identifier: 'a', password: 'b' },
      res as unknown as Response
    );
    expect(result).toEqual({ user: { id: '1', roles: [] } });
    expect(service.login).toHaveBeenCalledWith('a', 'b', undefined);
    expect(res.cookie).toHaveBeenCalledWith('token', 'tok', expect.any(Object));
  });

  it('propagates errors from service', async () => {
    const res = { cookie: jest.fn() };
    service.login.mockRejectedValue(new UnauthorizedException());
    await expect(
      controller.login({ identifier: 'a', password: 'b' }, res as unknown as Response)
    ).rejects.toThrow(UnauthorizedException);
  });
});

describe('AuthController logout', () => {
  it('clears cookie and returns message', () => {
    const res = { clearCookie: jest.fn() };
    const result = controller.logout(res as unknown as Response);
    expect(res.clearCookie).toHaveBeenCalledWith('token', expect.any(Object));
    expect(res.clearCookie).toHaveBeenCalledWith('csrf_token', expect.any(Object));
    expect(result).toEqual({ message: 'Logged out' });
  });
});

describe('AuthController me', () => {
  it('returns current user', async () => {
    const req = { user: { userId: '1' } };
    service.me.mockResolvedValue({ id: '1', roles: [] });
    const result = await controller.me(req as unknown as Request);
    expect(service.me).toHaveBeenCalledWith('1');
    expect(result).toEqual({ user: { id: '1', roles: [] } });
  });
});
