import { PrismaService } from '@core/database/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  Inject,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { invalidateCache, InvalidatableCache } from '@shared/cache/cache-invalidation';
import { getWeekOfMonthForCalendarDate } from '@shared/calendar/week-of-month';
import MONTHS from '@shared/constants/months';
import { Role, ROLES } from '@shared/constants/roles.constants';
import { STATUS } from '@shared/constants/status.constants';
import { getErrorClass } from '@shared/logging/error-details';
import { normalizePagination, paginationMeta } from '@shared/pagination/pagination';
import { PUBLIC_USER_SELECT } from '@shared/prisma/public-user-select';
import { ulid } from 'ulid';

import { NotificationsService } from '../notifications/notifications.service';
import { WhatsappService } from '../notifications/whatsapp.service';
import { AssignPenugasanBulkDto } from './dto/assign-penugasan-bulk.dto';
import { AssignPenugasanDto } from './dto/assign-penugasan.dto';

const PENUGASAN_CACHE_KEYS = ['monitoring:mingguan', 'monitoring:bulananMatrix'];

const INDONESIAN_PHONE_REGEX = /^(?:\+?62|0)8\d{8,11}$/;

type PenugasanListFilter = {
  bulan?: string;
  tahun?: number;
  minggu?: number;
  teamId?: string;
  pegawaiId?: string;
  excludePegawaiId?: string;
  search?: string;
};

