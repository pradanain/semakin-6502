import { LaporanService } from '@modules/laporan/laporan.service';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ROLES } from '@shared/constants/roles.constants';
import { STATUS } from '@shared/constants/status.constants';
import { ulid } from 'ulid';

import type { PrismaService } from '@core/database/prisma.service';
import type { NotificationsService } from '@modules/notifications/notifications.service';

const id1 = ulid();
const id2 = ulid();
const id3 = ulid();
const id10 = ulid();
const id11 = ulid();
const id12 = ulid();
const id13 = ulid();

const prisma = {
  $transaction: jest.fn(),
  laporanHarian: {
    count: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  kegiatanTambahan: { findMany: jest.fn() },
  penugasan: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  member: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
  },
};

const notifications = { create: jest.fn() };

const service = new LaporanService(
  prisma as unknown as PrismaService,
  notifications as unknown as NotificationsService
);
const serviceInternals = service as unknown as {
  syncPenugasanStatus: (
    id: string,
    options: { markComplete?: boolean; progressPercent?: number }
  ) => Promise<void>;
};

beforeEach(() => {
  jest.resetAllMocks();
});

describe('LaporanService getAll', () => {
  it('passes skip and take to prisma', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([]);
    await service.getAll(5, 10);
    expect(prisma.laporanHarian.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 10 })
    );
  });

  it('ignores invalid pagination values', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([]);
    await service.getAll(-1, 0);
    expect(prisma.laporanHarian.findMany).toHaveBeenCalledWith(
      expect.not.objectContaining({ skip: expect.anything(), take: expect.anything() })
    );
  });

  it('pushes month and week filtering into a half-open WITA date range', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([]);

    await service.getAll(undefined, undefined, { bulan: '5', minggu: '1', tahun: '2024' });

    expect(prisma.laporanHarian.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tanggal: {
            gte: new Date('2024-04-30T16:00:00.000Z'),
            lt: new Date('2024-05-04T16:00:00.000Z'),
          },
        },
      })
    );
  });

  it('returns bounded pagination metadata without loading the full result set', async () => {
    prisma.laporanHarian.count.mockReturnValue(Promise.resolve(205));
    prisma.laporanHarian.findMany.mockReturnValue(Promise.resolve([]));
    prisma.$transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));

    const result = await service.getAllPage(1, 500, { bulan: '5', tahun: '2024' });

    expect(prisma.laporanHarian.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 100 })
    );
    expect(result.meta).toEqual({ page: 1, limit: 100, total: 205, totalPages: 3 });
  });

  it('combines team and search clauses without overwriting either filter', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([]);

    await service.getAll(undefined, undefined, { teamId: 'team-1', search: 'sensus' });

    expect(prisma.laporanHarian.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            expect.objectContaining({ OR: expect.any(Array) }),
            expect.objectContaining({ OR: expect.any(Array) }),
          ],
        },
      })
    );
  });
});

describe('LaporanService submit', () => {
  const data = {
    penugasanId: id1,
    tanggal: '2024-05-01',
    status: STATUS.BELUM,
    deskripsi: 'test',
  };

  it('throws ForbiddenException when not assignment owner', async () => {
    prisma.penugasan.findUnique.mockResolvedValue({
      id: id1,
      pegawaiId: id2,
      kegiatan: { teamId: id1 },
    });
    await expect(service.submit(data as never, id1, [ROLES.ANGGOTA])).rejects.toThrow(
      ForbiddenException
    );
  });

  it('allows admin to submit for other user', async () => {
    prisma.penugasan.findUnique.mockResolvedValue({
      id: id1,
      pegawaiId: id2,
      kegiatan: { teamId: id1 },
    });
    prisma.laporanHarian.create.mockResolvedValue({ id: id10 });
    prisma.laporanHarian.findFirst.mockResolvedValue(null);
    prisma.penugasan.update.mockResolvedValue({});

    const res = await service.submit(data as never, id1, [ROLES.ADMIN]);

    expect(res).toEqual({ id: id10 });
    expect(prisma.laporanHarian.create).toHaveBeenCalled();
    expect(prisma.penugasan.update).toHaveBeenCalledWith({
      where: { id: id1 },
      data: { status: STATUS.BELUM, progressPercent: 0 },
    });
  });

  it('sets assignment status to selesai when any report finished', async () => {
    prisma.penugasan.findUnique.mockResolvedValue({
      id: id1,
      pegawaiId: id1,
      kegiatan: { teamId: id1 },
    });
    prisma.laporanHarian.create.mockResolvedValue({ id: id11 });
    prisma.laporanHarian.findFirst.mockResolvedValueOnce({
      status: STATUS.SELESAI_DIKERJAKAN,
      buktiLink: 'link',
    });
    prisma.penugasan.update.mockResolvedValue({});

    const payload = { ...data, markPenugasanSelesai: true } as never;
    await service.submit(payload, id1, [ROLES.ANGGOTA]);

    expect(prisma.penugasan.update).toHaveBeenCalledWith({
      where: { id: id1 },
      data: expect.objectContaining({
        status: STATUS.SELESAI_DIKERJAKAN,
        progressPercent: 100,
      }),
    });
    expect(prisma.member.findMany).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('returns laporan when optional fields missing', async () => {
    prisma.penugasan.findUnique.mockResolvedValue({
      id: id1,
      pegawaiId: id1,
      kegiatan: { teamId: id1 },
    });
    prisma.laporanHarian.create.mockResolvedValue({ id: id12 });
    prisma.laporanHarian.findFirst.mockResolvedValue(null);
    prisma.penugasan.update.mockResolvedValue({});

    const payload = {
      penugasanId: id1,
      tanggal: '2024-05-02',
      status: STATUS.BELUM,
      deskripsi: 'd',
      capaianKegiatan: 'cap',
    } as never;

    const res = await service.submit(payload, id1, [ROLES.ANGGOTA]);

    expect(res).toEqual({ id: id12 });
    expect(prisma.laporanHarian.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          buktiLink: undefined,
          catatan: undefined,
          progressPenugasan: undefined,
        }),
      })
    );
  });

  it('stores progress snapshot when provided', async () => {
    prisma.penugasan.findUnique.mockResolvedValue({
      id: id1,
      pegawaiId: id1,
      kegiatan: { teamId: id1 },
    });
    prisma.laporanHarian.create.mockResolvedValue({ id: id12 });
    prisma.laporanHarian.findFirst.mockResolvedValue(null);
    prisma.penugasan.update.mockResolvedValue({});
    const spy = jest.spyOn(serviceInternals, 'syncPenugasanStatus').mockResolvedValue(undefined);

    await service.submit(
      {
        penugasanId: id1,
        tanggal: '2024-05-02',
        status: STATUS.SEDANG_DIKERJAKAN,
        deskripsi: 'd',
        capaianKegiatan: 'cap',
        progressPercent: 65,
      } as never,
      id1,
      [ROLES.ANGGOTA]
    );

    expect(prisma.laporanHarian.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ progressPenugasan: 65 }),
      })
    );
    expect(spy).toHaveBeenCalledWith(id1, expect.objectContaining({ progressPercent: 65 }));
  });

  it('ignores errors from syncPenugasanStatus', async () => {
    prisma.penugasan.findUnique.mockResolvedValue({
      id: id1,
      pegawaiId: id1,
      kegiatan: { teamId: id1 },
    });
    prisma.laporanHarian.create.mockResolvedValue({ id: id13 });
    const spy = jest
      .spyOn(serviceInternals, 'syncPenugasanStatus')
      .mockRejectedValue(new Error('fail'));

    const res = await service.submit(data as never, id1, [ROLES.ANGGOTA]);

    expect(res).toEqual({ id: id13 });
    expect(spy).toHaveBeenCalled();
  });
});

