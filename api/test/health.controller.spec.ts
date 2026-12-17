import { HealthController } from '../src/health.controller';

describe('HealthController', () => {
  const queryRaw = jest.fn();
  const controller = new HealthController({ $queryRaw: queryRaw } as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports process liveness without an external dependency', () => {
    expect(controller.check()).toEqual({ status: 'ok' });
  });

  it('reports readiness only after the database responds', async () => {
    queryRaw.mockResolvedValue([{ '1': 1 }]);

    await expect(controller.ready()).resolves.toEqual({ status: 'ready' });
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('propagates a database readiness failure', async () => {
    queryRaw.mockRejectedValue(new Error('database unavailable'));

    await expect(controller.ready()).rejects.toThrow('database unavailable');
  });
});