@Injectable()
export class PenugasanService {
  private readonly logger = new Logger(PenugasanService.name);
  private readonly validatePhone: boolean;
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private whatsappService: WhatsappService,
    private config: ConfigService,
    @Inject(CACHE_MANAGER)
    private cache?: InvalidatableCache
  ) {
    this.validatePhone = this.config.get<boolean>('PHONE_VALIDATION_ENABLED') ?? true;
  }

  private maskPhone(phone?: string | null) {
    const value = String(phone || '');
    if (value.length <= 4) return '*'.repeat(value.length);
    return `${'*'.repeat(value.length - 4)}${value.slice(-4)}`;
  }

  private buildAccessWhere(roles: Role[], userId: string): Prisma.PenugasanWhereInput | undefined {
    const isAdmin = roles.includes(ROLES.ADMIN);
    const isPimpinan = roles.includes(ROLES.PIMPINAN);
    if (isAdmin || isPimpinan) return undefined;

    const isKetua = roles.includes(ROLES.KETUA);
    if (isKetua) {
      return {
        OR: [
          { pegawaiId: userId },
          { kegiatan: { team: { members: { some: { userId, isLeader: true } } } } },
        ],
      };
    }

    return { pegawaiId: userId };
  }

  private buildFindAllOptions({
    filter,
    creatorId,
    roles,
    userId,
    enforceScope = false,
  }: {
    filter: PenugasanListFilter;
    creatorId?: string;
    roles: Role[];
    userId: string;
    enforceScope?: boolean;
  }) {
    const baseWhere: Prisma.PenugasanWhereInput = {};

    if (filter?.bulan) baseWhere.bulan = filter.bulan;
    if (filter?.tahun) baseWhere.tahun = filter.tahun;
    if (filter?.minggu) baseWhere.minggu = filter.minggu;
    if (filter?.teamId) baseWhere.kegiatan = { teamId: filter.teamId };
    if (filter?.pegawaiId) baseWhere.pegawaiId = filter.pegawaiId;
    if (filter?.excludePegawaiId) baseWhere.NOT = { pegawaiId: filter.excludePegawaiId };
    if (filter?.search) {
      baseWhere.OR = [
        { kegiatan: { namaKegiatan: { contains: filter.search } } },
        { pegawai: { nama: { contains: filter.search } } },
      ];
    }
    if (creatorId) baseWhere.creatorId = creatorId;

    const accessWhere = enforceScope ? this.buildAccessWhere(roles, userId) : undefined;

    const where = accessWhere ? { AND: [baseWhere, accessWhere] } : baseWhere;

    return {
      include: {
        kegiatan: { include: { team: true } },
        pegawai: { select: PUBLIC_USER_SELECT },
      },
      where,
      orderBy: [
        { status: Prisma.SortOrder.asc },
        { tahun: Prisma.SortOrder.desc },
        { bulan: Prisma.SortOrder.desc },
        { minggu: Prisma.SortOrder.desc },
      ],
    };
  }

  private async invalidateCache(keys: string | string[] = PENUGASAN_CACHE_KEYS) {
    const arr = Array.isArray(keys) ? keys : [keys];
    await invalidateCache(this.cache, arr, this.logger);
  }

  findAll(roles: Role[], userId: string, filter: PenugasanListFilter, creatorId?: string) {
    const opts = this.buildFindAllOptions({
      filter,
      creatorId,
      roles,
      userId,
      enforceScope: false, // allow “tab semua” transparency listing
    });
    return this.prisma.penugasan.findMany(opts);
  }

  async listWithMeta(
    roles: Role[],
    userId: string,
    filter: PenugasanListFilter,
    creatorId?: string
  ) {
    const opts = this.buildFindAllOptions({
      filter,
      creatorId,
      roles,
      userId,
      enforceScope: false, // keep weekly “semua” view intact
    });
    const data = await this.prisma.penugasan.findMany(opts);

    return {
      data,
      meta: {
        fetchedAt: new Date().toISOString(),
        lastChangedAt: null,
      },
    };
  }

  async findPage(
    roles: Role[],
    userId: string,
    filter: PenugasanListFilter,
    creatorId?: string,
    page?: number,
    limit?: number
  ) {
    const opts = this.buildFindAllOptions({
      filter,
      creatorId,
      roles,
      userId,
      enforceScope: false,
    });
    const pagination = normalizePagination(page, limit);
    const [total, data] = await this.prisma.$transaction([
      this.prisma.penugasan.count({ where: opts.where }),
      this.prisma.penugasan.findMany({
        ...opts,
        skip: pagination.skip,
        take: pagination.limit,
      }),
    ]);
    return {
      data,
      meta: {
        ...paginationMeta(pagination.page, pagination.limit, total),
        fetchedAt: new Date().toISOString(),
      },
    };
  }

  async assign(data: AssignPenugasanDto, userId: string, roles: Role[]) {
    if (roles.includes(ROLES.PIMPINAN) && !roles.includes(ROLES.ADMIN)) {
      throw new ForbiddenException('pimpinan tidak diizinkan membuat penugasan');
    }
    const master = await this.prisma.masterKegiatan.findUnique({
      where: { id: data.kegiatanId },
      include: { team: true },
    });
    if (!master) {
      throw new NotFoundException('master kegiatan tidak ditemukan');
    }
    if (!roles.includes(ROLES.ADMIN)) {
      const leader = await this.prisma.member.findFirst({
        where: { teamId: master.teamId, userId, isLeader: true },
      });
      if (!leader) {
        throw new ForbiddenException('bukan ketua tim kegiatan ini');
      }
    }
    const progressPercent = clampProgress(data.progressPercent);
    const progressNote = normalizeProgressNote(data.progressNote);
    const penugasan = await this.prisma.penugasan.create({
      data: {
        id: ulid(),
        kegiatanId: data.kegiatanId,
        pegawaiId: data.pegawaiId,
        creatorId: userId,
        minggu: data.minggu,
        bulan: String(data.bulan),
        tahun: data.tahun,
        deskripsi: data.deskripsi,
        status: data.status || STATUS.BELUM,
        progressPercent: progressPercent ?? 0,
        progressNote: progressNote ?? undefined,
      },
    });

    const baseUrl = this.config.get<string>('WEB_URL');
    const relLink = `/tugas-mingguan/${penugasan.id}`;
    const pegawai = await this.prisma.user.findUnique({
      where: { id: data.pegawaiId },
      select: { phone: true, nama: true },
    });
    const notifText = `Penugasan ${master.team.namaTim}: ${master.namaKegiatan}`;
    await this.notifications.create(data.pegawaiId, notifText, relLink);
    if (!pegawai?.phone) {
      this.logger.warn('No phone number, skipping WhatsApp assignment notification');
    } else if (this.validatePhone && !INDONESIAN_PHONE_REGEX.test(pegawai.phone)) {
      this.logger.warn(
        `Invalid phone number (${this.maskPhone(pegawai.phone)}), skipping WhatsApp assignment notification`
      );
    } else if (!baseUrl) {
      this.logger.warn('WEB_URL is not configured, skipping WhatsApp assignment notification');
    } else {
      const waLink = new URL(relLink, baseUrl).toString();
      const bulanNumber = Number(data.bulan);
      const bulanIndex = bulanNumber - 1;
      const bulanLabel =
        Number.isInteger(bulanNumber) && bulanIndex >= 0 && bulanIndex < MONTHS.length
          ? MONTHS[bulanIndex]
          : String(data.bulan);
      const mingguLabel = data.minggu;
      const waText =
        `Halo, ${pegawai.nama}!

` +
        `Anda mendapat penugasan Minggu ke ${mingguLabel} Bulan ${bulanLabel}:

` +
        `- Tim       : ${master.team.namaTim}
` +
        `- Kegiatan  : ${master.namaKegiatan}
` +
        `- Deskripsi : ${data.deskripsi ?? '-'}
` +
        `- Akses     : ${waLink}

` +
        `Selamat bekerja & tetap semangat!
`;
      this.logger.log(
        `Sending WhatsApp assignment notification (${this.maskPhone(pegawai.phone)})`
      );
      try {
        await this.whatsappService.sendMessage(pegawai.phone, waText);
        this.logger.debug(
          `WhatsApp assignment notification accepted (${this.maskPhone(pegawai.phone)})`
        );
      } catch (error) {
        this.logger.error(
          `Failed to send WhatsApp assignment notification (${this.maskPhone(pegawai.phone)}; ${getErrorClass(error)})`
        );
      }
    }
    await this.invalidateCache(PENUGASAN_CACHE_KEYS);
    return penugasan;
  }

  async assignBulk(data: AssignPenugasanBulkDto, userId: string, roles: Role[]) {
    if (roles.includes(ROLES.PIMPINAN) && !roles.includes(ROLES.ADMIN)) {
      throw new ForbiddenException('pimpinan tidak diizinkan membuat penugasan');
    }
    const master = await this.prisma.masterKegiatan.findUnique({
      where: { id: data.kegiatanId },
      include: { team: true },
    });
    if (!master) {
      throw new NotFoundException('master kegiatan tidak ditemukan');
    }
    if (!roles.includes(ROLES.ADMIN)) {
      const leader = await this.prisma.member.findFirst({
        where: { teamId: master.teamId, userId, isLeader: true },
      });
      if (!leader) {
        throw new ForbiddenException('bukan ketua tim kegiatan ini');
      }
    }
    const progressPercent = clampProgress(data.progressPercent);
    const progressNote = normalizeProgressNote(data.progressNote);
    const rows = data.pegawaiIds.map((pid: string) => ({
      id: ulid(),
      kegiatanId: data.kegiatanId,
      pegawaiId: pid,
      creatorId: userId,
      minggu: data.minggu,
      bulan: String(data.bulan),
      tahun: data.tahun,
      deskripsi: data.deskripsi,
      status: data.status || STATUS.BELUM,
      progressPercent: progressPercent ?? 0,
      progressNote: progressNote ?? undefined,
    }));

    const baseUrl = this.config.get<string>('WEB_URL');
    const users = await this.prisma.user.findMany({
      where: { id: { in: data.pegawaiIds } },
      select: { id: true, phone: true, nama: true },
    });
    const usersById = new Map(users.map((pegawai) => [pegawai.id, pegawai]));

    const created = await this.prisma.penugasan.createMany({ data: rows });
    try {
      await this.notifications.createMany(
        rows.map((row) => ({
          userId: row.pegawaiId,
          text: `Penugasan ${master.team.namaTim}: ${master.namaKegiatan}`,
          link: `/tugas-mingguan/${row.id}`,
        }))
      );
    } catch (error) {
      this.logger.error(
        `Assignments created but in-app bulk notification failed (${getErrorClass(error)})`
      );
    }

    await Promise.all(
      rows.map(async (p: { pegawaiId: string; id: string }) => {
        const relLink = `/tugas-mingguan/${p.id}`;
        const pegawai = usersById.get(p.pegawaiId);
        if (!pegawai?.phone) {
          this.logger.warn('No phone number, skipping WhatsApp assignment notification');
        } else if (this.validatePhone && !INDONESIAN_PHONE_REGEX.test(pegawai.phone)) {
          this.logger.warn(
            `Invalid phone number (${this.maskPhone(pegawai.phone)}), skipping WhatsApp assignment notification`
          );
        } else if (!baseUrl) {
          this.logger.warn('WEB_URL is not configured, skipping WhatsApp assignment notification');
        } else {
          const waLink = new URL(relLink, baseUrl).toString();
          const bulanNumber = Number(data.bulan);
          const bulanIndex = bulanNumber - 1;
          const bulanLabel =
            Number.isInteger(bulanNumber) && bulanIndex >= 0 && bulanIndex < MONTHS.length
              ? MONTHS[bulanIndex]
              : String(data.bulan);
          const mingguLabel = data.minggu;
          const waText =
            `Halo, ${pegawai.nama}!

` +
            `Anda mendapat penugasan Minggu ke ${mingguLabel} Bulan ${bulanLabel}:

` +
            `- Tim       : ${master.team.namaTim}
` +
            `- Kegiatan  : ${master.namaKegiatan}
` +
            `- Deskripsi : ${data.deskripsi ?? '-'}
` +
            `- Akses     : ${waLink}

` +
            `Selamat bekerja & tetap semangat!
`;
          this.logger.log(
            `Sending WhatsApp assignment notification (${this.maskPhone(pegawai.phone)})`
          );
          try {
            await this.whatsappService.sendMessage(pegawai.phone, waText);
            this.logger.debug(
              `WhatsApp assignment notification accepted (${this.maskPhone(pegawai.phone)})`
            );
          } catch (error) {
            this.logger.error(
              `Failed to send WhatsApp assignment notification (${this.maskPhone(pegawai.phone)}; ${getErrorClass(error)})`
            );
          }
        }
      })
    );
    await this.invalidateCache(PENUGASAN_CACHE_KEYS);
    return { count: created.count };
  }

  async findOne(id: string, roles: Role[], userId: string) {
    const where: Prisma.PenugasanWhereInput = { id };

    const isAdmin = roles.includes(ROLES.ADMIN);
    const isPimpinan = roles.includes(ROLES.PIMPINAN);
    const isKetua = roles.includes(ROLES.KETUA);

    if (!isAdmin && !isPimpinan) {
      if (isKetua) {
        where.OR = [
          {
            kegiatan: {
              team: { members: { some: { userId, isLeader: true } } },
            },
          },
          { pegawaiId: userId },
        ];
      } else {
        where.pegawaiId = userId;
      }
    }

    return this.prisma.penugasan.findFirst({
      where,
      include: {
        kegiatan: { include: { team: true } },
        pegawai: { select: PUBLIC_USER_SELECT },
      },
    });
  }

  async update(id: string, data: AssignPenugasanDto, userId: string, roles: Role[]) {
    const existing = await this.prisma.penugasan.findUnique({
      where: { id },
      include: { kegiatan: true },
    });
    if (!existing) throw new NotFoundException('not found');
    if (!roles.includes(ROLES.ADMIN)) {
      if (existing.pegawaiId !== userId) {
        const leader = await this.prisma.member.findFirst({
          where: { teamId: existing.kegiatan.teamId, userId, isLeader: true },
        });
        if (!leader) throw new ForbiddenException('bukan penugasan anda');
      }
    }
    const progressPercent = clampProgress(data.progressPercent);
    const progressNote = normalizeProgressNote(data.progressNote);
    const pen = await this.prisma.penugasan.update({
      where: { id },
      data: {
        kegiatanId: data.kegiatanId,
        pegawaiId: data.pegawaiId,
        minggu: data.minggu,
        bulan: String(data.bulan),
        tahun: data.tahun,
        deskripsi: data.deskripsi,
        status: data.status,
        progressPercent: progressPercent ?? undefined,
        progressNote: progressNote,
      },
      include: {
        kegiatan: { include: { team: true } },
        pegawai: { select: PUBLIC_USER_SELECT },
      },
    });
    await this.invalidateCache(PENUGASAN_CACHE_KEYS);
    return pen;
  }

  async remove(id: string, userId: string, roles: Role[]) {
    const existing = await this.prisma.penugasan.findUnique({
      where: { id },
      include: { kegiatan: true },
    });
    if (!existing) throw new NotFoundException('not found');
    if (!roles.includes(ROLES.ADMIN)) {
      if (existing.pegawaiId !== userId) {
        const leader = await this.prisma.member.findFirst({
          where: { teamId: existing.kegiatan.teamId, userId, isLeader: true },
        });
        if (!leader)
          throw new ForbiddenException('Hanya admin atau ketua tim yang dapat menghapus penugasan');
      }
    }
    const count = await this.prisma.laporanHarian.count({
      where: { penugasanId: id },
    });
    if (count > 0)
      throw new BadRequestException('Hapus laporan harian penugasan ini terlebih dahulu');
    await this.prisma.penugasan.delete({ where: { id } });
    await this.notifications.deleteByLink(`/tugas-mingguan/${id}`);
    await this.invalidateCache(PENUGASAN_CACHE_KEYS);
    return { success: true };
  }

  async byWeekGrouped(minggu: string, teamId: string | undefined, roles: Role[], userId: string) {
    const reference = new Date(minggu);
    if (isNaN(reference.getTime())) throw new BadRequestException('minggu tidak valid');

    const period = resolveWeekPeriod(reference);

    const periodWhere: Prisma.PenugasanWhereInput = {
      minggu: period.minggu,
      bulan: period.bulan,
      tahun: period.tahun,
    };

    if (teamId) {
      periodWhere.kegiatan = { is: { teamId } };
    }

    const accessWhere = this.buildAccessWhere(roles, userId);
    const where: Prisma.PenugasanWhereInput = accessWhere
      ? { AND: [periodWhere, accessWhere] }
      : periodWhere;

    const tugas = await this.prisma.penugasan.findMany({
      where,
      include: { pegawai: { select: PUBLIC_USER_SELECT }, kegiatan: true },
      orderBy: { pegawai: { nama: 'asc' } },
    });

    const byUser: Record<
      string,
      {
        nama: string;
        tugas: { tugas: string; deskripsi?: string; status: string }[];
      }
    > = {};

    for (const t of tugas) {
      if (!byUser[t.pegawaiId]) byUser[t.pegawaiId] = { nama: t.pegawai.nama, tugas: [] };
      byUser[t.pegawaiId].tugas.push({
        tugas: t.kegiatan.namaKegiatan,
        deskripsi: t.deskripsi || '',
        status: t.status,
      });
    }

    return Object.entries(byUser)
      .map(([id, v]) => ({ userId: id, nama: v.nama, tugas: v.tugas }))
      .sort((a, b) => a.nama.localeCompare(b.nama));
  }
}

