import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { RolesGuard } from '../roles.guard';

const handler = () => undefined;
class DummyClass {}

function createContext(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
    getHandler: () => handler,
    getClass: () => DummyClass,
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;
  let getAllAndOverride: jest.Mock;

  beforeEach(() => {
    getAllAndOverride = jest.fn();
    reflector = { getAllAndOverride } as unknown as Reflector;
    guard = new RolesGuard(reflector);
  });

  it('allows access when no roles are required', () => {
    getAllAndOverride.mockReturnValue(undefined);
    const context = createContext({ roles: [] });

    expect(guard.canActivate(context)).toBe(true);
    expect(getAllAndOverride).toHaveBeenCalledWith('roles', [handler, DummyClass]);
  });

  it('allows access when user has at least one matching role', () => {
    getAllAndOverride.mockReturnValue(['admin', 'pimpinan']);
    const context = createContext({ roles: ['pimpinan', 'ketua'] });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('denies access when user roles are missing or not an array', () => {
    getAllAndOverride.mockReturnValue(['admin']);

    expect(guard.canActivate(createContext({ roles: undefined }))).toBe(false);
    expect(guard.canActivate(createContext({ roles: 'admin' }))).toBe(false);
    expect(guard.canActivate(createContext({ role: 'admin' }))).toBe(false);
  });
});
