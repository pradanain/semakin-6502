import { PenugasanService } from '@modules/kegiatan/penugasan.service';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ROLES } from '@shared/constants/roles.constants';

import type { PrismaService } from '@core/database/prisma.service';
import type { NotificationsService } from '@modules/notifications/notifications.service';
import type { WhatsappService } from '@modules/notifications/whatsapp.service';
import type { InvalidatableCache } from '@shared/cache/cache-invalidation';

const prisma = {
  penugasan: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    delete: jest.fn(),
    create: jest.fn(),
    createMany: jest.fn(),
  },
  member: { findFirst: jest.fn() },
  laporanHarian: { count: jest.fn() },
  masterKegiatan: { findUnique: jest.fn() },
  user: { findUnique: jest.fn(), findMany: jest.fn() },
  $transaction: jest.fn(),
};

const notifications = {
  create: jest.fn(),
  createMany: jest.fn(),
  deleteByLink: jest.fn(),
};
const whatsappService = { sendMessage: jest.fn() };
const config = {
  get: jest.fn((key: string) => {
    if (key === 'PHONE_VALIDATION_ENABLED') return false;
    if (key === 'WEB_URL') return 'https://example.com';
    return '';
  }),
} as unknown as ConfigService;

const service = new PenugasanService(
  prisma as unknown as PrismaService,
  notifications as unknown as NotificationsService,
  whatsappService as unknown as WhatsappService,
  config
);

describe('PenugasanService remove', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (config.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'PHONE_VALIDATION_ENABLED') return false;
      if (key === 'WEB_URL') return 'https://example.com';
      return '';
    });
  });

  it('throws BadRequestException when laporan harian exists', async () => {
    prisma.penugasan.findUnique.mockResolvedValue({
      id: '1',
      kegiatan: { teamId: '2' },
    });
    prisma.member.findFirst.mockResolvedValue({ id: '1' });
    prisma.laporanHarian.count.mockResolvedValue(1);

    const action = service.remove('1', '1', [ROLES.ADMIN]);
    await expect(action).rejects.toThrow(BadRequestException);
    await expect(action).rejects.toThrow('Hapus laporan harian penugasan ini terlebih dahulu');
    expect(prisma.penugasan.delete).not.toHaveBeenCalled();
  });

  it('deletes related notification when penugasan removed', async () => {
    prisma.penugasan.findUnique.mockResolvedValue({
      id: '1',
      kegiatan: { teamId: '2' },
    });
    prisma.laporanHarian.count.mockResolvedValue(0);
    prisma.penugasan.delete.mockResolvedValue({});
    notifications.deleteByLink.mockResolvedValue({});

    const res = await service.remove('1', 'adminUser', [ROLES.ADMIN]);

    expect(prisma.penugasan.delete).toHaveBeenCalledWith({ where: { id: '1' } });
    expect(notifications.deleteByLink).toHaveBeenCalledWith('/tugas-mingguan/1');
    expect(res).toEqual({ success: true });
  });
});

describe('PenugasanService invalidateCache', () => {
  it('falls back to store.reset when cache.reset is missing', async () => {
    const store = { reset: jest.fn().mockResolvedValue(undefined) };
    const cache = { store, del: jest.fn() };
    const svc = new PenugasanService(
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
      whatsappService as unknown as WhatsappService,
      config,
      cache as unknown as InvalidatableCache
    );

    const internal = svc as unknown as { invalidateCache(): Promise<void> };
    await expect(internal.invalidateCache()).resolves.toBeUndefined();
    expect(store.reset).toHaveBeenCalledTimes(1);
  });
});