function resolveWeekPeriod(date: Date) {
  const base = new Date(date);
  const monday = new Date(base);
  const offset = monday.getDay();
  monday.setDate(monday.getDate() - offset);
  monday.setHours(0, 0, 0, 0);
  const weekEnd = new Date(monday);
  weekEnd.setDate(weekEnd.getDate() + 6);
  weekEnd.setHours(0, 0, 0, 0);

  type Bucket = { count: number; firstDate: Date; month: number; year: number };
  const buckets = new Map<string, Bucket>();

  for (let cursor = new Date(monday); cursor <= weekEnd; cursor.setDate(cursor.getDate() + 1)) {
    cursor.setHours(0, 0, 0, 0);
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const key = `${year}-${month}`;
    const day = new Date(cursor);
    day.setHours(0, 0, 0, 0);
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      buckets.set(key, { count: 1, firstDate: day, month, year });
    }
  }

  const targetKey = `${base.getFullYear()}-${base.getMonth()}`;
  let selectedKey = targetKey;
  let selected = buckets.get(targetKey) ?? null;

  for (const [key, bucket] of buckets.entries()) {
    if (!selected) {
      selected = bucket;
      selectedKey = key;
      continue;
    }
    if (bucket.count > selected.count) {
      selected = bucket;
      selectedKey = key;
      continue;
    }
    if (bucket.count === selected.count) {
      if (key === targetKey && selectedKey !== targetKey) {
        selected = bucket;
        selectedKey = key;
        continue;
      }
      const bucketOrder = bucket.year * 12 + bucket.month;
      const selectedOrder = selected.year * 12 + selected.month;
      if (key !== targetKey && selectedKey !== targetKey && bucketOrder > selectedOrder) {
        selected = bucket;
        selectedKey = key;
      }
    }
  }

  if (!selected) {
    const iterator = buckets.entries().next();
    if (!iterator.done) {
      selectedKey = iterator.value[0];
      selected = iterator.value[1];
    } else {
      selectedKey = `${monday.getFullYear()}-${monday.getMonth()}`;
      selected = {
        count: 7,
        firstDate: new Date(monday),
        month: monday.getMonth(),
        year: monday.getFullYear(),
      };
    }
  }

  const effectiveStart = new Date(selected.firstDate);
  effectiveStart.setHours(0, 0, 0, 0);

  return {
    minggu: getWeekOfMonthForCalendarDate(
      effectiveStart.getFullYear(),
      effectiveStart.getMonth(),
      effectiveStart.getDate()
    ),
    bulan: String(effectiveStart.getMonth() + 1),
    tahun: effectiveStart.getFullYear(),
  };
}

function clampProgress(value?: number) {
  if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function normalizeProgressNote(note?: string) {
  if (typeof note !== 'string') return undefined;
  const trimmed = note.trim();
  return trimmed.length ? trimmed : null;
}
