import { PrismaService } from '@core/database/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { invalidateCache, InvalidatableCache } from '@shared/cache/cache-invalidation';
import { Role, ROLES } from '@shared/constants/roles.constants';
import { ulid } from 'ulid';

import { CreateMasterKegiatanDto } from './dto/create-master-kegiatan.dto';
import { UpdateMasterKegiatanDto } from './dto/update-master-kegiatan.dto';

import type { Prisma } from '@prisma/client';

@Injectable()
export class MasterKegiatanService {
  private readonly logger = new Logger(MasterKegiatanService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() @Inject(CACHE_MANAGER) private cache?: InvalidatableCache
  ) {}

  private invalidateMonitoringCache() {
    return invalidateCache(this.cache, ['monitoring:'], this.logger);
  }

  async findAll(
    params: {
      page?: number;
      limit?: number;
      teamId?: string;
      search?: string;
      forTambahan?: boolean;
    },
    userId: string,
    roles: Role[]
  ) {
    const page = params.page && params.page > 0 ? params.page : 1;
    const limit = params.limit && params.limit > 0 ? params.limit : 10;
    const skip = (page - 1) * limit;
    const where: Prisma.MasterKegiatanWhereInput = {};

    if (params.search) where.namaKegiatan = { contains: params.search };

    const isAdmin = roles.includes(ROLES.ADMIN);

    if (isAdmin) {
      if (params.teamId) {
        where.teamId = params.teamId;
      }
    } else {
      // Ketua boleh assign/update pada tim yang dipimpinnya, namun untuk kebutuhan baca daftar
      // kegiatan, tampilkan seluruh tim tempat user menjadi anggota maupun ketua.
      const memberWhere = { userId };
      const memberTeams = await this.prisma.member.findMany({
        where: memberWhere,
        select: { teamId: true },
      });
      const teamIds = memberTeams.map((t) => t.teamId);
      if (params.teamId) {
        if (params.forTambahan) {
          where.teamId = params.teamId;
        } else {
          if (!teamIds.includes(params.teamId)) {
            throw new ForbiddenException('bukan anggota tim kegiatan ini');
          }
          where.teamId = params.teamId;
        }
      } else {
        where.teamId = { in: teamIds };
      }
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.masterKegiatan.findMany({
        where,
        include: { team: true },
        skip,
        take: limit,
      }),
      this.prisma.masterKegiatan.count({ where }),
    ]);

    return {
      data,
      total,
      page,
      lastPage: Math.ceil(total / limit),
    };
  }

  async create(data: CreateMasterKegiatanDto, userId: string, roles: Role[]) {
    if (!roles.includes(ROLES.ADMIN)) {
      const leader = await this.prisma.member.findFirst({
        where: { teamId: data.teamId, userId, isLeader: true },
      });
      if (!leader) {
        throw new ForbiddenException('bukan ketua tim kegiatan ini');
      }
    }
    const created = await this.prisma.masterKegiatan.create({
      data: { id: ulid(), ...data },
      include: { team: true },
    });
    await this.invalidateMonitoringCache();
    return created;
  }

  async update(id: string, data: UpdateMasterKegiatanDto, userId: string, roles: Role[]) {
    const existing = await this.prisma.masterKegiatan.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('not found');
    if (!roles.includes(ROLES.ADMIN)) {
      const leader = await this.prisma.member.findFirst({
        where: { teamId: existing.teamId, userId, isLeader: true },
      });
      if (!leader) throw new ForbiddenException('bukan ketua tim kegiatan ini');
    }
    const updated = await this.prisma.masterKegiatan.update({
      where: { id },
      data,
      include: { team: true },
    });
    await this.invalidateMonitoringCache();
    return updated;
  }

  async remove(id: string, userId: string, roles: Role[]) {
    const existing = await this.prisma.masterKegiatan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('not found');
    if (!roles.includes(ROLES.ADMIN)) {
      const leader = await this.prisma.member.findFirst({
        where: { teamId: existing.teamId, userId, isLeader: true },
      });
      if (!leader) throw new ForbiddenException('bukan ketua tim kegiatan ini');
    }
    const removed = await this.prisma.masterKegiatan.delete({ where: { id } });
    await this.invalidateMonitoringCache();
    return removed;
  }
}
