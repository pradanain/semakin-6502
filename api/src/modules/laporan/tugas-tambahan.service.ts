import { PrismaService } from '@core/database/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Inject,
  Logger,
} from '@nestjs/common';
import { invalidateCache, InvalidatableCache } from '@shared/cache/cache-invalidation';
import { getWeekOfMonthRange, getWitaMonthRange } from '@shared/calendar/week-of-month';
import { Role, ROLES } from '@shared/constants/roles.constants';
import { STATUS, Status } from '@shared/constants/status.constants';
import { clampProgress, hasBuktiLink } from '@shared/domain/report-rules';
import { getErrorClass } from '@shared/logging/error-details';
import { normalizePagination, paginationMeta } from '@shared/pagination/pagination';
import { PUBLIC_USER_SELECT } from '@shared/prisma/public-user-select';
import { ulid } from 'ulid';

import { AddTambahanDto } from './dto/add-tambahan.dto';
import { SubmitTambahanLaporanDto } from './dto/submit-tambahan-laporan.dto';
import { UpdateTambahanDto } from './dto/update-tambahan.dto';

import type { Prisma } from '@prisma/client';

type ProgressSource = {
  status?: Status | string | null;
  laporan?: { status?: Status | string | null }[];
  progressPercent?: number | null;
};

const STATUS_PROGRESS_MAP: Record<Status, number> = {
  [STATUS.BELUM]: 0,
  [STATUS.SEDANG_DIKERJAKAN]: 50,
  [STATUS.SELESAI_DIKERJAKAN]: 100,
};

function mapTambahanProgress(source: ProgressSource) {
  const statuses: Status[] = [];

  if (source.status && STATUS_PROGRESS_MAP[source.status as Status] !== undefined) {
    statuses.push(source.status as Status);
  }

  if (Array.isArray(source.laporan)) {
    for (const laporan of source.laporan) {
      if (laporan?.status && STATUS_PROGRESS_MAP[laporan.status as Status] !== undefined) {
        statuses.push(laporan.status as Status);
      }
    }
  }

  if (statuses.length === 0) {
    return 0;
  }

  return Math.max(...statuses.map((status) => STATUS_PROGRESS_MAP[status]));
}

function resolveTambahanProgress(source: ProgressSource) {
  const stored = clampProgress(source.progressPercent ?? null);
  if (typeof stored === 'number') {
    return stored;
  }
  return mapTambahanProgress(source);
}

function withTambahanProgress<T extends ProgressSource>(
  tambahan: T
): Omit<T, 'laporan'> & { progressPercent: number } {
  const progressPercent = resolveTambahanProgress(tambahan);
  const { laporan, ...rest } = tambahan as T & { laporan?: unknown };
  void laporan;

  return {
    ...(rest as Omit<T, 'laporan'>),
    progressPercent,
  };
}

type SyncOptions = {
  markComplete?: boolean;
  progressPercent?: number;
  progressNote?: string;
};

const TAMBAHAN_CACHE_PREFIXES = ['monitoring:'];

type TambahanListFilter = {
  teamId?: string;
  teamIds?: string[];
  userId?: string;
  bulan?: number;
  tahun?: number;
  minggu?: number;
  search?: string;
};

