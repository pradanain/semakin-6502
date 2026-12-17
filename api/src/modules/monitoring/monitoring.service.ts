import { PrismaService } from '@core/database/prisma.service';
import { BadRequestException, Injectable } from '@nestjs/common';
import { getHolidaySet } from '@shared/calendar/holidays';
import {
  buildWeekRanges,
  getWeekRange,
  resolveWeekPeriod,
} from '@shared/calendar/monitoring-period';
import { countBusinessDaysWita, getWitaDayRange } from '@shared/calendar/wita';
import MONTHS from '@shared/constants/months';
import { ROLES } from '@shared/constants/roles.constants';
import { STATUS } from '@shared/constants/status.constants';
import { PUBLIC_USER_SELECT } from '@shared/prisma/public-user-select';

import { MonitoringCacheService } from './services/monitoring-cache.service';

import type { Prisma } from '@prisma/client';

type WeekTotals = { selesai: number; total: number };

type DailyPresence = { tanggal: string; adaKegiatan: boolean };
type WeeklyProgress = {
  minggu: number;
  bulan: string;
  tanggal: string;
  totalProgress: number;
  totalSelesai: number;
  totalTugas: number;
  detail: { hari: string; tanggal: string; selesai: number; total: number; persen: number }[];
};
type MonthlyMatrixRow = {
  userId: string;
  nama: string;
  months: { selesai: number; total: number; persen: number }[];
};
type LateReportEntry = { userId: string; nama: string; lastDate: string | null };
type LateReportBuckets = Record<'day1' | 'day3' | 'day7', LateReportEntry[]>;

const CACHE_TTL = 600;

type WeekSummary = {
  minggu: number;
  selesai: number;
  total: number;
  persen: number;
};

