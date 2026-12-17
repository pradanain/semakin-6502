import { PrismaService } from '@core/database/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  Inject,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { invalidateCache, InvalidatableCache } from '@shared/cache/cache-invalidation';
import {
  getWeekOfMonth,
  getWeekOfMonthRange,
  getWitaMonthRange,
} from '@shared/calendar/week-of-month';
import { Role, ROLES } from '@shared/constants/roles.constants';
import { STATUS, Status } from '@shared/constants/status.constants';
import {
  clampProgress,
  endOfUtcDay,
  hasBuktiLink,
  isSameUtcWeek,
  startOfUtcWeek,
} from '@shared/domain/report-rules';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import { getErrorClass } from '@shared/logging/error-details';
import { normalizePagination, paginationMeta } from '@shared/pagination/pagination';
import { PUBLIC_USER_SELECT } from '@shared/prisma/public-user-select';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import { Workbook } from 'exceljs';
import { ulid } from 'ulid';

import { SubmitLaporanRangeDto } from './dto/submit-laporan-range.dto';
import { SubmitLaporanDto } from './dto/submit-laporan.dto';
import { UpdateLaporanDto } from './dto/update-laporan.dto';
import { NotificationsService } from '../notifications/notifications.service';

import type { LaporanHarian, Prisma } from '@prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;

function readNestedString(value: unknown, path: readonly string[]): string | undefined {
  let current: unknown = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === 'string' ? current : undefined;
}

function getExportActivity(row: unknown): { teamName: string; activityName: string } {
  const teamName =
    readNestedString(row, ['penugasan', 'kegiatan', 'team', 'namaTim']) ??
    readNestedString(row, ['tambahan', 'team', 'namaTim']) ??
    readNestedString(row, ['tambahan', 'kegiatan', 'team', 'namaTim']) ??
    '';
  const activityName =
    readNestedString(row, ['penugasan', 'kegiatan', 'namaKegiatan']) ??
    readNestedString(row, ['tambahan', 'nama']) ??
    readNestedString(row, ['tambahan', 'kegiatan', 'namaKegiatan']) ??
    '';
  return { teamName, activityName };
}

const LAPORAN_CACHE_PREFIXES = ['monitoring:'];

type SyncPenugasanOptions = {
  markComplete?: boolean;
  progressPercent?: number;
  progressNote?: string;
};

type SyncTambahanOptions = {
  markComplete?: boolean;
  progressPercent?: number;
  progressNote?: string;
};

type LaporanListFilters = {
  teamId?: string;
  bulan?: string;
  minggu?: string;
  tahun?: string;
  search?: string;
};