describe('PenugasanService assign', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (config.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'PHONE_VALIDATION_ENABLED') return false;
      if (key === 'WEB_URL') return 'https://example.com';
      return '';
    });
  });

  it('sends WhatsApp message when pegawai has phone', async () => {
    prisma.masterKegiatan.findUnique.mockResolvedValue({
      id: 'k1',
      teamId: 't1',
      namaKegiatan: 'Kegiatan A',
      team: { namaTim: 'Tim A' },
    });
    prisma.penugasan.create.mockResolvedValue({ id: 'p1' });
    prisma.user.findUnique.mockResolvedValue({
      phone: '08123',
      nama: 'Budi',
    });

    const data = {
      kegiatanId: 'k1',
      pegawaiId: 'u1',
      minggu: 1,
      bulan: 5,
      tahun: 2024,
      deskripsi: 'Kerjakan',
    } as never;

    await service.assign(data, 'adminUser', [ROLES.ADMIN]);

    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      '08123',
      [
        'Halo, Budi!',
        '',
        'Anda mendapat penugasan Minggu ke 1 Bulan Mei:',
        '',
        '- Tim       : Tim A',
        '- Kegiatan  : Kegiatan A',
        '- Deskripsi : Kerjakan',
        '- Akses     : https://example.com/tugas-mingguan/p1',
        '',
        'Selamat bekerja & tetap semangat!',
        '',
      ].join('\n')
    );
  });

  it('does not send WhatsApp message when pegawai has no phone', async () => {
    prisma.masterKegiatan.findUnique.mockResolvedValue({
      id: 'k1',
      teamId: 't1',
      namaKegiatan: 'Kegiatan A',
      team: { namaTim: 'Tim A' },
    });
    prisma.penugasan.create.mockResolvedValue({ id: 'p1' });
    prisma.user.findUnique.mockResolvedValue({});

    const data = {
      kegiatanId: 'k1',
      pegawaiId: 'u1',
      minggu: 1,
      bulan: 5,
      tahun: 2024,
      deskripsi: 'Kerjakan',
    } as never;

    await service.assign(data, 'adminUser', [ROLES.ADMIN]);

    expect(whatsappService.sendMessage).not.toHaveBeenCalled();
  });
});

describe('PenugasanService assignBulk', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (config.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'PHONE_VALIDATION_ENABLED') return false;
      if (key === 'WEB_URL') return 'https://example.com';
      return '';
    });
  });

  it('uses one assignment insert, one user prefetch, and one notification insert', async () => {
    prisma.masterKegiatan.findUnique.mockResolvedValue({
      id: 'k1',
      teamId: 't1',
      namaKegiatan: 'Kegiatan A',
      team: { namaTim: 'Tim A' },
    });
    prisma.user.findMany.mockResolvedValue([
      { id: 'u1', phone: '0811111111', nama: 'A' },
      { id: 'u2', phone: null, nama: 'B' },
    ]);
    prisma.penugasan.createMany.mockResolvedValue({ count: 2 });
    notifications.createMany.mockResolvedValue({ count: 2 });

    const result = await service.assignBulk(
      {
        kegiatanId: 'k1',
        pegawaiIds: ['u1', 'u2'],
        minggu: 1,
        bulan: 5,
        tahun: 2024,
        deskripsi: 'Kerjakan',
      } as never,
      'admin',
      [ROLES.ADMIN]
    );

    expect(prisma.penugasan.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(notifications.createMany).toHaveBeenCalledTimes(1);
    expect(notifications.create).not.toHaveBeenCalled();
    expect(result).toEqual({ count: 2 });
  });
});

describe('PenugasanService pagination', () => {
  it('caps the requested page size at 100', async () => {
    prisma.penugasan.count.mockReturnValue(Promise.resolve(250));
    prisma.penugasan.findMany.mockReturnValue(Promise.resolve([]));
    prisma.$transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));

    const result = await service.findPage([ROLES.ADMIN], 'admin', {}, undefined, 2, 500);

    expect(prisma.penugasan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 100, take: 100 })
    );
    expect(result.meta).toEqual(
      expect.objectContaining({ page: 2, limit: 100, total: 250, totalPages: 3 })
    );
  });

  it('pushes scope, team, and search filters into the paginated query', async () => {
    prisma.penugasan.count.mockReturnValue(Promise.resolve(0));
    prisma.penugasan.findMany.mockReturnValue(Promise.resolve([]));
    prisma.$transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));

    await service.findPage(
      [ROLES.ADMIN],
      'admin',
      {
        teamId: 'team-1',
        pegawaiId: 'user-1',
        excludePegawaiId: 'user-2',
        search: 'statistik',
      },
      undefined,
      1,
      10
    );

    expect(prisma.penugasan.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        kegiatan: { teamId: 'team-1' },
        pegawaiId: 'user-1',
        NOT: { pegawaiId: 'user-2' },
        OR: expect.any(Array),
      }),
    });
  });
});
