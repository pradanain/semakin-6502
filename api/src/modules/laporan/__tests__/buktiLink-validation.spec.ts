import { BadRequestException } from '@nestjs/common';
import { ROLES } from '@shared/constants/roles.constants';
import { STATUS } from '@shared/constants/status.constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { SubmitTambahanLaporanDto } from '../dto/submit-tambahan-laporan.dto';
import { UpdateTambahanDto } from '../dto/update-tambahan.dto';
import { LaporanService } from '../laporan.service';
import { TambahanService } from '../tugas-tambahan.service';

import type { PrismaService } from '@core/database/prisma.service';
import type { NotificationsService } from '@modules/notifications/notifications.service';

type PrismaMock = Record<string, Record<string, jest.Mock>>;

describe('Bukti link validation', () => {
  describe('LaporanService.submit', () => {
    let service: LaporanService;
    let prisma: PrismaMock;

    beforeEach(() => {
      prisma = {
        laporanHarian: {
          create: jest.fn().mockResolvedValue({ id: 'laporan' }),
          findFirst: jest.fn().mockResolvedValue(null),
          findUnique: jest.fn(),
          update: jest.fn(),
        },
        penugasan: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'pen1',
            pegawaiId: 'user1',
            kegiatan: { teamId: 'team' },
          }),
          update: jest.fn().mockResolvedValue({}),
        },
        member: { findFirst: jest.fn() },
      };
      service = new LaporanService(
        prisma as unknown as PrismaService,
        { create: jest.fn() } as unknown as NotificationsService
      );
    });

    it('allows status SEDANG_DIKERJAKAN without buktiLink', async () => {
      const payload = {
        penugasanId: 'pen1',
        tanggal: '2024-05-01',
        status: STATUS.SEDANG_DIKERJAKAN,
        capaianKegiatan: 'cap',
        deskripsi: 'desc',
      };

      await expect(service.submit(payload as never, 'user1', [ROLES.ANGGOTA])).resolves.toEqual({
        id: 'laporan',
      });

      expect(prisma.laporanHarian.create).toHaveBeenCalled();
    });

    it('rejects status SELESAI_DIKERJAKAN without buktiLink', async () => {
      const payload = {
        penugasanId: 'pen1',
        tanggal: '2024-05-01',
        status: STATUS.SELESAI_DIKERJAKAN,
        capaianKegiatan: 'cap',
        deskripsi: 'desc',
        buktiLink: '',
      };

      await expect(service.submit(payload as never, 'user1', [ROLES.ANGGOTA])).rejects.toThrow(
        BadRequestException
      );

      expect(prisma.penugasan.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('TambahanService.addLaporan', () => {
    let service: TambahanService;
    let prisma: PrismaMock;

    beforeEach(() => {
      prisma = {
        kegiatanTambahan: {
          findUnique: jest.fn().mockResolvedValue({
            id: 't1',
            userId: 'user1',
            teamId: 'team',
          }),
          findFirst: jest.fn(),
          update: jest.fn(),
        },
        laporanHarian: {
          create: jest.fn().mockResolvedValue({ id: 'laporan' }),
          findFirst: jest.fn().mockResolvedValue(null),
        },
        member: { findFirst: jest.fn() },
      };
      service = new TambahanService(prisma as unknown as PrismaService);
    });

    it('allows status SEDANG_DIKERJAKAN without buktiLink', async () => {
      const payload = {
        tanggal: '2024-05-01',
        status: STATUS.SEDANG_DIKERJAKAN,
        capaianKegiatan: 'cap',
        deskripsi: 'desc',
      };

      await expect(
        service.addLaporan('t1', payload as never, 'user1', [ROLES.ANGGOTA])
      ).resolves.toEqual({ id: 'laporan' });

      expect(prisma.laporanHarian.create).toHaveBeenCalled();
    });

    it('rejects status SELESAI_DIKERJAKAN without buktiLink', async () => {
      const payload = {
        tanggal: '2024-05-01',
        status: STATUS.SELESAI_DIKERJAKAN,
        capaianKegiatan: 'cap',
        deskripsi: 'desc',
        buktiLink: ' ',
      };

      await expect(
        service.addLaporan('t1', payload as never, 'user1', [ROLES.ANGGOTA])
      ).rejects.toThrow(BadRequestException);

      expect(prisma.kegiatanTambahan.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('Tambahan DTO validation', () => {
    it('allows status SEDANG_DIKERJAKAN without buktiLink on submit DTO', async () => {
      const dto = plainToInstance(SubmitTambahanLaporanDto, {
        tanggal: '2024-05-01',
        status: STATUS.SEDANG_DIKERJAKAN,
        capaianKegiatan: 'cap',
        deskripsi: 'desc',
      });

      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
    });

    it('rejects status SELESAI_DIKERJAKAN without buktiLink on submit DTO', async () => {
      const dto = plainToInstance(SubmitTambahanLaporanDto, {
        tanggal: '2024-05-01',
        status: STATUS.SELESAI_DIKERJAKAN,
        capaianKegiatan: 'cap',
        deskripsi: 'desc',
      });

      const errors = await validate(dto);

      expect(errors.some((error) => error.property === 'buktiLink')).toBe(true);
    });

    it('allows status SEDANG_DIKERJAKAN without buktiLink on update DTO', async () => {
      const dto = plainToInstance(UpdateTambahanDto, {
        status: STATUS.SEDANG_DIKERJAKAN,
      });

      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
    });

    it('rejects status SELESAI_DIKERJAKAN without buktiLink on update DTO', async () => {
      const dto = plainToInstance(UpdateTambahanDto, {
        status: STATUS.SELESAI_DIKERJAKAN,
      });

      const errors = await validate(dto);

      expect(errors.some((error) => error.property === 'buktiLink')).toBe(true);
    });
  });
});