@Injectable()
export class TambahanService {
  private readonly logger = new Logger(TambahanService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER)
    private cache?: InvalidatableCache
  ) {}

  private buildListWhere(filter: TambahanListFilter): Prisma.KegiatanTambahanWhereInput {
    const where: Prisma.KegiatanTambahanWhereInput = {};
    if (filter.teamId) where.teamId = filter.teamId;
    else if (filter.teamIds) where.teamId = { in: filter.teamIds };
    if (filter.userId) where.userId = filter.userId;

    if (filter.tahun && filter.bulan) {
      const range = filter.minggu
        ? getWeekOfMonthRange(filter.tahun, filter.bulan, filter.minggu)
        : getWitaMonthRange(filter.tahun, filter.bulan);
      if (range) where.tanggal = { gte: range.start, lt: range.end };
    } else if (filter.tahun) {
      const start = getWitaMonthRange(filter.tahun, 1)?.start;
      const end = getWitaMonthRange(filter.tahun + 1, 1)?.start;
      if (start && end) where.tanggal = { gte: start, lt: end };
    }

    if (filter.search) {
      where.OR = [
        { nama: { contains: filter.search } },
        { deskripsi: { contains: filter.search } },
        { user: { nama: { contains: filter.search } } },
        { kegiatan: { team: { namaTim: { contains: filter.search } } } },
      ];
    }
    return where;
  }

  private async invalidateCache(keys: string | string[] = TAMBAHAN_CACHE_PREFIXES) {
    const arr = Array.isArray(keys) ? keys : [keys];
    await invalidateCache(this.cache, arr);
  }

  private async syncStatus(tambahanId: string, options: SyncOptions = {}) {
    try {
      const tambahan = await this.prisma.kegiatanTambahan.findUnique({
        where: { id: tambahanId },
      });
      if (!tambahan) return;

      const updateData: Prisma.KegiatanTambahanUpdateInput = {};

      if (typeof options.progressPercent === 'number') {
        const clamped = clampProgress(options.progressPercent);
        if (typeof clamped === 'number') {
          updateData.progressPercent = clamped;
        }
      }

      if (options.progressNote !== undefined) {
        const note = options.progressNote?.trim();
        updateData.progressNote = note && note.length ? note : null;
      }

      let statusToApply: Status | undefined;

      if (options.markComplete === true) {
        statusToApply = STATUS.SELESAI_DIKERJAKAN;
        updateData.progressPercent = 100;
      } else {
        const latest = await this.prisma.laporanHarian.findFirst({
          where: { tambahanId },
          orderBy: { tanggal: 'desc' },
        });

        if (!latest) {
          if (tambahan.status === STATUS.SELESAI_DIKERJAKAN && options.markComplete !== false) {
            statusToApply = STATUS.SELESAI_DIKERJAKAN;
          } else {
            statusToApply = STATUS.BELUM;
          }
        } else {
          const latestStatus = latest.status as Status;
          if (latestStatus === STATUS.SELESAI_DIKERJAKAN) {
            if (options.markComplete === false) {
              statusToApply = STATUS.SEDANG_DIKERJAKAN;
            } else if (tambahan.status === STATUS.SELESAI_DIKERJAKAN) {
              statusToApply = STATUS.SELESAI_DIKERJAKAN;
            } else {
              statusToApply = STATUS.SEDANG_DIKERJAKAN;
            }
          } else {
            statusToApply = latestStatus;
          }
        }
      }

      if (statusToApply && tambahan.status !== statusToApply) {
        updateData.status = statusToApply;
      }

      if (Object.keys(updateData).length) {
        await this.prisma.kegiatanTambahan.update({
          where: { id: tambahanId },
          data: updateData,
        });
      }
    } catch (error) {
      this.logger.error(`Failed to sync tambahan status (${getErrorClass(error)})`);
    }
  }
  async add(data: AddTambahanDto & { userId: string }) {
    if (data.status === STATUS.SELESAI_DIKERJAKAN && !hasBuktiLink(data.buktiLink)) {
      throw new BadRequestException('buktiLink diperlukan ketika status selesai');
    }
    const master = await this.prisma.masterKegiatan.findUnique({
      where: { id: data.kegiatanId },
    });

    if (!master) throw new NotFoundException('master kegiatan tidak ditemukan');
    return this.prisma.kegiatanTambahan.create({
      data: {
        id: ulid(),
        nama: master.namaKegiatan,
        tanggal: new Date(data.tanggal),
        status: data.status,
        capaianKegiatan: data.capaianKegiatan,
        buktiLink: hasBuktiLink(data.buktiLink) ? data.buktiLink : undefined,
        deskripsi: data.deskripsi,
        tanggalSelesai: data.tanggalSelesai ? new Date(data.tanggalSelesai) : undefined,
        tanggalSelesaiAkhir: data.tanggalSelesaiAkhir
          ? new Date(data.tanggalSelesaiAkhir)
          : undefined,
        userId: data.userId,
        kegiatanId: master.id,
        teamId: master.teamId,
        progressPercent:
          data.status === STATUS.SELESAI_DIKERJAKAN
            ? 100
            : data.status === STATUS.SEDANG_DIKERJAKAN
              ? 50
              : 0,
      },
      include: { kegiatan: { include: { team: true } } },
    });
  }

  async getByUser(userId: string) {
    const items = await this.prisma.kegiatanTambahan.findMany({
      where: { userId },
      include: {
        kegiatan: { include: { team: true } },
        laporan: { select: { status: true } },
      },
    });

    return items.map((item) => withTambahanProgress(item));
  }

  async getAll(filter: TambahanListFilter = {}) {
    const where = this.buildListWhere(filter);
    const items = await this.prisma.kegiatanTambahan.findMany({
      where,
      include: {
        kegiatan: { include: { team: true } },
        user: { select: PUBLIC_USER_SELECT },
        laporan: { select: { status: true } },
      },
      orderBy: { tanggal: 'desc' },
    });

    return items.map((item) => withTambahanProgress(item));
  }

  async getAllPage(filter: TambahanListFilter = {}, page?: number, limit?: number) {
    const where = this.buildListWhere(filter);
    const pagination = normalizePagination(page, limit);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.kegiatanTambahan.count({ where }),
      this.prisma.kegiatanTambahan.findMany({
        where,
        include: {
          kegiatan: { include: { team: true } },
          user: { select: PUBLIC_USER_SELECT },
          laporan: { select: { status: true } },
        },
        orderBy: [{ status: 'asc' }, { tanggal: 'desc' }],
        skip: pagination.skip,
        take: pagination.limit,
      }),
    ]);
    return {
      data: items.map((item) => withTambahanProgress(item)),
      meta: paginationMeta(pagination.page, pagination.limit, total),
    };
  }

  async getOne(id: string, userId: string, roles: Role[]) {
    const where: Prisma.KegiatanTambahanWhereInput = { id };
    const allowed: Role[] = [ROLES.ADMIN, ROLES.PIMPINAN];
    const canViewAll = roles.some((role) => allowed.includes(role));
    if (!canViewAll) {
      where.userId = userId;
    }
    const item = await this.prisma.kegiatanTambahan.findFirst({
      where,
      include: {
        kegiatan: { include: { team: true } },
        user: { select: PUBLIC_USER_SELECT },
      },
    });

    if (!item) return item;

    return {
      ...item,
      progressPercent: resolveTambahanProgress(item),
    };
  }

  async update(id: string, data: UpdateTambahanDto, userId: string) {
    const updateData: Prisma.KegiatanTambahanUncheckedUpdateInput = {};

    if (data.kegiatanId !== undefined) {
      const master = await this.prisma.masterKegiatan.findUnique({
        where: { id: data.kegiatanId },
      });
      if (!master) throw new NotFoundException('master kegiatan tidak ditemukan');
      updateData.kegiatanId = master.id;
      updateData.nama = master.namaKegiatan;
      updateData.teamId = master.teamId;
    }

    if (data.tanggal !== undefined) {
      updateData.tanggal = new Date(data.tanggal);
    }
    if (data.status !== undefined) {
      updateData.status = data.status;
      if (data.status === STATUS.SELESAI_DIKERJAKAN) {
        updateData.progressPercent = 100;
      } else if (data.status === STATUS.BELUM) {
        updateData.progressPercent = 0;
      }
    }
    if (data.buktiLink !== undefined) {
      updateData.buktiLink = hasBuktiLink(data.buktiLink) ? data.buktiLink : null;
    }
    if (data.deskripsi !== undefined) {
      updateData.deskripsi = data.deskripsi;
    }
    if (data.capaianKegiatan !== undefined) {
      updateData.capaianKegiatan = data.capaianKegiatan;
    }
    if (data.progressPercent !== undefined) {
      const clamped = clampProgress(data.progressPercent);
      if (typeof clamped === 'number') {
        updateData.progressPercent = clamped;
      }
    }
    if (data.progressNote !== undefined) {
      const note = data.progressNote?.trim();
      updateData.progressNote = note && note.length ? note : null;
    }
    if (data.tanggalSelesai !== undefined) {
      updateData.tanggalSelesai = new Date(data.tanggalSelesai);
    }
    if (data.tanggalSelesaiAkhir !== undefined) {
      updateData.tanggalSelesaiAkhir = new Date(data.tanggalSelesaiAkhir);
    }
    const existing = await this.prisma.kegiatanTambahan.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      const any = await this.prisma.kegiatanTambahan.findUnique({
        where: { id },
      });
      if (!any) throw new NotFoundException('tugas tambahan tidak ditemukan');
      throw new ForbiddenException('bukan tugas tambahan anda');
    }
    const finalStatus: Status = (data.status ?? existing.status) as Status;
    const finalBukti = data.buktiLink !== undefined ? data.buktiLink : existing.buktiLink;
    if (finalStatus === STATUS.SELESAI_DIKERJAKAN && !hasBuktiLink(finalBukti)) {
      throw new BadRequestException('buktiLink diperlukan ketika status selesai');
    }
    if (finalStatus === STATUS.SELESAI_DIKERJAKAN) {
      const laporanCount = await this.prisma.laporanHarian.count({
        where: { tambahanId: id },
      });
      if (laporanCount === 0) {
        throw new BadRequestException('Tidak dapat menandai selesai tanpa laporan harian');
      }
    }
    return this.prisma.kegiatanTambahan.update({
      where: { id },
      data: updateData,
      include: { kegiatan: { include: { team: true } } },
    });
  }

  async remove(id: string, userId: string) {
    const existing = await this.prisma.kegiatanTambahan.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      const any = await this.prisma.kegiatanTambahan.findUnique({
        where: { id },
      });
      if (!any) throw new NotFoundException('tugas tambahan tidak ditemukan');
      throw new ForbiddenException('bukan tugas tambahan anda');
    }
    const count = await this.prisma.laporanHarian.count({
      where: { tambahanId: id },
    });
    if (count > 0) {
      throw new BadRequestException('Hapus laporan harian tugas tambahan ini terlebih dahulu');
    }
    return this.prisma.kegiatanTambahan.delete({ where: { id } });
  }

  async addLaporan(id: string, data: SubmitTambahanLaporanDto, userId: string, roles: Role[]) {
    const hasRole = (role: Role) => roles.includes(role);
    const isPimpinanOnly = roles.length > 0 && roles.every((role) => role === ROLES.PIMPINAN);
    if (isPimpinanOnly) {
      throw new ForbiddenException('pimpinan tidak diizinkan');
    }
    if (data.status === STATUS.SELESAI_DIKERJAKAN && !hasBuktiLink(data.buktiLink)) {
      throw new BadRequestException('buktiLink diperlukan ketika status selesai');
    }

    const tambahan = await this.prisma.kegiatanTambahan.findUnique({
      where: { id },
    });
    if (!tambahan) throw new NotFoundException('tugas tambahan tidak ditemukan');

    let targetId = data.pegawaiId ?? userId;
    if (tambahan.userId !== targetId) {
      if (hasRole(ROLES.ADMIN)) {
        targetId = tambahan.userId;
      } else if (hasRole(ROLES.KETUA)) {
        const leader = await this.prisma.member.findFirst({
          where: { teamId: tambahan.teamId, userId, isLeader: true },
        });
        if (!leader) throw new ForbiddenException('bukan tugas tambahan anda');
        targetId = tambahan.userId;
      } else {
        throw new ForbiddenException('bukan tugas tambahan anda');
      }
    }

    const markComplete =
      typeof data.markTambahanSelesai === 'boolean' ? data.markTambahanSelesai : undefined;
    const progressPercent = clampProgress(
      typeof data.progressPercent === 'number'
        ? data.progressPercent
        : markComplete === true
          ? 100
          : undefined
    );

    const laporan = await this.prisma.laporanHarian.create({
      data: {
        id: ulid(),
        tambahanId: id,
        pegawaiId: targetId,
        tanggal: new Date(data.tanggal),
        status: data.status,
        capaianKegiatan: data.capaianKegiatan,
        deskripsi: data.deskripsi,
        buktiLink: hasBuktiLink(data.buktiLink) ? data.buktiLink : undefined,
        catatan: data.catatan || undefined,
        progressPenugasan: progressPercent,
      },
    });

    await this.syncStatus(id, {
      markComplete,
      progressPercent,
      progressNote: data.progressNote,
    });
    await this.invalidateCache();
    return laporan;
  }
}
