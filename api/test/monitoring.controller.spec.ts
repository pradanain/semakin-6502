import { MonitoringController } from '@modules/monitoring/monitoring.controller';
import { MonitoringService } from '@modules/monitoring/monitoring.service';

const service = {
  lastUpdate: jest.fn(),
};
const controller = new MonitoringController(service as unknown as MonitoringService, {} as never);

describe('MonitoringController lastUpdate', () => {
  it('returns ISO string', async () => {
    service.lastUpdate.mockResolvedValue(new Date('2024-06-01T00:00:00.000Z'));
    const res = await controller.lastUpdate();
    expect(res).toEqual({
      lastUpdate: '2024-06-01T00:00:00.000Z',
      fetchedAt: expect.any(String),
    });
  });
});