@Injectable()
export class MonitoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: MonitoringCacheService
  ) {}

  private async cacheable<T>(key: string, enabled: boolean, factory: () => Promise<T>): Promise<T> {
    if (!enabled) return factory();
    return this.cache.wrap(key, CACHE_TTL, factory);
  }

  async lastUpdate() {
    const latest = await this.prisma.laporanHarian.findFirst({
      orderBy: [{ createdAt: 'desc' }],
      select: { createdAt: true },
    });
    return latest?.createdAt || null;
  }
  async harian(tanggal: string, teamId?: string, userId?: string, disableCache = false) {
    const cacheKey = `monitoring:harian:${tanggal}:${teamId || ''}:${userId || ''}`;
    const shouldUseCache = !disableCache && !userId;
    if (shouldUseCache) {
      const cached = await this.cache.get<DailyPresence[]>(cacheKey);
      if (cached) return cached;
    }

    const base = new Date(tanggal);
    if (isNaN(base.getTime())) throw new BadRequestException('tanggal tidak valid');

    const year = base.getFullYear();
    const month = base.getMonth();

    const start = new Date(Date.UTC(year, month, 1));
    const end = new Date(Date.UTC(year, month + 1, 0));

    const where: Prisma.LaporanHarianWhereInput = { tanggal: { gte: start, lte: end } };
    if (userId) where.pegawaiId = userId;
    if (teamId) where.OR = [{ penugasan: { kegiatan: { teamId } } }, { tambahan: { teamId } }];

    const records = await this.prisma.laporanHarian.findMany({
      where,
      select: { tanggal: true },
      orderBy: { tanggal: 'asc' },
    });

    const toDateKey = (date: Date) => date.toISOString().slice(0, 10);
    const exists = new Set(records.map((r: { tanggal: Date }) => toDateKey(r.tanggal)));

    const result = [] as { tanggal: string; adaKegiatan: boolean }[];
    for (let d = 1; d <= end.getUTCDate(); d++) {
      const date = new Date(Date.UTC(year, month, d));
      const dateStr = date.toISOString();
      result.push({ tanggal: dateStr, adaKegiatan: exists.has(toDateKey(date)) });
    }
    if (shouldUseCache) {
      await this.cache.set(cacheKey, result, CACHE_TTL);
    }
    return result;
  }

  async mingguan(minggu: string, teamId?: string, userId?: string, disableCache = false) {
    const cacheKey = `monitoring:mingguan:${minggu}:${teamId || ''}:${userId || ''}`;
    const shouldUseCache = !disableCache && !userId;
    if (shouldUseCache) {
      const cached = await this.cache.get<WeeklyProgress>(cacheKey);
      if (cached) return cached;
    }

    const targetDate = new Date(minggu);
    if (isNaN(targetDate.getTime())) throw new BadRequestException('minggu tidak valid');

    const { rangeStart, rangeEnd } = getWeekRange(targetDate);

    const { minggu: mingguKe, bulan, tahun } = resolveWeekPeriod(rangeStart, targetDate);

    const laporanWhere: Prisma.LaporanHarianWhereInput = {
      tanggal: { gte: rangeStart, lte: rangeEnd },
    };
    if (userId) laporanWhere.pegawaiId = userId;
    if (teamId)
      laporanWhere.OR = [{ penugasan: { kegiatan: { teamId } } }, { tambahan: { teamId } }];

    const tugasWhere: Prisma.PenugasanWhereInput = {
      minggu: mingguKe,
      bulan,
      tahun,
    };
    if (teamId) tugasWhere.kegiatan = { teamId };
    if (userId) tugasWhere.pegawaiId = userId;

    const tambahanWhere: Prisma.KegiatanTambahanWhereInput = {
      tanggal: { gte: rangeStart, lte: rangeEnd },
    };
    if (teamId) tambahanWhere.teamId = teamId;
    if (userId) tambahanWhere.userId = userId;

    const [records, tugas, tambahan] = await Promise.all([
      this.prisma.laporanHarian.findMany({
        where: laporanWhere,
        select: { tanggal: true, status: true },
      }),
      this.prisma.penugasan.findMany({
        where: tugasWhere,
        select: { status: true },
      }),
      this.prisma.kegiatanTambahan.findMany({
        where: tambahanWhere,
        select: { status: true },
      }),
    ]);

    const perDay: Record<string, { selesai: number; total: number }> = {};
    for (const r of records) {
      const dateStr = r.tanggal.toISOString();
      if (!perDay[dateStr]) perDay[dateStr] = { selesai: 0, total: 0 };
      perDay[dateStr].total += 1;
      if (r.status === STATUS.SELESAI_DIKERJAKAN) perDay[dateStr].selesai += 1;
    }

    const hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

    const detail = [] as {
      hari: string;
      tanggal: string;
      selesai: number;
      total: number;
      persen: number;
    }[];

    const tugasSelesai = tugas.filter(
      (t: { status: string }) => t.status === STATUS.SELESAI_DIKERJAKAN
    ).length;
    const tambahanSelesai = tambahan.filter(
      (t: { status: string }) => t.status === STATUS.SELESAI_DIKERJAKAN
    ).length;

    const totalSelesai = tugasSelesai + tambahanSelesai;
    const totalTugas = tugas.length + tambahan.length;
    const monthClampStart = new Date(
      Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), 1)
    );
    const monthClampEnd = new Date(
      Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth() + 1, 0, 23, 59, 59, 999)
    );
    const detailStart =
      rangeStart.getTime() < monthClampStart.getTime()
        ? new Date(monthClampStart.getTime())
        : new Date(rangeStart.getTime());
    const detailEnd = rangeEnd.getTime() > monthClampEnd.getTime() ? monthClampEnd : rangeEnd;
    const detailEndTime = detailEnd.getTime();
    for (
      let d = new Date(detailStart.getTime());
      d.getTime() <= detailEndTime;
      d.setUTCDate(d.getUTCDate() + 1)
    ) {
      const dateStr = d.toISOString();
      const data = perDay[dateStr] || { selesai: 0, total: 0 };
      const persen = data.total ? Math.round((data.selesai / data.total) * 100) : 0;
      detail.push({
        hari: hari[d.getUTCDay()],
        tanggal: dateStr,
        selesai: data.selesai,
        total: data.total,
        persen,
      });
    }

    const totalProgress = totalTugas ? Math.round((totalSelesai / totalTugas) * 100) : 0;

    const bulanIndex = Number.isNaN(Number(bulan)) ? NaN : parseInt(bulan, 10) - 1;
    const bulanLabel =
      Number.isInteger(bulanIndex) && bulanIndex >= 0 && bulanIndex < MONTHS.length
        ? MONTHS[bulanIndex]
        : MONTHS[rangeStart.getUTCMonth()];

    const result = {
      minggu: mingguKe,
      bulan: bulanLabel,
      tanggal: rangeStart.toISOString() + ' - ' + rangeEnd.toISOString(),
      totalProgress,
      totalSelesai,
      totalTugas,
      detail,
    };
    if (shouldUseCache) {
      await this.cache.set(cacheKey, result, CACHE_TTL);
    }
    return result;
  }

  async bulanan(year: string, teamId?: string, userId?: string, disableCache = false) {
    const yr = parseInt(year, 10);
    if (isNaN(yr)) throw new BadRequestException('year tidak valid');

    const cacheKey = `monitoring:bulanan:${yr}:${teamId || ''}:${userId || ''}`;
    const shouldUseCache = !disableCache && !userId;

    return this.cacheable(cacheKey, shouldUseCache, async () => {
      const results = [] as { bulan: string; persen: number }[];

      for (let i = 0; i < MONTHS.length; i++) {
        const first = new Date(Date.UTC(yr, i, 1));
        const weeks = await this.penugasanBulan(first.toISOString(), teamId, userId, disableCache);

        if (weeks.length === 0) {
          results.push({ bulan: MONTHS[i], persen: 0 });
          continue;
        }

        const totalSelesai = weeks.reduce((sum, w) => sum + (w?.selesai || 0), 0);
        const totalTugas = weeks.reduce((sum, w) => sum + (w?.total || 0), 0);
        const persen = totalTugas ? Math.round((totalSelesai / totalTugas) * 100) : 0;

        results.push({ bulan: MONTHS[i], persen });
      }

      return results;
    });
  }

  async harianBulan(tanggal: string, teamId?: string, disableCache = false) {
    const base = new Date(tanggal);
    if (isNaN(base.getTime())) throw new BadRequestException('tanggal tidak valid');

    const cacheKey = `monitoring:harianBulan:${tanggal}:${teamId || ''}`;

    const year = base.getFullYear();
    const month = base.getMonth();

    const start = new Date(Date.UTC(year, month, 1));
    const end = new Date(Date.UTC(year, month + 1, 0));

    const where: Prisma.LaporanHarianWhereInput = {
      tanggal: { gte: start, lte: end },
      pegawai: {
        roles: {
          none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
        },
        NOT: { username: { startsWith: 'demo' } },
      },
    };
    if (teamId) where.OR = [{ penugasan: { kegiatan: { teamId } } }, { tambahan: { teamId } }];

    return this.cacheable(cacheKey, !disableCache, async () => {
      const records = await this.prisma.laporanHarian.findMany({
        where,
        include: { pegawai: { select: PUBLIC_USER_SELECT } },
      });

      const userWhere: Prisma.UserWhereInput = {
        roles: {
          none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
        },
        NOT: { username: { startsWith: 'demo' } },
      };
      if (teamId) userWhere.members = { some: { teamId } };

      const users = await this.prisma.user.findMany({
        where: userWhere,
        select: { id: true, nama: true },
        orderBy: { nama: 'asc' },
      });

      if (records.length === 0) {
        return users.map((u: { id: string; nama: string }) => {
          const detail = [] as { tanggal: string; count: number }[];
          for (let d = 1; d <= end.getUTCDate(); d++) {
            const date = new Date(Date.UTC(year, month, d));
            detail.push({ tanggal: date.toISOString(), count: 0 });
          }
          return { userId: u.id, nama: u.nama, detail };
        });
      }

      const byUser: Record<string, { nama: string; counts: Record<string, number> }> = {};

      for (const u of users) {
        byUser[u.id] = { nama: u.nama, counts: {} };
      }

      for (const r of records) {
        if (!byUser[r.pegawaiId]) continue;
        const dateStr = r.tanggal.toISOString();
        byUser[r.pegawaiId].counts[dateStr] = (byUser[r.pegawaiId].counts[dateStr] || 0) + 1;
      }

      return Object.entries(byUser)
        .map(([id, v]) => {
          const detail = [] as { tanggal: string; count: number }[];
          for (let d = 1; d <= end.getUTCDate(); d++) {
            const date = new Date(Date.UTC(year, month, d));
            const dateStr = date.toISOString();
            detail.push({
              tanggal: dateStr,
              count: v.counts[dateStr] || 0,
            });
          }
          return { userId: id, nama: v.nama, detail };
        })
        .sort((a, b) => a.nama.localeCompare(b.nama));
    });
  }

  async harianAll(tanggal: string, teamId?: string, disableCache = false) {
    const date = new Date(tanggal);
    if (isNaN(date.getTime())) throw new BadRequestException('tanggal tidak valid');

    const cacheKey = `monitoring:harianAll:${tanggal}:${teamId || ''}`;

    const where: Prisma.LaporanHarianWhereInput = {
      tanggal: date,
      pegawai: {
        roles: {
          none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
        },
        NOT: { username: { startsWith: 'demo' } },
      },
    };
    if (teamId) where.OR = [{ penugasan: { kegiatan: { teamId } } }, { tambahan: { teamId } }];

    const whereUser: Prisma.UserWhereInput = {
      roles: {
        none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
      },
      NOT: { username: { startsWith: 'demo' } },
    };
    if (teamId) whereUser.members = { some: { teamId } };

    return this.cacheable(cacheKey, !disableCache, async () => {
      const [records, users] = await Promise.all([
        this.prisma.laporanHarian.findMany({
          where,
          include: { pegawai: { select: PUBLIC_USER_SELECT } },
        }),
        this.prisma.user.findMany({
          where: whereUser,
          select: { id: true, nama: true },
          orderBy: { nama: 'asc' },
        }),
      ]);

      if (records.length === 0) {
        return users.map((u: { id: string; nama: string }) => ({
          userId: u.id,
          nama: u.nama,
          selesai: 0,
          total: 0,
          persen: 0,
        }));
      }

      const byUser: Record<string, { nama: string; selesai: number; total: number }> = {};

      for (const u of users) {
        byUser[u.id] = { nama: u.nama, selesai: 0, total: 0 };
      }

      for (const r of records) {
        const u = byUser[r.pegawaiId];
        if (!u) continue;
        u.total += 1;
        if (r.status === STATUS.SELESAI_DIKERJAKAN) u.selesai += 1;
      }

      return Object.entries(byUser)
        .map(([id, v]) => ({
          userId: id,
          nama: v.nama,
          selesai: v.selesai,
          total: v.total,
          persen: v.total ? Math.round((v.selesai / v.total) * 100) : 0,
        }))
        .sort((a, b) => a.nama.localeCompare(b.nama));
    });
  }

  async mingguanAll(minggu: string, teamId?: string, disableCache = false) {
    const targetDate = new Date(minggu);
    if (isNaN(targetDate.getTime())) throw new BadRequestException('minggu tidak valid');

    const cacheKey = `monitoring:mingguanAll:${minggu}:${teamId || ''}`;

    const start = new Date(targetDate);
    const offset = start.getUTCDay();
    start.setUTCDate(start.getUTCDate() - offset);

    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);

    const where: Prisma.LaporanHarianWhereInput = {
      tanggal: { gte: start, lte: end },
      pegawai: {
        roles: {
          none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
        },
        NOT: { username: { startsWith: 'demo' } },
      },
    };
    if (teamId) where.OR = [{ penugasan: { kegiatan: { teamId } } }, { tambahan: { teamId } }];

    return this.cacheable(cacheKey, !disableCache, async () => {
      const records = (
        await this.prisma.laporanHarian.findMany({
          where,
          include: { pegawai: { select: PUBLIC_USER_SELECT } },
        })
      ).filter(
        (r: { pegawai?: { username?: string } }) => !r.pegawai?.username?.startsWith('demo')
      );
      if (records.length === 0) {
        const users =
          (await this.prisma.user.findMany({
            where: teamId ? { members: { some: { teamId } } } : {},
            orderBy: { nama: 'asc' },
          })) || [];
        return users
          .filter((u: { username?: string }) => !u.username?.startsWith('demo'))
          .map((u: { id: string; nama: string }) => ({
            userId: u.id,
            nama: u.nama,
            selesai: 0,
            total: 0,
            persen: 0,
          }));
      }

      const whereUser: Prisma.UserWhereInput = {
        roles: {
          none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
        },
        NOT: { username: { startsWith: 'demo' } },
      };
      if (teamId) whereUser.members = { some: { teamId } };

      const users = await this.prisma.user.findMany({
        where: whereUser,
        select: { id: true, nama: true },
        orderBy: { nama: 'asc' },
      });

      const byUser: Record<string, { nama: string; selesai: number; total: number }> = {};
      for (const u of users) {
        byUser[u.id] = { nama: u.nama, selesai: 0, total: 0 };
      }

      for (const r of records) {
        const u = byUser[r.pegawaiId];
        if (!u) continue;
        u.total += 1;
        if (r.status === STATUS.SELESAI_DIKERJAKAN) u.selesai += 1;
      }

      return Object.entries(byUser)
        .map(([id, v]) => ({
          userId: id,
          nama: v.nama,
          selesai: v.selesai,
          total: v.total,
          persen: v.total ? Math.round((v.selesai / v.total) * 100) : 0,
        }))
        .sort((a, b) => a.nama.localeCompare(b.nama));
    });
  }

  async mingguanBulan(tanggal: string, teamId?: string, disableCache = false) {
    const base = new Date(tanggal);
    if (isNaN(base.getTime())) throw new BadRequestException('tanggal tidak valid');

    const cacheKey = `monitoring:mingguanBulan:${tanggal}:${teamId || ''}`;

    const year = base.getFullYear();
    const month = base.getMonth();

    const monthStart = new Date(Date.UTC(year, month, 1));
    const monthEnd = new Date(Date.UTC(year, month + 1, 0));
    const monthEndInclusive = new Date(monthEnd);
    monthEndInclusive.setUTCHours(23, 59, 59, 999);

    const weekRanges = buildWeekRanges(monthStart, monthEnd);
    if (weekRanges.length === 0) return [];

    const createWeekBuckets = () =>
      weekRanges.map(() => ({
        selesai: 0,
        total: 0,
      }));

    const laporanMap = new Map<string, { nama: string; weeks: WeekTotals[] }>();
    const tugasMap = new Map<string, { nama: string; weeks: WeekTotals[] }>();

    const ensureEntry = (
      target: Map<string, { nama: string; weeks: WeekTotals[] }>,
      rawId?: string | null,
      nama?: string | null
    ) => {
      if (!rawId) return null;
      const id = String(rawId);
      const existing = target.get(id);
      if (existing) {
        if (!existing.nama && nama) existing.nama = nama;
        return existing;
      }
      const entry = { nama: nama || '-', weeks: createWeekBuckets() };
      target.set(id, entry);
      return entry;
    };

    const whereUser: Prisma.UserWhereInput = {
      roles: {
        none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
      },
      NOT: { username: { startsWith: 'demo' } },
    };
    if (teamId) whereUser.members = { some: { teamId } };

    const users = await this.prisma.user.findMany({
      where: whereUser,
      select: { id: true, nama: true },
      orderBy: { nama: 'asc' },
    });

    const userNameMap = new Map<string, string>();
    for (const u of users) {
      userNameMap.set(u.id, u.nama);
      ensureEntry(laporanMap, u.id, u.nama);
      ensureEntry(tugasMap, u.id, u.nama);
    }

    return this.cacheable(cacheKey, !disableCache, async () => {
      const laporanWhere: Prisma.LaporanHarianWhereInput = {
        tanggal: { gte: monthStart, lte: monthEndInclusive },
        pegawai: {
          roles: {
            none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
          },
          NOT: { username: { startsWith: 'demo' } },
        },
      };
      if (teamId)
        laporanWhere.OR = [{ penugasan: { kegiatan: { teamId } } }, { tambahan: { teamId } }];

      const penugasanWhere: Prisma.PenugasanWhereInput = {
        tahun: year,
        bulan: String(month + 1),
      };
      if (teamId) penugasanWhere.kegiatan = { teamId };

      const tambahanWhere: Prisma.KegiatanTambahanWhereInput = {
        tanggal: { gte: monthStart, lte: monthEndInclusive },
      };
      if (teamId) tambahanWhere.teamId = teamId;

      const [records, tugas, tambahan] = await Promise.all([
        this.prisma.laporanHarian.findMany({
          where: laporanWhere,
          include: { pegawai: { select: PUBLIC_USER_SELECT } },
        }),
        this.prisma.penugasan.findMany({
          where: penugasanWhere,
          select: {
            minggu: true,
            status: true,
            pegawaiId: true,
            pegawai: { select: { nama: true } },
          },
        }),
        this.prisma.kegiatanTambahan.findMany({
          where: tambahanWhere,
          select: {
            tanggal: true,
            status: true,
            userId: true,
            user: { select: { nama: true } },
          },
        }),
      ]);

      const rangeStarts = weekRanges.map((r) => r.start.getTime());
      const rangeEnds = weekRanges.map((r) => r.end.getTime());
      const resolveWeekIndex = (time: number) => {
        for (let i = 0; i < weekRanges.length; i++) {
          if (time >= rangeStarts[i] && time <= rangeEnds[i]) return i;
        }
        return -1;
      };

      for (const r of records) {
        const userId = r.pegawaiId;
        const entry = ensureEntry(
          laporanMap,
          userId,
          r.pegawai?.nama ?? (userId ? userNameMap.get(userId) : undefined)
        );
        if (!entry) continue;
        const idx = resolveWeekIndex(r.tanggal.getTime());
        if (idx === -1) continue;
        entry.weeks[idx].total += 1;
        if (r.status === STATUS.SELESAI_DIKERJAKAN) entry.weeks[idx].selesai += 1;
      }

      const weekCount = weekRanges.length;
      const clampWeekIndex = (value: number) => {
        if (!Number.isFinite(value)) return -1;
        if (value < 0) return 0;
        if (value >= weekCount) return weekCount - 1;
        return value;
      };

      for (const t of tugas) {
        const userId = t.pegawaiId;
        const entry = ensureEntry(
          tugasMap,
          userId,
          t.pegawai?.nama ?? (userId ? userNameMap.get(userId) : undefined)
        );
        if (!entry) continue;
        const rawWeek =
          typeof t.minggu === 'number'
            ? t.minggu
            : t.minggu != null
              ? parseInt(String(t.minggu), 10)
              : NaN;
        if (!Number.isFinite(rawWeek) || rawWeek <= 0) continue;
        const idx = clampWeekIndex(rawWeek - 1);
        if (idx === -1) continue;
        entry.weeks[idx].total += 1;
        if (t.status === STATUS.SELESAI_DIKERJAKAN) entry.weeks[idx].selesai += 1;
      }

      for (const item of tambahan) {
        const userId = item.userId;
        if (!userId || !item.tanggal) continue;
        const entry = ensureEntry(tugasMap, userId, item.user?.nama ?? userNameMap.get(userId));
        if (!entry) continue;
        const idx = resolveWeekIndex(item.tanggal.getTime());
        if (idx === -1) continue;
        entry.weeks[idx].total += 1;
        if (item.status === STATUS.SELESAI_DIKERJAKAN) entry.weeks[idx].selesai += 1;
      }

      const allUserIds = new Set<string>([
        ...Array.from(laporanMap.keys()),
        ...Array.from(tugasMap.keys()),
        ...users.map((u) => u.id),
      ]);

      return Array.from(allUserIds)
        .map((id) => {
          const laporan = laporanMap.get(id) ?? {
            nama: userNameMap.get(id) || '-',
            weeks: createWeekBuckets(),
          };
          const tugasEntry = tugasMap.get(id) ?? {
            nama: laporan.nama,
            weeks: createWeekBuckets(),
          };
          const nama = tugasEntry.nama || laporan.nama || userNameMap.get(id) || '-';
          const weeks = weekRanges.map((_, i) => {
            const taskBucket = tugasEntry.weeks[i] || { selesai: 0, total: 0 };
            const laporanBucket = laporan.weeks[i] || { selesai: 0, total: 0 };
            const total = taskBucket.total;
            const selesai = taskBucket.selesai;
            const persen = total ? Math.round((selesai / total) * 100) : 0;
            return {
              selesai,
              total,
              persen,
              laporanTotal: laporanBucket.total,
              laporanSelesai: laporanBucket.selesai,
            };
          });
          return { userId: id, nama, weeks };
        })
        .filter((row) => row.nama && row.nama.trim().length > 0)
        .sort((a, b) => a.nama.localeCompare(b.nama));
    });
  }

  async penugasanMinggu(minggu: string, teamId?: string, userId?: string, disableCache = false) {
    const targetDate = new Date(minggu);
    if (isNaN(targetDate.getTime())) throw new BadRequestException('minggu tidak valid');

    const cacheKey = `monitoring:penugasanMinggu:${minggu}:${teamId || ''}:${userId || ''}`;
    const shouldUseCache = !disableCache && !userId;

    const { rangeStart, rangeEnd } = getWeekRange(targetDate);

    const { minggu: mingguKe, bulan, tahun } = resolveWeekPeriod(rangeStart, targetDate);

    const where: Prisma.PenugasanWhereInput = {
      minggu: mingguKe,
      bulan,
      tahun,
    };
    if (teamId) where.kegiatan = { teamId };
    if (userId) where.pegawaiId = userId;

    const tambahanWhere: Prisma.KegiatanTambahanWhereInput = {
      tanggal: { gte: rangeStart, lte: rangeEnd },
    };
    if (teamId) tambahanWhere.teamId = teamId;
    if (userId) tambahanWhere.userId = userId;

    return this.cacheable(cacheKey, shouldUseCache, async () => {
      const [tugas, tambahan] = await Promise.all([
        this.prisma.penugasan.findMany({
          where,
          select: { status: true },
        }),
        this.prisma.kegiatanTambahan.findMany({
          where: tambahanWhere,
          select: { status: true },
        }),
      ]);

      let selesai = 0;
      let belum = 0;
      for (const t of [...tugas, ...tambahan]) {
        if (t.status === STATUS.SELESAI_DIKERJAKAN) selesai += 1;
        if (t.status === STATUS.BELUM || t.status === STATUS.SEDANG_DIKERJAKAN) belum += 1;
      }

      return { total: tugas.length + tambahan.length, selesai, belum };
    });
  }

  async penugasanBulan(
    tanggal: string,
    teamId?: string,
    userId?: string,
    disableCache = false
  ): Promise<WeekSummary[]> {
    const base = new Date(tanggal);
    if (isNaN(base.getTime())) throw new BadRequestException('tanggal tidak valid');

    const cacheKey = `monitoring:penugasanBulan:${tanggal}:${teamId || ''}:${userId || ''}`;
    const shouldUseCache = !disableCache && !userId;

    const year = base.getFullYear();
    const month = base.getMonth();

    const monthStart = new Date(Date.UTC(year, month, 1));
    const monthEnd = new Date(Date.UTC(year, month + 1, 0));

    const weekRanges = buildWeekRanges(monthStart, monthEnd);

    const where: Prisma.PenugasanWhereInput = {
      tahun: year,
      bulan: String(month + 1),
    };
    if (teamId) where.kegiatan = { teamId };
    if (userId) where.pegawaiId = userId;

    const tambahanWhere: Prisma.KegiatanTambahanWhereInput = {
      tanggal: { gte: monthStart, lte: monthEnd },
    };
    if (teamId) tambahanWhere.teamId = teamId;
    if (userId) tambahanWhere.userId = userId;

    const compute = async () => {
      const [tugas, tambahan] = await Promise.all([
        this.prisma.penugasan.findMany({
          where,
          select: { minggu: true, status: true },
        }),
        this.prisma.kegiatanTambahan.findMany({
          where: tambahanWhere,
          select: { tanggal: true, status: true },
        }),
      ]);

      const perWeek: WeekTotals[] = weekRanges.map(() => ({ selesai: 0, total: 0 }));

      for (const t of tugas) {
        const idx = t.minggu - 1;
        if (!perWeek[idx]) continue;
        perWeek[idx].total += 1;
        if (t.status === STATUS.SELESAI_DIKERJAKAN) perWeek[idx].selesai += 1;
      }

      for (const item of tambahan) {
        if (!item.tanggal) continue;
        const time = item.tanggal.getTime();
        const idx = weekRanges.findIndex(
          (range) => time >= range.start.getTime() && time <= range.end.getTime()
        );
        if (idx === -1) continue;
        perWeek[idx].total += 1;
        if (item.status === STATUS.SELESAI_DIKERJAKAN) perWeek[idx].selesai += 1;
      }

      return weekRanges.map((_, i) => {
        const w = perWeek[i] || { selesai: 0, total: 0 };
        const total = w.total || 0;
        const selesai = w.selesai || 0;
        const persen = total ? Math.round((selesai / total) * 100) : 0;
        return { minggu: i + 1, selesai, total, persen };
      });
    };

    return this.cacheable(cacheKey, shouldUseCache, compute);
  }

  async bulananAll(year: string, teamId?: string, bulan?: string, disableCache = false) {
    const yr = parseInt(year, 10);
    if (isNaN(yr)) throw new BadRequestException('year tidak valid');

    const cacheKey = `monitoring:bulananAll:${yr}:${teamId || ''}:${bulan || ''}`;

    let bulanIndex: number | null = null;
    if (bulan) {
      const bln = parseInt(bulan, 10);
      if (isNaN(bln) || bln < 1 || bln > 12) throw new BadRequestException('bulan tidak valid');
      bulanIndex = bln - 1;
    }

    return this.cacheable(cacheKey, !disableCache, async () => {
      const taskMap = await this.buildMonthlyTaskMap(yr, teamId);
      const indices = bulanIndex != null ? [bulanIndex] : Array.from({ length: 12 }, (_, i) => i);

      const rows = Array.from(taskMap.entries())
        .map(([id, entry]) => {
          const selesai = indices.reduce((sum, idx) => sum + entry.perMonth[idx].selesai, 0);
          const total = indices.reduce((sum, idx) => sum + entry.perMonth[idx].total, 0);
          if (!total) return null;
          const persen = Math.round((selesai / total) * 100);
          return { userId: id, nama: entry.nama, selesai, total, persen };
        })
        .filter(
          (
            row
          ): row is {
            userId: string;
            nama: string;
            selesai: number;
            total: number;
            persen: number;
          } => row !== null
        );

      return rows.sort((a, b) =>
        (a.nama || '').localeCompare(b.nama || '', 'id', { sensitivity: 'base' })
      );
    });
  }

  async bulananMatrix(year: string, teamId?: string, disableCache = false) {
    const key = 'monitoring:bulananMatrix:' + year + ':' + (teamId || '');
    if (!disableCache) {
      const cached = await this.cache.get<MonthlyMatrixRow[]>(key);
      if (cached) return cached;
    }

    const yr = parseInt(year, 10);
    if (isNaN(yr)) throw new BadRequestException('year tidak valid');

    const taskMap = await this.buildMonthlyTaskMap(yr, teamId);

    const result = Array.from(taskMap.entries())
      .map(([id, entry]) => {
        const months = entry.perMonth.map((m) => {
          const persen = m.total ? Math.round((m.selesai / m.total) * 100) : 0;
          return { selesai: m.selesai, total: m.total, persen };
        });
        return { userId: id, nama: entry.nama, months };
      })
      .filter((u) => u.months.some((m) => m.total > 0))
      .sort((a, b) => a.nama.localeCompare(b.nama));

    if (!disableCache) {
      await this.cache.set(key, result, CACHE_TTL);
    }
    return result;
  }

  private async buildMonthlyTaskMap(year: number, teamId?: string, userId?: string) {
    const perUser = new Map<
      string,
      { nama: string; perMonth: { selesai: number; total: number }[] }
    >();

    const ensureEntry = (id: string, nama?: string | null) => {
      let entry = perUser.get(id);
      if (!entry) {
        entry = {
          nama: nama || 'Tidak diketahui',
          perMonth: Array.from({ length: 12 }, () => ({ selesai: 0, total: 0 })),
        };
        perUser.set(id, entry);
      } else if (!entry.nama && nama) {
        entry.nama = nama;
      }
      return entry;
    };

    const penugasanWhere: Prisma.PenugasanWhereInput = {
      tahun: year,
      pegawai: {
        roles: {
          none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
        },
        NOT: { username: { startsWith: 'demo' } },
      },
    };
    if (teamId) penugasanWhere.kegiatan = { teamId };
    if (userId) penugasanWhere.pegawaiId = userId;

    const startOfYear = new Date(Date.UTC(year, 0, 1));
    const endOfYear = new Date(Date.UTC(year + 1, 0, 0));

    const tambahanWhere: Prisma.KegiatanTambahanWhereInput = {
      tanggal: { gte: startOfYear, lte: endOfYear },
      user: {
        roles: {
          none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
        },
        NOT: { username: { startsWith: 'demo' } },
      },
    };
    if (teamId) tambahanWhere.teamId = teamId;
    if (userId) tambahanWhere.userId = userId;

    const [tugas, tambahan] = await Promise.all([
      this.prisma.penugasan.findMany({
        where: penugasanWhere,
        include: { pegawai: { select: PUBLIC_USER_SELECT } },
      }),
      this.prisma.kegiatanTambahan.findMany({
        where: tambahanWhere,
        include: { user: { select: PUBLIC_USER_SELECT } },
      }),
    ]);

    for (const t of tugas) {
      const idx = parseInt(t.bulan, 10) - 1;
      if (Number.isNaN(idx) || idx < 0 || idx > 11) continue;
      const entry = ensureEntry(t.pegawaiId, t.pegawai?.nama);
      entry.perMonth[idx].total += 1;
      if (t.status === STATUS.SELESAI_DIKERJAKAN) entry.perMonth[idx].selesai += 1;
    }

    for (const item of tambahan) {
      if (!item.tanggal) continue;
      const tanggal = item.tanggal instanceof Date ? item.tanggal : new Date(item.tanggal);
      if (Number.isNaN(tanggal.getTime())) continue;
      const idx = tanggal.getUTCMonth();
      const entry = ensureEntry(item.userId, item.user?.nama);
      entry.perMonth[idx].total += 1;
      if (item.status === STATUS.SELESAI_DIKERJAKAN) entry.perMonth[idx].selesai += 1;
    }

    return perUser;
  }

  async laporanTerlambat(teamId?: string, disableCache = false) {
    const key = `monitoring:laporanTerlambat:${teamId || ''}`;
    if (!disableCache) {
      const cached = await this.cache.get<LateReportBuckets>(key);
      if (cached) return cached;
    }

    const whereUser: Prisma.UserWhereInput = {
      roles: {
        none: { role: { name: { in: [ROLES.ADMIN, ROLES.PIMPINAN] } } },
      },
    };
    if (teamId) whereUser.members = { some: { teamId } };

    const users = await this.prisma.user.findMany({
      where: whereUser,
      include: { laporan: { orderBy: { tanggal: 'desc' }, take: 1 } },
      orderBy: { nama: 'asc' },
    });

    const startOfToday = getWitaDayRange(new Date()).start;
    const yesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    const holidaySet = getHolidaySet(startOfToday);

    const result: LateReportBuckets = { day1: [], day3: [], day7: [] };

    for (const u of users) {
      const last = u.laporan[0]?.tanggal;
      let diff = Infinity;
      let lastDate: string | null = null;
      if (last) {
        const d = getWitaDayRange(new Date(last)).start;
        diff = countBusinessDaysWita(d, yesterday, holidaySet);
        lastDate = d.toISOString();
      }

      const entry = { userId: u.id, nama: u.nama, lastDate };

      if (diff >= 7) result.day7.push(entry);
      else if (diff >= 3) result.day3.push(entry);
      else if (diff >= 1) result.day1.push(entry);
    }

    if (!disableCache) {
      await this.cache.set(key, result, CACHE_TTL);
    }
    return result;
  }

  getHolidays() {
    return Array.from(getHolidaySet().values());
  }
}
