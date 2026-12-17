import { NotificationsService } from '@modules/notifications/notifications.service';
import { ReminderService } from '@modules/notifications/reminder.service';

import type { PrismaService } from '@core/database/prisma.service';
import type { MonitoringService } from '@modules/monitoring/monitoring.service';

jest.mock('ulid', () => ({ ulid: () => '1' }));

const prisma = {
  notification: {
    create: jest.fn(),
    createMany: jest.fn(),
    findMany: jest.fn(),
    updateMany: jest.fn(),
    deleteMany: jest.fn(),
  },
};

const notifications = new NotificationsService(prisma as unknown as PrismaService);

beforeEach(() => {
  jest.resetAllMocks();
});

describe('NotificationsService create', () => {
  it('creates notification with given data', async () => {
    prisma.notification.create.mockResolvedValue({ id: '1' });

    const res = await notifications.create('u1', 'text', '/link');

    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: { id: '1', userId: 'u1', text: 'text', link: '/link' },
    });
    expect(res).toEqual({ id: '1' });
  });
});

describe('NotificationsService findByUser', () => {
  it('limits the inbox to the 50 newest notifications', async () => {
    prisma.notification.findMany.mockResolvedValue([]);

    await notifications.findByUser('u1');

    expect(prisma.notification.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  });
});

describe('NotificationsService createMany', () => {
  it('inserts all notifications in one query', async () => {
    prisma.notification.createMany.mockResolvedValue({ count: 2 });

    const result = await notifications.createMany([
      { userId: 'u1', text: 'one', link: '/one' },
      { userId: 'u2', text: 'two', link: '/two' },
    ]);

    expect(prisma.notification.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: [
        { id: '1', userId: 'u1', text: 'one', link: '/one' },
        { id: '1', userId: 'u2', text: 'two', link: '/two' },
      ],
    });
    expect(result).toEqual({ count: 2 });
  });
});

describe('NotificationsService deleteByLink', () => {
  it('deletes notifications by link', async () => {
    prisma.notification.deleteMany.mockResolvedValue({ count: 1 });

    const res = await notifications.deleteByLink('/foo');

    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { link: '/foo' },
    });
    expect(res).toEqual({ count: 1 });
  });
});

describe('ReminderService handleCron', () => {
  const buildMonitoring = (
    payload: {
      day1: Array<{ userId: string }>;
      day3: Array<{ userId: string }>;
      day7: Array<{ userId: string }>;
    } = { day1: [], day3: [], day7: [] }
  ) => ({ laporanTerlambat: jest.fn().mockResolvedValue(payload) });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2024-05-06T06:00:00.000Z'));
    prisma.notification.create.mockResolvedValue({});
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('creates notifications for overdue reports on working days', async () => {
    const monitoring = buildMonitoring({
      day1: [{ userId: 'u1' }],
      day3: [{ userId: 'u2' }],
      day7: [{ userId: 'u3' }],
    });

    const reminder = new ReminderService(monitoring as unknown as MonitoringService, notifications);

    await reminder.handleCron();

    expect(monitoring.laporanTerlambat).toHaveBeenCalled();
    expect(prisma.notification.create).toHaveBeenCalledTimes(3);
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: {
        id: '1',
        userId: 'u1',
        text: 'Anda belum mengirim laporan harian',
        link: '/laporan-harian',
      },
    });
  });

  it('skips sending reminders on weekends', async () => {
    const monitoring = buildMonitoring();
    const reminder = new ReminderService(monitoring as unknown as MonitoringService, notifications);

    jest.setSystemTime(new Date('2024-05-11T06:00:00.000Z'));
    prisma.notification.create.mockClear();

    await reminder.handleCron();

    expect(monitoring.laporanTerlambat).not.toHaveBeenCalled();
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('skips sending reminders on holidays', async () => {
    const monitoring = buildMonitoring();
    const reminder = new ReminderService(monitoring as unknown as MonitoringService, notifications);

    jest.setSystemTime(new Date('2024-05-01T06:00:00.000Z'));
    prisma.notification.create.mockClear();

    await reminder.handleCron();

    expect(monitoring.laporanTerlambat).not.toHaveBeenCalled();
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });
});
