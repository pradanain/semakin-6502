import { TambahanService } from '@modules/laporan/tugas-tambahan.service';

describe('TambahanService pagination', () => {
  it('returns a capped page using count and findMany queries', async () => {
    const prisma = {
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
      kegiatanTambahan: {
        count: jest.fn().mockReturnValue(Promise.resolve(101)),
        findMany: jest.fn().mockReturnValue(Promise.resolve([])),
      },
    };
    const service = new TambahanService(prisma as never);

    const result = await service.getAllPage({ teamId: 'team-1' }, 2, 500);

    expect(prisma.kegiatanTambahan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { teamId: 'team-1' },
        skip: 100,
        take: 100,
      })
    );
    expect(result.meta).toEqual({ page: 2, limit: 100, total: 101, totalPages: 2 });
  });

  it('applies WITA period and search filters before pagination', async () => {
    const prisma = {
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
      kegiatanTambahan: {
        count: jest.fn().mockReturnValue(Promise.resolve(0)),
        findMany: jest.fn().mockReturnValue(Promise.resolve([])),
      },
    };
    const service = new TambahanService(prisma as never);

    await service.getAllPage(
      { teamId: 'team-1', bulan: 5, tahun: 2024, minggu: 1, search: 'sensus' },
      1,
      10
    );

    expect(prisma.kegiatanTambahan.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        teamId: 'team-1',
        tanggal: {
          gte: new Date('2024-04-30T16:00:00.000Z'),
          lt: new Date('2024-05-04T16:00:00.000Z'),
        },
        OR: expect.any(Array),
      }),
    });
  });
});