@Injectable()
export class LaporanService {
  private readonly logger = new Logger(LaporanService.name);
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    @Inject(CACHE_MANAGER)
    private cache?: InvalidatableCache
  ) {}

  private buildGetAllWhere(filters?: LaporanListFilters) {
    const { teamId, bulan, minggu, tahun, search } = filters || {};
    const where: Prisma.LaporanHarianWhereInput = {};
    const clauses: Prisma.LaporanHarianWhereInput[] = [];
    if (teamId) {
      clauses.push({
        OR: [{ penugasan: { kegiatan: { teamId } } }, { tambahan: { kegiatan: { teamId } } }],
      });
    }
    if (search) {
      clauses.push({
        OR: [
          { deskripsi: { contains: search } },
          { catatan: { contains: search } },
          { pegawai: { nama: { contains: search } } },
          { penugasan: { kegiatan: { namaKegiatan: { contains: search } } } },
          { tambahan: { nama: { contains: search } } },
        ],
      });
    }
    if (clauses.length) where.AND = clauses;

    if (bulan) {
      const monthNumber = parseInt(bulan, 10);
      const parsedYear = tahun ? parseInt(tahun, 10) : new Date().getFullYear();
      if (
        !Number.isNaN(monthNumber) &&
        monthNumber >= 1 &&
        monthNumber <= 12 &&
        !Number.isNaN(parsedYear)
      ) {
        const weekNumber = minggu ? parseInt(minggu, 10) : undefined;
        const range = weekNumber
          ? getWeekOfMonthRange(parsedYear, monthNumber, weekNumber)
          : getWitaMonthRange(parsedYear, monthNumber);
        if (range) where.tanggal = { gte: range.start, lt: range.end };
      }
    }

    const postFilterWeek = minggu && !bulan ? parseInt(minggu, 10) : undefined;
    return {
      where,
      postFilterWeek:
        postFilterWeek && !Number.isNaN(postFilterWeek) && postFilterWeek > 0
          ? postFilterWeek
          : undefined,
    };
  }

  private findLaporanList(
    where: Prisma.LaporanHarianWhereInput,
    pagination: { skip?: number; take?: number } = {}
  ) {
    return this.prisma.laporanHarian.findMany({
      where,
      orderBy: [{ status: 'asc' }, { tanggal: 'desc' }],
      include: {
        pegawai: { select: PUBLIC_USER_SELECT },
        penugasan: { include: { kegiatan: { include: { team: true } } } },
        tambahan: { include: { kegiatan: { include: { team: true } } } },
      },
      ...pagination,
    });
  }

  async getAll(skip?: number, take?: number, filters?: LaporanListFilters) {
    const pagination: { skip?: number; take?: number } = {};
    if (typeof skip === 'number' && skip >= 0) {
      pagination.skip = skip;
    }
    if (typeof take === 'number' && take > 0) {
      pagination.take = take;
    }

    const { where, postFilterWeek } = this.buildGetAllWhere(filters);
    const laporan = await this.findLaporanList(where, postFilterWeek ? {} : pagination);

    let result = laporan;

    if (postFilterWeek) {
      result = result
        .filter((row) => {
          const date = row.tanggal instanceof Date ? row.tanggal : new Date(row.tanggal);
          if (Number.isNaN(date.getTime())) return false;
          return getWeekOfMonth(date) === postFilterWeek;
        })
        .slice(
          pagination.skip,
          pagination.take ? (pagination.skip || 0) + pagination.take : undefined
        );
    }

    return result;
  }

  async getAllPage(page?: number, limit?: number, filters?: LaporanListFilters) {
    const pagination = normalizePagination(page, limit);
    const { where, postFilterWeek } = this.buildGetAllWhere(filters);
    if (postFilterWeek) {
      const allMatching = await this.getAll(undefined, undefined, filters);
      const total = allMatching.length;
      return {
        data: allMatching.slice(pagination.skip, pagination.skip + pagination.limit),
        meta: paginationMeta(pagination.page, pagination.limit, total),
      };
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.laporanHarian.count({ where }),
      this.findLaporanList(where, { skip: pagination.skip, take: pagination.limit }),
    ]);
    return {
      data,
      meta: paginationMeta(pagination.page, pagination.limit, total),
    };
  }

  private async invalidateCache(keys: string | string[] = LAPORAN_CACHE_PREFIXES) {
    const arr = Array.isArray(keys) ? keys : [keys];
    await invalidateCache(this.cache, arr, this.logger);
  }

  private async syncPenugasanStatus(penugasanId: string, options: SyncPenugasanOptions = {}) {
    try {
      const pen = await this.prisma.penugasan.findUnique({
        where: { id: penugasanId },
        include: { kegiatan: true, pegawai: { select: PUBLIC_USER_SELECT } },
      });
      if (!pen) return;

      const updateData: Prisma.PenugasanUpdateInput = {};

      if (typeof options.progressPercent === 'number') {
        if (!Number.isNaN(options.progressPercent)) {
          const clamped = Math.min(100, Math.max(0, Math.round(options.progressPercent)));
          updateData.progressPercent = clamped;
        }
      }

      if (options.progressNote !== undefined) {
        const note = options.progressNote?.trim();
        updateData.progressNote = note && note.length ? note : null;
      }

      let statusToApply: Status | undefined;
      let latest: { status?: string | null; progressPenugasan?: number | null } | null = null;

      if (options.markComplete === true) {
        statusToApply = STATUS.SELESAI_DIKERJAKAN;
        updateData.progressPercent = 100;
      } else {
        latest = await this.prisma.laporanHarian.findFirst({
          where: { penugasanId },
          orderBy: { tanggal: 'desc' },
          select: { status: true, progressPenugasan: true },
        });

        if (!latest) {
          if (pen.status === STATUS.SELESAI_DIKERJAKAN && options.markComplete !== false) {
            statusToApply = STATUS.SELESAI_DIKERJAKAN;
          } else {
            statusToApply = STATUS.BELUM;
          }
        } else {
          const latestStatus = latest.status as Status;
          if (latestStatus === STATUS.SELESAI_DIKERJAKAN) {
            if (options.markComplete === false) {
              statusToApply = STATUS.SEDANG_DIKERJAKAN;
            } else if (pen.status === STATUS.SELESAI_DIKERJAKAN) {
              statusToApply = STATUS.SELESAI_DIKERJAKAN;
            } else {
              statusToApply = STATUS.SEDANG_DIKERJAKAN;
            }
          } else {
            statusToApply = latestStatus;
          }
        }
      }

      if (typeof options.progressPercent !== 'number' && options.markComplete !== true) {
        const latestProgress = clampProgress(latest?.progressPenugasan ?? undefined);
        if (typeof latestProgress === 'number') {
          updateData.progressPercent = latestProgress;
        } else if (latest) {
          if (latest.status === STATUS.SELESAI_DIKERJAKAN) {
            updateData.progressPercent = 100;
          } else if (latest.status === STATUS.BELUM) {
            updateData.progressPercent = 0;
          }
        } else if (statusToApply === STATUS.SELESAI_DIKERJAKAN) {
          updateData.progressPercent = 100;
        } else if (statusToApply === STATUS.BELUM) {
          updateData.progressPercent = 0;
        }
      }

      if (statusToApply && pen.status !== statusToApply) {
        updateData.status = statusToApply;
      }

      if (Object.keys(updateData).length) {
        await this.prisma.penugasan.update({
          where: { id: penugasanId },
          data: updateData,
        });
      }
    } catch (err) {
      this.logger.error(`Failed to sync penugasan status (${getErrorClass(err)})`);
    }
  }

  private async syncTambahanStatus(tambahanId: string, options: SyncTambahanOptions = {}) {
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
      let latest: { status?: string | null; progressPenugasan?: number | null } | null = null;

      if (options.markComplete === true) {
        statusToApply = STATUS.SELESAI_DIKERJAKAN;
        updateData.progressPercent = 100;
      } else {
        latest = await this.prisma.laporanHarian.findFirst({
          where: { tambahanId },
          orderBy: { tanggal: 'desc' },
          select: { status: true, progressPenugasan: true },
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

      if (typeof options.progressPercent !== 'number' && options.markComplete !== true) {
        const latestProgress = clampProgress(latest?.progressPenugasan ?? undefined);
        if (typeof latestProgress === 'number') {
          updateData.progressPercent = latestProgress;
        } else if (latest) {
          if (latest.status === STATUS.SELESAI_DIKERJAKAN) {
            updateData.progressPercent = 100;
          } else if (latest.status === STATUS.BELUM) {
            updateData.progressPercent = 0;
          }
        } else if (statusToApply === STATUS.SELESAI_DIKERJAKAN) {
          updateData.progressPercent = 100;
        } else if (statusToApply === STATUS.BELUM) {
          updateData.progressPercent = 0;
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
    } catch (err) {
      this.logger.error(`Failed to sync tambahan status (${getErrorClass(err)})`);
    }
  }

  private buildAccessWhere(requester: AuthRequestUser): Prisma.LaporanHarianWhereInput | undefined {
    const { userId, roles } = requester;
    const isAdmin = roles.includes(ROLES.ADMIN);
    const isPimpinan = roles.includes(ROLES.PIMPINAN);
    if (isAdmin || isPimpinan) return undefined;

    const isKetua = roles.includes(ROLES.KETUA);
    if (isKetua) {
      return {
        OR: [
          { pegawaiId: userId },
          {
            penugasan: {
              kegiatan: { team: { members: { some: { userId, isLeader: true } } } },
            },
          },
          {
            tambahan: {
              team: { members: { some: { userId, isLeader: true } } },
            },
          },
        ],
      };
    }

    return { pegawaiId: userId };
  }

  private async assertProgressNotDecreasingForPenugasan(
    pegawaiId: string,
    penugasanId: string,
    tanggal: Date,
    progressPercent?: number
  ) {
    if (typeof progressPercent !== 'number') return;
    const latest = await this.prisma.laporanHarian.findFirst({
      where: {
        pegawaiId,
        penugasanId,
        tanggal: { lte: endOfUtcDay(tanggal) },
      },
      orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }],
      select: { progressPenugasan: true },
    });
    const latestProgress = latest?.progressPenugasan;
    if (typeof latestProgress === 'number' && progressPercent < latestProgress) {
      throw new BadRequestException(
        'Progres penugasan tidak boleh lebih kecil dari laporan sebelumnya'
      );
    }
  }

  private async assertProgressNotDecreasingForTambahan(
    pegawaiId: string,
    tambahanId: string,
    tanggal: Date,
    progressPercent?: number
  ) {
    if (typeof progressPercent !== 'number') return;
    const latest = await this.prisma.laporanHarian.findFirst({
      where: {
        pegawaiId,
        tambahanId,
        tanggal: { lte: endOfUtcDay(tanggal) },
      },
      orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }],
      select: { progressPenugasan: true },
    });
    const latestProgress = latest?.progressPenugasan;
    if (typeof latestProgress === 'number' && progressPercent < latestProgress) {
      throw new BadRequestException(
        'Progres penugasan tidak boleh lebih kecil dari laporan sebelumnya'
      );
    }
  }

  async submit(data: SubmitLaporanDto, userId: string, roles: Role[]) {
    const hasRole = (role: Role) => roles.includes(role);
    const isPimpinanOnly = roles.length > 0 && roles.every((role) => role === ROLES.PIMPINAN);
    if (isPimpinanOnly) {
      throw new ForbiddenException('pimpinan tidak diizinkan');
    }
    if (data.status === STATUS.SELESAI_DIKERJAKAN && !hasBuktiLink(data.buktiLink)) {
      throw new BadRequestException('buktiLink diperlukan ketika status selesai');
    }
    const pen = await this.prisma.penugasan.findUnique({
      where: { id: data.penugasanId },
      include: { kegiatan: true },
    });
    if (!pen) throw new NotFoundException('Penugasan tidak ditemukan');

    let targetId = data.pegawaiId ?? userId;
    if (pen.pegawaiId !== targetId) {
      if (hasRole(ROLES.ADMIN)) {
        targetId = pen.pegawaiId;
      } else if (hasRole(ROLES.KETUA)) {
        const leader = await this.prisma.member.findFirst({
          where: { teamId: pen.kegiatan.teamId, userId, isLeader: true },
        });
        if (!leader) throw new ForbiddenException('bukan penugasan anda');
        targetId = pen.pegawaiId;
      } else {
        throw new ForbiddenException('bukan penugasan anda');
      }
    }
    const markComplete =
      typeof data.markPenugasanSelesai === 'boolean' ? data.markPenugasanSelesai : undefined;
    const progressPercent = clampProgress(
      typeof data.progressPercent === 'number'
        ? data.progressPercent
        : markComplete === true
          ? 100
          : undefined
    );

    await this.assertProgressNotDecreasingForPenugasan(
      targetId,
      data.penugasanId,
      new Date(data.tanggal),
      progressPercent
    );

    const laporan = await this.prisma.laporanHarian.create({
      data: {
        id: ulid(),
        penugasanId: data.penugasanId,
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

    try {
      await this.syncPenugasanStatus(data.penugasanId, {
        markComplete,
        progressPercent,
        progressNote: data.progressNote,
      });
    } catch (err) {
      this.logger.error(`Failed to sync penugasan status (${getErrorClass(err)})`);
    }
    await this.invalidateCache();
    return laporan;
  }

  async submitBatch(data: SubmitLaporanRangeDto, userId: string, roles: Role[]) {
    const hasRole = (role: Role) => roles.includes(role);
    const isPimpinanOnly = roles.length > 0 && roles.every((role) => role === ROLES.PIMPINAN);
    if (isPimpinanOnly) {
      throw new ForbiddenException('pimpinan tidak diizinkan');
    }
    if (data.status === STATUS.SELESAI_DIKERJAKAN && !hasBuktiLink(data.buktiLink)) {
      throw new BadRequestException('buktiLink diperlukan ketika status selesai');
    }

    const parseDateOnly = (value: string | undefined, label: string) => {
      if (!value) throw new BadRequestException(`${label} diperlukan`);
      const parsed = new Date(value);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException(`${label} tidak valid`);
      }
      parsed.setUTCHours(0, 0, 0, 0);
      return parsed;
    };

    const dates: Date[] = [];
    const mode = data.dateMode || 'single';

    if (mode === 'single') {
      dates.push(parseDateOnly(data.date, 'tanggal'));
    } else {
      const start = parseDateOnly(data.startDate, 'startDate');
      const end = parseDateOnly(data.endDate, 'endDate');
      if (end.getTime() < start.getTime()) {
        throw new BadRequestException('endDate harus setelah atau sama dengan startDate');
      }
      const span = Math.floor((end.getTime() - start.getTime()) / DAY_MS) + 1;
      if (span > 7) {
        throw new BadRequestException('Rentang tanggal maksimal 7 hari');
      }
      if (!isSameUtcWeek(start, end)) {
        throw new BadRequestException('Rentang tanggal harus berada dalam minggu yang sama');
      }
      const endTime = end.getTime();
      for (
        let cursor = new Date(start);
        cursor.getTime() <= endTime;
        cursor.setUTCDate(cursor.getUTCDate() + 1)
      ) {
        dates.push(new Date(cursor));
      }
    }

    if (!dates.length) {
      throw new BadRequestException('tanggal tidak valid');
    }

    const assignmentType = data.assignmentType || 'weekly';
    const markPenugasanSelesai =
      assignmentType === 'weekly' && typeof data.markPenugasanSelesai === 'boolean'
        ? data.markPenugasanSelesai
        : undefined;
    const markTambahanSelesai =
      assignmentType === 'extra' && typeof data.markTambahanSelesai === 'boolean'
        ? data.markTambahanSelesai
        : undefined;

    const progressPercent = clampProgress(
      typeof data.progressPercent === 'number' ? data.progressPercent : undefined
    );

    const created: LaporanHarian[] = [];
    const skipped: string[] = [];

    if (assignmentType === 'weekly') {
      if (!data.penugasanId) throw new BadRequestException('penugasanId diperlukan');
      const pen = await this.prisma.penugasan.findUnique({
        where: { id: data.penugasanId },
        include: { kegiatan: true, pegawai: { select: PUBLIC_USER_SELECT } },
      });
      if (!pen) throw new NotFoundException('Penugasan tidak ditemukan');

      let targetId = data.pegawaiId ?? userId;
      if (pen.pegawaiId !== targetId) {
        if (hasRole(ROLES.ADMIN)) {
          targetId = pen.pegawaiId;
        } else if (hasRole(ROLES.KETUA)) {
          const leader = await this.prisma.member.findFirst({
            where: { teamId: pen.kegiatan.teamId, userId, isLeader: true },
          });
          if (!leader) throw new ForbiddenException('bukan penugasan anda');
          targetId = pen.pegawaiId;
        } else {
          throw new ForbiddenException('bukan penugasan anda');
        }
      }

      const sampleDate = dates[0];
      const expectedMonth = sampleDate.getMonth() + 1;
      const expectedWeek = getWeekOfMonth(sampleDate);
      if (
        pen.tahun !== sampleDate.getFullYear() ||
        parseInt(pen.bulan, 10) !== expectedMonth ||
        pen.minggu !== expectedWeek
      ) {
        throw new BadRequestException('Tanggal berada di luar minggu penugasan ini');
      }

      for (const tanggal of dates) {
        await this.assertProgressNotDecreasingForPenugasan(
          targetId,
          pen.id,
          tanggal,
          progressPercent
        );
      }

      if (dates.length) {
        const createdRows = await this.prisma.$transaction(
          dates.map((tanggal) =>
            this.prisma.laporanHarian.create({
              data: {
                id: ulid(),
                penugasanId: pen.id,
                pegawaiId: targetId,
                tanggal,
                status: data.status,
                capaianKegiatan: data.capaianKegiatan,
                deskripsi: data.deskripsi,
                buktiLink: hasBuktiLink(data.buktiLink) ? data.buktiLink : undefined,
                catatan: data.catatan || undefined,
                progressPenugasan: progressPercent,
              },
            })
          )
        );
        created.push(...createdRows);
      }

      try {
        await this.syncPenugasanStatus(pen.id, {
          markComplete: markPenugasanSelesai,
          progressPercent,
          progressNote: data.progressNote,
        });
      } catch (err) {
        this.logger.error(`Failed to sync penugasan status (${getErrorClass(err)})`);
      }
    } else {
      if (!data.tambahanId) throw new BadRequestException('tambahanId diperlukan');
      const tambahan = await this.prisma.kegiatanTambahan.findUnique({
        where: { id: data.tambahanId },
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

      const tambahanWeek = startOfUtcWeek(
        tambahan.tanggal instanceof Date ? tambahan.tanggal : new Date(tambahan.tanggal)
      );
      if (!isSameUtcWeek(tambahanWeek, dates[0])) {
        throw new BadRequestException('Tanggal laporan harus berada dalam minggu tugas tambahan');
      }

      for (const tanggal of dates) {
        await this.assertProgressNotDecreasingForTambahan(
          targetId,
          tambahan.id,
          tanggal,
          progressPercent
        );
      }

      if (dates.length) {
        const createdRows = await this.prisma.$transaction(
          dates.map((tanggal) =>
            this.prisma.laporanHarian.create({
              data: {
                id: ulid(),
                tambahanId: tambahan.id,
                pegawaiId: targetId,
                tanggal,
                status: data.status,
                capaianKegiatan: data.capaianKegiatan,
                deskripsi: data.deskripsi,
                buktiLink: hasBuktiLink(data.buktiLink) ? data.buktiLink : undefined,
                catatan: data.catatan || undefined,
                progressPenugasan: progressPercent,
              },
            })
          )
        );
        created.push(...createdRows);
      }

      try {
        await this.syncTambahanStatus(tambahan.id, {
          markComplete: markTambahanSelesai,
          progressPercent,
          progressNote: data.progressNote,
        });
      } catch (err) {
        this.logger.error(`Failed to sync tambahan status (${getErrorClass(err)})`);
      }
    }

    await this.invalidateCache();

    return {
      created,
      skippedDates: skipped,
      totalRequested: dates.length,
    };
  }

  getByTanggal(tanggal: string, requester: AuthRequestUser) {
    const accessWhere = this.buildAccessWhere(requester);
    const baseWhere: Prisma.LaporanHarianWhereInput = { tanggal: new Date(tanggal) };
    const where = accessWhere ? { AND: [baseWhere, accessWhere] } : baseWhere;
    return this.prisma.laporanHarian.findMany({
      where,
      include: {
        pegawai: { select: PUBLIC_USER_SELECT },
        penugasan: { include: { kegiatan: true } },
        tambahan: { include: { kegiatan: true } },
      },
    });
  }

  getByUserTanggal(userId: string, tanggal: string, requester: AuthRequestUser) {
    const accessWhere = this.buildAccessWhere(requester);
    const baseWhere: Prisma.LaporanHarianWhereInput = {
      pegawaiId: userId,
      tanggal: new Date(tanggal),
    };
    const where = accessWhere ? { AND: [baseWhere, accessWhere] } : baseWhere;
    return this.prisma.laporanHarian.findMany({
      where,
      include: {
        penugasan: { include: { kegiatan: true } },
        tambahan: { include: { kegiatan: true } },
      },
      orderBy: { tanggal: 'desc' },
    });
  }

  getByPenugasan(penugasanId: string, requester: AuthRequestUser) {
    const accessWhere = this.buildAccessWhere(requester);
    const baseWhere: Prisma.LaporanHarianWhereInput = { penugasanId };
    const where = accessWhere ? { AND: [baseWhere, accessWhere] } : baseWhere;
    return this.prisma.laporanHarian.findMany({
      where,
      include: {
        pegawai: { select: PUBLIC_USER_SELECT },
        penugasan: { include: { kegiatan: true } },
        tambahan: { include: { kegiatan: true } },
      },
    });
  }

  getByTambahan(tambahanId: string, requester: AuthRequestUser) {
    const accessWhere = this.buildAccessWhere(requester);
    const baseWhere: Prisma.LaporanHarianWhereInput = { tambahanId };
    const where = accessWhere ? { AND: [baseWhere, accessWhere] } : baseWhere;
    return this.prisma.laporanHarian.findMany({
      where,
      include: {
        pegawai: { select: PUBLIC_USER_SELECT },
        penugasan: { include: { kegiatan: true } },
        tambahan: { include: { kegiatan: true } },
      },
    });
  }

  getByUser(userId: string, requester: AuthRequestUser) {
    const accessWhere = this.buildAccessWhere(requester);
    const baseWhere: Prisma.LaporanHarianWhereInput = { pegawaiId: userId };
    const where = accessWhere ? { AND: [baseWhere, accessWhere] } : baseWhere;
    return this.prisma.laporanHarian.findMany({
      where,
      orderBy: { tanggal: 'desc' },
      include: {
        penugasan: { include: { kegiatan: true } },
        tambahan: { include: { kegiatan: true } },
      },
    });
  }

  async update(id: string, data: UpdateLaporanDto, userId: string, roles: Role[]) {
    const hasRole = (role: Role) => roles.includes(role);
    const isPimpinanOnly = roles.length > 0 && roles.every((role) => role === ROLES.PIMPINAN);
    if (isPimpinanOnly) {
      throw new ForbiddenException('pimpinan tidak diizinkan');
    }
    const existing = await this.prisma.laporanHarian.findUnique({
      where: { id },
      include: {
        penugasan: { include: { kegiatan: true } },
        tambahan: true,
      },
    });
    if (!existing) throw new NotFoundException('not found');
    if (existing.pegawaiId !== userId && !hasRole(ROLES.ADMIN)) {
      if (hasRole(ROLES.KETUA)) {
        const teamId = existing.penugasan
          ? existing.penugasan.kegiatan.teamId
          : existing.tambahan?.teamId;
        const leader = await this.prisma.member.findFirst({
          where: { teamId, userId, isLeader: true },
        });
        if (!leader) throw new ForbiddenException('bukan laporan anda');
      } else {
        throw new ForbiddenException('bukan laporan anda');
      }
    }
    const finalStatus = (data.status ?? existing.status) as Status;
    const finalBukti = data.buktiLink !== undefined ? data.buktiLink : existing.buktiLink;
    if (finalStatus === STATUS.SELESAI_DIKERJAKAN && !hasBuktiLink(finalBukti)) {
      throw new BadRequestException('buktiLink diperlukan ketika status selesai');
    }
    const markComplete =
      typeof data.markPenugasanSelesai === 'boolean' ? data.markPenugasanSelesai : undefined;
    const markTambahanComplete =
      typeof data.markTambahanSelesai === 'boolean' ? data.markTambahanSelesai : undefined;
    let progressPercent = clampProgress(
      typeof data.progressPercent === 'number' ? data.progressPercent : undefined
    );

    if (progressPercent === undefined) {
      if (markComplete === true || markTambahanComplete === true) {
        progressPercent = 100;
      }
    }

    const laporan = await this.prisma.laporanHarian.update({
      where: { id },
      data: {
        tanggal: new Date(data.tanggal),
        status: data.status,
        capaianKegiatan: data.capaianKegiatan,
        deskripsi: data.deskripsi,
        buktiLink:
          data.buktiLink === undefined
            ? undefined
            : hasBuktiLink(data.buktiLink)
              ? data.buktiLink
              : null,
        catatan: data.catatan,
        progressPenugasan: progressPercent,
      },
    });

    try {
      if (existing.penugasanId)
        await this.syncPenugasanStatus(existing.penugasanId, {
          markComplete,
          progressPercent,
          progressNote: data.progressNote,
        });
      if (existing.tambahanId)
        await this.syncTambahanStatus(existing.tambahanId, {
          markComplete: markTambahanComplete,
          progressPercent,
          progressNote: data.progressNote,
        });
    } catch (err) {
      this.logger.error(`Failed to sync status (${getErrorClass(err)})`);
    }
    await this.invalidateCache();
    return laporan;
  }

  async remove(id: string, userId: string, roles: Role[]) {
    const hasRole = (role: Role) => roles.includes(role);
    const isPimpinanOnly = roles.length > 0 && roles.every((role) => role === ROLES.PIMPINAN);
    if (isPimpinanOnly) {
      throw new ForbiddenException('pimpinan tidak diizinkan');
    }
    const existing = await this.prisma.laporanHarian.findUnique({
      where: { id },
      include: {
        penugasan: { include: { kegiatan: true } },
        tambahan: true,
      },
    });
    if (!existing) throw new NotFoundException('not found');
    if (existing.pegawaiId !== userId && !hasRole(ROLES.ADMIN)) {
      if (hasRole(ROLES.KETUA)) {
        const teamId = existing.penugasan
          ? existing.penugasan.kegiatan.teamId
          : existing.tambahan?.teamId;
        const leader = await this.prisma.member.findFirst({
          where: { teamId, userId, isLeader: true },
        });
        if (!leader) throw new ForbiddenException('bukan laporan anda');
      } else {
        throw new ForbiddenException('bukan laporan anda');
      }
    }
    await this.prisma.laporanHarian.delete({ where: { id } });

    try {
      if (existing.penugasanId) await this.syncPenugasanStatus(existing.penugasanId);
      if (existing.tambahanId) await this.syncTambahanStatus(existing.tambahanId);
    } catch (err) {
      this.logger.error(`Failed to sync status (${getErrorClass(err)})`);
    }
    await this.invalidateCache();
    return { success: true };
  }

  async getByMonthWeek(userId: string, bulan?: string, minggu?: number, includeTambahan = false) {
    const parsedMonth = bulan ? parseInt(bulan, 10) : undefined;
    const monthNumber = parsedMonth && !Number.isNaN(parsedMonth) ? parsedMonth : undefined;
    const laporan = await this.prisma.laporanHarian.findMany({
      where: {
        pegawaiId: userId,
        ...(includeTambahan ? {} : { tambahanId: null }),
      },
      orderBy: { tanggal: 'desc' },
      include: {
        penugasan: { include: { kegiatan: { include: { team: true } } } },
        tambahan: { include: { kegiatan: { include: { team: true } }, team: true } },
      },
    });

    const matchesFilter = (row: (typeof laporan)[number]) => {
      if (!bulan && !minggu) return true;
      if (row.tambahanId) {
        const date = new Date(row.tanggal);
        if (Number.isNaN(date.getTime())) return false;
        if (monthNumber && date.getMonth() + 1 !== monthNumber) return false;
        if (minggu && getWeekOfMonth(date) !== minggu) return false;
        return true;
      }
      if (row.penugasan) {
        if (monthNumber) {
          const assignmentMonth = parseInt(row.penugasan.bulan, 10);
          if (Number.isNaN(assignmentMonth) || assignmentMonth !== monthNumber) return false;
        }
        if (minggu) {
          const assignmentWeek = row.penugasan.minggu;
          if (Number.isNaN(assignmentWeek) || assignmentWeek !== minggu) return false;
        }
        return true;
      }
      const fallbackDate = new Date(row.tanggal);
      if (Number.isNaN(fallbackDate.getTime())) return false;
      if (monthNumber && fallbackDate.getMonth() + 1 !== monthNumber) return false;
      if (minggu && getWeekOfMonth(fallbackDate) !== minggu) return false;
      return true;
    };

    const normalized = laporan
      .filter((row) => matchesFilter(row))
      .map((row) => {
        const penugasan = row.penugasan
          ? { ...row.penugasan, tim: row.penugasan.kegiatan?.team }
          : row.tambahan
            ? {
                kegiatan: {
                  namaKegiatan: row.tambahan.nama ?? row.tambahan.kegiatan?.namaKegiatan,
                  deskripsi: row.tambahan.deskripsi ?? row.tambahan.kegiatan?.deskripsi,
                  team: row.tambahan.kegiatan?.team ?? row.tambahan.team,
                },
                tim: row.tambahan.team ?? row.tambahan.kegiatan?.team,
              }
            : null;
        const tambahan = row.tambahan
          ? {
              ...row.tambahan,
              team: row.tambahan.team ?? row.tambahan.kegiatan?.team,
            }
          : null;
        return {
          ...row,
          type: row.tambahanId ? 'tambahan' : 'mingguan',
          penugasan,
          tambahan,
        };
      });

    return normalized.sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime());
  }

  async export(
    userId: string,
    fileFormat: string,
    bulan?: string,
    minggu?: number,
    includeTambahan = false,
    tanggal?: string,
    requester?: AuthRequestUser
  ) {
    const data = tanggal
      ? requester
        ? await this.getByUserTanggal(userId, tanggal, requester)
        : await this.getByUserTanggal(userId, tanggal, { userId, roles: [ROLES.ANGGOTA] })
      : await this.getByMonthWeek(userId, bulan, minggu, includeTambahan);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { nama: true },
    });

    const now = new Date();
    const exportDateFormatted = format(now, 'd MMMM yyyy', { locale: id });
    const months = [
      'Januari',
      'Februari',
      'Maret',
      'April',
      'Mei',
      'Juni',
      'Juli',
      'Agustus',
      'September',
      'Oktober',
      'November',
      'Desember',
    ];

    const range = tanggal
      ? `Tanggal ${format(new Date(tanggal), 'd MMMM yyyy', { locale: id })}`
      : bulan
        ? `Bulan ${months[parseInt(bulan) - 1]}${minggu ? ` Minggu ${minggu}` : ''}`
        : 'Semua';

    const exportFileName = (prefix = 'LaporanHarian') => {
      const timestamp = now
        .toLocaleString('id-ID', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
        .replace(/\D/g, '')
        .slice(0, 12);

      const monthStr = bulan ? `_${months[parseInt(bulan) - 1]}` : '';
      const weekStr = minggu ? `_Minggu_${minggu}` : '';

      return `${timestamp}_${prefix}${monthStr}${weekStr}`;
    };

    const wb = new Workbook();
    const ws = wb.addWorksheet('Laporan Harian');

    ws.addRow([`Nama: ${user?.nama || ''}`]).font = { bold: true };
    ws.addRow([`Tanggal Export: ${exportDateFormatted}`]).font = { bold: true };
    ws.addRow([`Rentang: ${range}`]).font = { bold: true };
    ws.addRow([]);

    const headers = [
      'No',
      'Tanggal',
      'Tim',
      'Kegiatan',
      'Deskripsi',
      'Capaian',
      'Bukti Dukung',
      'Catatan',
    ];
    const columnWidths = [3, 13, 15, 20, 30, 30, 20, 20];

    const headerRow = ws.addRow(headers);
    headerRow.font = { bold: true };
    headerRow.eachCell((cell, i) => {
      cell.alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFDEEAF6' },
      };
      cell.border = {
        top: { style: 'thin' },
        bottom: { style: 'thin' },
        left: { style: 'thin' },
        right: { style: 'thin' },
      };
      ws.getColumn(i + 1).width = columnWidths[i];
    });

    data.sort((a, b) => new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime());

    data.forEach((d, idx: number) => {
      const formattedDate = format(new Date(d.tanggal), 'dd-MM-yyyy');
      const activity = getExportActivity(d);
      const row = ws.addRow([
        idx + 1,
        formattedDate,
        activity.teamName,
        activity.activityName,
        d.deskripsi || '',
        d.capaianKegiatan,
        d.buktiLink || '',
        d.catatan || '',
      ]);

      row.alignment = { vertical: 'top', wrapText: true };
      row.eachCell((cell) => {
        cell.border = {
          top: { style: 'thin' },
          bottom: { style: 'thin' },
          left: { style: 'thin' },
          right: { style: 'thin' },
        };
      });
    });

    return {
      buffer: await wb.xlsx.writeBuffer(),
      fileName: `${exportFileName()}.xlsx`,
    };
  }
}
