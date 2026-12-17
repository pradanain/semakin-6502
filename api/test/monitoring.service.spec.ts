import { MonitoringService } from '@modules/monitoring/monitoring.service';
import { ROLES } from '@shared/constants/roles.constants';
import { STATUS } from '@shared/constants/status.constants';

import type { PrismaService } from '@core/database/prisma.service';
import type { MonitoringCacheService } from '@modules/monitoring/services/monitoring-cache.service';

describe('MonitoringService aggregated', () => {
  const prisma = {
    laporanHarian: { findMany: jest.fn() },
    penugasan: { findMany: jest.fn() },
    kegiatanTambahan: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
  };
  const cache = {
    get: jest.fn(),
    set: jest.fn(),
    wrap: jest.fn((_: string, __: number, factory: () => Promise<unknown>) => factory()),
    reset: jest.fn().mockResolvedValue(undefined),
  };
  const service = new MonitoringService(
    prisma as unknown as PrismaService,
    cache as unknown as MonitoringCacheService
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.laporanHarian.findMany.mockResolvedValue([]);
    prisma.penugasan.findMany.mockResolvedValue([]);
    prisma.kegiatanTambahan.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([]);
    cache.get.mockResolvedValue(null);
    cache.set.mockResolvedValue(undefined);
    cache.wrap.mockImplementation((_: string, __: number, factory: () => Promise<unknown>) =>
      factory()
    );
  });

  it('harian marks adaKegiatan even when timestamps include time components', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([
      { tanggal: new Date('2024-05-05T15:30:00.000Z') },
    ]);

    const res = await service.harian('2024-05-01');

    expect(res).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tanggal: expect.stringContaining('2024-05-05'),
          adaKegiatan: true,
        }),
      ])
    );
  });

  it('harianAll aggregates and includes users without reports', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: '1', nama: 'A' },
      { id: '2', nama: 'B' },
      { id: '3', nama: 'C' },
    ]);
    prisma.laporanHarian.findMany.mockResolvedValue([
      {
        pegawaiId: '2',
        status: STATUS.SELESAI_DIKERJAKAN,
        buktiLink: 'link',
        pegawai: { nama: 'B' },
      },
      { pegawaiId: '1', status: STATUS.BELUM, pegawai: { nama: 'A' } },
      {
        pegawaiId: '1',
        status: STATUS.SELESAI_DIKERJAKAN,
        buktiLink: 'link',
        pegawai: { nama: 'A' },
      },
    ]);
    const res = await service.harianAll('2024-05-01');
    expect(res).toEqual([
      { userId: '1', nama: 'A', selesai: 1, total: 2, persen: 50 },
      { userId: '2', nama: 'B', selesai: 1, total: 1, persen: 100 },
      { userId: '3', nama: 'C', selesai: 0, total: 0, persen: 0 },
    ]);
  });

  it('harianAll returns zero metrics for all users when no reports', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([
      { id: '1', nama: 'A' },
      { id: '2', nama: 'B' },
    ]);
    const res = await service.harianAll('2024-05-01');
    expect(res).toEqual([
      { userId: '1', nama: 'A', selesai: 0, total: 0, persen: 0 },
      { userId: '2', nama: 'B', selesai: 0, total: 0, persen: 0 },
    ]);
  });

  it('mingguanAll aggregates and sorts', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: '1', nama: 'A' },
      { id: '2', nama: 'B' },
    ]);
    prisma.laporanHarian.findMany.mockResolvedValue([
      { pegawaiId: '2', status: STATUS.SELESAI_DIKERJAKAN, buktiLink: 'link' },
      { pegawaiId: '1', status: STATUS.BELUM },
      { pegawaiId: '1', status: STATUS.SELESAI_DIKERJAKAN, buktiLink: 'link' },
    ]);
    const res = await service.mingguanAll('2024-05-01');
    expect(res).toEqual([
      { userId: '1', nama: 'A', selesai: 1, total: 2, persen: 50 },
      { userId: '2', nama: 'B', selesai: 1, total: 1, persen: 100 },
    ]);
  });

  it('mingguanAll returns zero metrics for all users when no reports', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([
      { id: '1', nama: 'A' },
      { id: '2', nama: 'B' },
    ]);
    const res = await service.mingguanAll('2024-05-01');
    expect(res).toEqual([
      { userId: '1', nama: 'A', selesai: 0, total: 0, persen: 0 },
      { userId: '2', nama: 'B', selesai: 0, total: 0, persen: 0 },
    ]);
  });

  it('mingguan calculates progress from assignments and marks presence', async () => {
    prisma.penugasan.findMany.mockResolvedValue([
      { status: STATUS.SELESAI_DIKERJAKAN },
      { status: STATUS.BELUM },
    ]);
    prisma.kegiatanTambahan.findMany.mockResolvedValue([{ status: STATUS.SELESAI_DIKERJAKAN }]);
    prisma.laporanHarian.findMany.mockResolvedValue([
      {
        tanggal: new Date('2024-04-29'),
        status: STATUS.SELESAI_DIKERJAKAN,
        buktiLink: 'link',
      },
      { tanggal: new Date('2024-05-01'), status: STATUS.BELUM },
    ]);

    const res = await service.mingguan('2024-05-01');

    expect(prisma.penugasan.findMany).toHaveBeenCalledWith({
      where: { minggu: 1, bulan: '5', tahun: 2024 },
      select: { status: true },
    });

    expect(res.totalTugas).toBe(3);
    expect(res.totalSelesai).toBe(2);
    expect(res.detail.length).toBe(4);
    const detail = res.detail as Array<{ hari: string; total: number; persen: number }>;
    const days = detail.map((d) => d.hari);
    expect(days).toEqual(['Rabu', 'Kamis', 'Jumat', 'Sabtu']);
    expect(detail[0]).toMatchObject({ total: 1, selesai: 0, persen: 0 });
    expect(detail.slice(1).every((d) => d.total === 0 && d.persen === 0)).toBe(true);
    expect(detail.find((d) => d.hari === 'Senin')).toBeUndefined();
  });

  it('bulananAll aggregates and passes bulan filter', async () => {
    prisma.penugasan.findMany.mockResolvedValue([
      { pegawaiId: '2', bulan: '1', status: STATUS.SELESAI_DIKERJAKAN, pegawai: { nama: 'B' } },
      { pegawaiId: '1', bulan: '1', status: STATUS.BELUM, pegawai: { nama: 'A' } },
      { pegawaiId: '1', bulan: '1', status: STATUS.SELESAI_DIKERJAKAN, pegawai: { nama: 'A' } },
    ]);
    prisma.kegiatanTambahan.findMany.mockResolvedValue([
      {
        userId: '1',
        status: STATUS.SELESAI_DIKERJAKAN,
        tanggal: new Date('2024-01-05T00:00:00.000Z'),
        user: { nama: 'A' },
      },
      {
        userId: '2',
        status: STATUS.BELUM,
        tanggal: new Date('2024-01-10T00:00:00.000Z'),
        user: { nama: 'B' },
      },
    ]);
    const res = await service.bulananAll('2024', '3', '1');
    expect(prisma.penugasan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tahun: 2024,
          kegiatan: { teamId: '3' },
          pegawai: expect.objectContaining({
            roles: { none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } } },
            NOT: { username: { startsWith: 'demo' } },
          }),
        }),
        include: {
          pegawai: {
            select: {
              id: true,
              nama: true,
              username: true,
              email: true,
              phone: true,
            },
          },
        },
      })
    );
    expect(prisma.kegiatanTambahan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          teamId: '3',
          tanggal: {
            gte: new Date(Date.UTC(2024, 0, 1)),
            lte: new Date(Date.UTC(2025, 0, 0)),
          },
        }),
        include: {
          user: {
            select: {
              id: true,
              nama: true,
              username: true,
              email: true,
              phone: true,
            },
          },
        },
      })
    );
    expect(res).toEqual([
      { userId: '1', nama: 'A', selesai: 2, total: 3, persen: 67 },
      { userId: '2', nama: 'B', selesai: 1, total: 2, persen: 50 },
    ]);
  });

  it('harianBulan groups by user and counts records', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: '1', nama: 'A' },
      { id: '2', nama: 'B' },
      { id: '3', nama: 'C' },
    ]);
    prisma.laporanHarian.findMany.mockResolvedValue([
      { pegawaiId: '1', tanggal: new Date('2024-05-02'), pegawai: { nama: 'A' } },
      { pegawaiId: '1', tanggal: new Date('2024-05-02'), pegawai: { nama: 'A' } },
      { pegawaiId: '2', tanggal: new Date('2024-05-01'), pegawai: { nama: 'B' } },
    ]);
    const res = await service.harianBulan('2024-05-10');
    expect(res.map((u) => u.nama)).toEqual(['A', 'B', 'C']);
    expect(res[0].detail.length).toBe(31);
    expect(res[0].detail[1]).toEqual({ tanggal: '2024-05-02T00:00:00.000Z', count: 2 });
    expect(res[1].detail[0]).toEqual({ tanggal: '2024-05-01T00:00:00.000Z', count: 1 });
    expect(res[2].detail.every((d) => d.count === 0)).toBe(true);
  });

  it('harianBulan returns zero counts for all users when no reports', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([
      { id: '1', nama: 'A' },
      { id: '2', nama: 'B' },
    ]);
    const res = await service.harianBulan('2024-05-10');
    const zeroDetail = Array.from({ length: 31 }, (_, i) => ({
      tanggal: new Date(Date.UTC(2024, 4, i + 1)).toISOString(),
      count: 0,
    }));
    expect(res).toEqual([
      { userId: '1', nama: 'A', detail: zeroDetail },
      { userId: '2', nama: 'B', detail: zeroDetail },
    ]);
  });

  it('mingguanBulan aggregates per week', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: '1', nama: 'A' },
      { id: '2', nama: 'B' },
    ]);
    prisma.penugasan.findMany.mockResolvedValue([
      {
        pegawaiId: '1',
        minggu: 1,
        status: STATUS.SELESAI_DIKERJAKAN,
        pegawai: { nama: 'A' },
      },
      {
        pegawaiId: '1',
        minggu: 2,
        status: STATUS.BELUM,
        pegawai: { nama: 'A' },
      },
      {
        pegawaiId: '2',
        minggu: 3,
        status: STATUS.SELESAI_DIKERJAKAN,
        pegawai: { nama: 'B' },
      },
    ]);
    prisma.laporanHarian.findMany.mockResolvedValue([
      {
        pegawaiId: '1',
        tanggal: new Date('2024-05-02'),
        status: STATUS.SELESAI_DIKERJAKAN,
        buktiLink: 'link',
      },
      {
        pegawaiId: '1',
        tanggal: new Date('2024-05-08'),
        status: STATUS.BELUM,
      },
      {
        pegawaiId: '2',
        tanggal: new Date('2024-05-15'),
        status: STATUS.SELESAI_DIKERJAKAN,
        buktiLink: 'link',
      },
    ]);
    const res = await service.mingguanBulan('2024-05-10');
    expect(res).toEqual([
      {
        userId: '1',
        nama: 'A',
        weeks: [
          { selesai: 1, total: 1, persen: 100, laporanTotal: 1, laporanSelesai: 1 },
          { selesai: 0, total: 1, persen: 0, laporanTotal: 1, laporanSelesai: 0 },
          { selesai: 0, total: 0, persen: 0, laporanTotal: 0, laporanSelesai: 0 },
          { selesai: 0, total: 0, persen: 0, laporanTotal: 0, laporanSelesai: 0 },
          { selesai: 0, total: 0, persen: 0, laporanTotal: 0, laporanSelesai: 0 },
        ],
      },
      {
        userId: '2',
        nama: 'B',
        weeks: [
          { selesai: 0, total: 0, persen: 0, laporanTotal: 0, laporanSelesai: 0 },
          { selesai: 0, total: 0, persen: 0, laporanTotal: 0, laporanSelesai: 0 },
          { selesai: 1, total: 1, persen: 100, laporanTotal: 1, laporanSelesai: 1 },
          { selesai: 0, total: 0, persen: 0, laporanTotal: 0, laporanSelesai: 0 },
          { selesai: 0, total: 0, persen: 0, laporanTotal: 0, laporanSelesai: 0 },
        ],
      },
    ]);
  });

  it('mingguanBulan returns zero weeks for all users when no reports', async () => {
    prisma.laporanHarian.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([
      { id: '1', nama: 'A' },
      { id: '2', nama: 'B' },
    ]);
    const res = await service.mingguanBulan('2024-05-10');
    const zeroWeeks = () =>
      Array.from({ length: 5 }, () => ({
        selesai: 0,
        total: 0,
        persen: 0,
        laporanTotal: 0,
        laporanSelesai: 0,
      }));
    expect(res).toEqual([
      { userId: '1', nama: 'A', weeks: zeroWeeks() },
      { userId: '2', nama: 'B', weeks: zeroWeeks() },
    ]);
  });

  it('penugasanBulan aggregates per week', async () => {
    prisma.penugasan.findMany.mockResolvedValue([
      { minggu: 1, status: STATUS.SELESAI_DIKERJAKAN },
      { minggu: 1, status: STATUS.BELUM },
      { minggu: 3, status: STATUS.SELESAI_DIKERJAKAN },
    ]);
    prisma.kegiatanTambahan.findMany.mockResolvedValue([
      { tanggal: new Date('2024-05-02T00:00:00.000Z'), status: STATUS.SELESAI_DIKERJAKAN },
      { tanggal: new Date('2024-05-18T00:00:00.000Z'), status: STATUS.BELUM },
    ]);

    const res = await service.penugasanBulan('2024-05-10');
    expect(prisma.penugasan.findMany).toHaveBeenCalledWith({
      where: { tahun: 2024, bulan: '5' },
      select: { minggu: true, status: true },
    });
    const zero = { selesai: 0, total: 0, persen: 0 };
    expect(res).toEqual([
      { minggu: 1, selesai: 2, total: 3, persen: 67 },
      { minggu: 2, ...zero },
      { minggu: 3, selesai: 1, total: 2, persen: 50 },
      { minggu: 4, ...zero },
      { minggu: 5, ...zero },
    ]);
  });

  it('bulanan averages weekly progress', async () => {
    const weeks = [
      { minggu: 1, selesai: 1, total: 1, persen: 100 },
      { minggu: 2, selesai: 0, total: 1, persen: 0 },
      { minggu: 3, selesai: 1, total: 1, persen: 100 },
    ];
    const spy = jest.spyOn(service, 'penugasanBulan').mockResolvedValue(weeks);

    const res = await service.bulanan('2024');
    expect(spy).toHaveBeenCalledTimes(12);
    expect(res[0]).toEqual({ bulan: 'Januari', persen: 67 });

    const resUser = await service.bulanan('2024', undefined, '1');
    expect(resUser[0]).toEqual({ bulan: 'Januari', persen: 67 });
  });

  it('bulananMatrix aggregates per month', async () => {
    prisma.penugasan.findMany.mockResolvedValue([
      {
        pegawaiId: '1',
        bulan: '1',
        status: STATUS.SELESAI_DIKERJAKAN,
        pegawai: { nama: 'A' },
      },
      {
        pegawaiId: '1',
        bulan: '2',
        status: STATUS.BELUM,
        pegawai: { nama: 'A' },
      },
      {
        pegawaiId: '2',
        bulan: '1',
        status: STATUS.SELESAI_DIKERJAKAN,
        pegawai: { nama: 'B' },
      },
    ]);
    prisma.kegiatanTambahan.findMany.mockResolvedValue([
      {
        userId: '1',
        tanggal: new Date('2024-02-05T00:00:00.000Z'),
        status: STATUS.SELESAI_DIKERJAKAN,
        user: { nama: 'A' },
      },
      {
        userId: '2',
        tanggal: new Date('2024-01-20T00:00:00.000Z'),
        status: STATUS.BELUM,
        user: { nama: 'B' },
      },
    ]);

    const res = await service.bulananMatrix('2024');
    const zero = { selesai: 0, total: 0, persen: 0 };
    expect(res).toEqual([
      {
        userId: '1',
        nama: 'A',
        months: [
          { selesai: 1, total: 1, persen: 100 },
          { selesai: 1, total: 2, persen: 50 },
          ...Array(10).fill(zero),
        ],
      },
      {
        userId: '2',
        nama: 'B',
        months: [{ selesai: 1, total: 2, persen: 50 }, ...Array(11).fill(zero)],
      },
    ]);
  });

  it('laporanTerlambat categorizes users by last report date and excludes admin/pimpinan', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2024-05-10'));
    prisma.user.findMany.mockResolvedValue([
      {
        id: '1',
        nama: 'A',
        roles: [{ role: { name: ROLES.ANGGOTA } }],
        laporan: [{ tanggal: new Date('2024-05-02') }],
      },
      {
        id: '2',
        nama: 'B',
        roles: [{ role: { name: ROLES.KETUA } }],
        laporan: [{ tanggal: new Date('2024-05-05') }],
      },
    ]);

    const res = await service.laporanTerlambat();
    expect(res.day7).toEqual([]);
    expect(res.day3).toHaveLength(2);
    expect(res.day3).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: '1', nama: 'A', lastDate: expect.any(String) }),
        expect.objectContaining({ userId: '2', nama: 'B', lastDate: expect.any(String) }),
      ])
    );
    expect(res.day1).toEqual([]);
    jest.useRealTimers();
  });

  it('laporanTerlambat merges role filter with team filter', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    await service.laporanTerlambat('1');
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: {
        roles: { none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } } },
        members: { some: { teamId: '1' } },
      },
      include: { laporan: { orderBy: { tanggal: 'desc' }, take: 1 } },
      orderBy: { nama: 'asc' },
    });
  });
});