describe('LaporanService update', () => {
  it('throws ForbiddenException when updating others report', async () => {
    prisma.laporanHarian.findUnique.mockResolvedValue({
      id: id1,
      pegawaiId: id2,
      penugasanId: id1,
      penugasan: { kegiatan: { teamId: id1 } },
    });
    const action = service.update(
      id1,
      { tanggal: '2024-05-01', status: STATUS.BELUM } as never,
      id3,
      [ROLES.ANGGOTA]
    );
    await expect(action).rejects.toThrow(ForbiddenException);
  });
});

describe('LaporanService remove', () => {
  it('throws NotFoundException when report not found', async () => {
    prisma.laporanHarian.findUnique.mockResolvedValue(null);
    await expect(service.remove(id1, id1, [ROLES.ADMIN])).rejects.toThrow(NotFoundException);
  });

  it('allows leader to remove others report', async () => {
    prisma.laporanHarian.findUnique.mockResolvedValue({
      id: id1,
      pegawaiId: id2,
      penugasanId: id1,
      penugasan: { kegiatan: { teamId: id1 } },
    });
    prisma.member.findFirst.mockResolvedValue({ id: id1 });
    prisma.laporanHarian.delete.mockResolvedValue({});
    prisma.laporanHarian.findFirst.mockResolvedValue(null);
    prisma.penugasan.update.mockResolvedValue({});

    const res = await service.remove(id1, id3, [ROLES.KETUA]);
    expect(prisma.laporanHarian.delete).toHaveBeenCalledWith({ where: { id: id1 } });
    expect(res).toEqual({ success: true });
  });
});

describe('LaporanService getByMonthWeek', () => {
  it('merges additional tasks when requested', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([
      {
        id: id1,
        tanggal: new Date('2024-05-01'),
        status: STATUS.BELUM,
        deskripsi: 'laporan',
        penugasan: { bulan: '5', kegiatan: { team: { namaTim: 'A' } } },
      },
      {
        id: id2,
        tambahanId: id2,
        tanggal: new Date('2024-05-02'),
        status: STATUS.BELUM,
        deskripsi: 'desc',
        buktiLink: null,
        penugasan: null,
        tambahan: {
          id: id2,
          nama: 'tambahan',
          deskripsi: 'desc',
          team: { namaTim: 'A' },
          kegiatan: { deskripsi: 'd', team: { namaTim: 'A' } },
        },
      },
    ]);

    const res = await service.getByMonthWeek(id1, '5', undefined, true);

    expect(prisma.kegiatanTambahan.findMany).not.toHaveBeenCalled();
    expect(res.length).toBe(2);
    const tambahan = res.find((r) => r.id === id2);
    expect(tambahan?.type).toBe('tambahan');
  });

  it('handles laporan without penugasan when including tambahan', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([
      {
        id: id1,
        tanggal: new Date('2024-05-03'),
        status: STATUS.BELUM,
        deskripsi: 'no penugasan',
        penugasan: null,
      },
    ]);
    prisma.kegiatanTambahan.findMany.mockResolvedValue([]);

    const res = await service.getByMonthWeek(id1, undefined, undefined, true);

    expect(res).toHaveLength(1);
    expect(res[0].penugasan).toBeNull();
  });
});
