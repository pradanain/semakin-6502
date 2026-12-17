import { LaporanService } from '@modules/laporan/laporan.service';
import { STATUS } from '@shared/constants/status.constants';

import type { PrismaService } from '@core/database/prisma.service';
import type { NotificationsService } from '@modules/notifications/notifications.service';

type SyncService = {
  syncPenugasanStatus: (
    id: string,
    options: { markComplete?: boolean; progressPercent?: number }
  ) => Promise<void>;
};

describe('LaporanService.syncPenugasanStatus', () => {
  let prisma: {
    penugasan: { findUnique: jest.Mock; update: jest.Mock };
    laporanHarian: { findFirst: jest.Mock };
  };
  let service: LaporanService;

  beforeEach(() => {
    prisma = {
      penugasan: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'pen1',
          status: STATUS.SEDANG_DIKERJAKAN,
          kegiatan: {},
          pegawai: {},
        }),
        update: jest.fn(),
      },
      laporanHarian: {
        findFirst: jest.fn(),
      },
    };
    service = new LaporanService(
      prisma as unknown as PrismaService,
      {} as NotificationsService,
      undefined
    );
  });

  it('forces progressPercent to 100 when marking complete', async () => {
    await (service as unknown as SyncService).syncPenugasanStatus('pen1', {
      markComplete: true,
      progressPercent: 45,
    });

    expect(prisma.penugasan.findUnique).toHaveBeenCalledWith({
      where: { id: 'pen1' },
      include: {
        kegiatan: true,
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
    });
    expect(prisma.penugasan.update).toHaveBeenCalledWith({
      where: { id: 'pen1' },
      data: expect.objectContaining({
        progressPercent: 100,
        status: STATUS.SELESAI_DIKERJAKAN,
      }),
    });
    expect(prisma.laporanHarian.findFirst).not.toHaveBeenCalled();
  });

  it('sets progress to 100 even when no progress percent provided', async () => {
    await (service as unknown as SyncService).syncPenugasanStatus('pen1', {
      markComplete: true,
    });

    expect(prisma.penugasan.update).toHaveBeenCalledWith({
      where: { id: 'pen1' },
      data: expect.objectContaining({ progressPercent: 100 }),
    });
  });
});
