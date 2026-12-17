import { PrismaService } from '@core/database/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { invalidateCache, InvalidatableCache } from '@shared/cache/cache-invalidation';
import { normalizeRoles } from '@shared/constants/roles';
import { Role } from '@shared/constants/roles.constants';
import { hashPassword } from '@shared/security/hash';
import { ulid } from 'ulid';

import { CreateUserDto } from './create-user.dto';
import { UpdateUserDto } from './update-user.dto';

import type { Prisma } from '@prisma/client';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() @Inject(CACHE_MANAGER) private cache?: InvalidatableCache
  ) {}

  private invalidateMonitoringCache() {
    return invalidateCache(this.cache, ['monitoring:'], this.logger);
  }

  private readonly memberSelect = {
    id: true,
    teamId: true,
    isLeader: true,
    team: {
      select: {
        id: true,
        namaTim: true,
      },
    },
  } as const satisfies Prisma.MemberSelect;

  private readonly userSelect = {
    id: true,
    nama: true,
    username: true,
    email: true,
    phone: true,
    members: {
      select: this.memberSelect,
    },
    roles: {
      select: {
        role: {
          select: { name: true },
        },
      },
    },
  } as const satisfies Prisma.UserSelect;

  private transformUser<
    T extends {
      roles?: { role?: { name: string | null } | null }[] | null;
      members?:
        | {
            id?: string | null;
            teamId?: string | null;
            isLeader?: boolean | null;
            team?: { id?: string | null; namaTim?: string | null } | null;
          }[]
        | null;
    },
  >(
    user: T
  ): Omit<T, 'roles' | 'members'> & {
    roles: Role[];
    role?: Role;
    members: {
      id: string;
      teamId: string;
      isLeader: boolean;
      team?: { id: string; namaTim: string };
    }[];
    teamId?: string;
    teamName?: string;
  } {
    const roleNames =
      user.roles
        ?.map((userRole) => userRole?.role?.name)
        .filter((name): name is Role => typeof name === 'string') || [];
    const primaryRole = roleNames[0];
    const members =
      user.members
        ?.map((member) => {
          if (!member?.teamId) {
            return null;
          }
          const team = member.team
            ? {
                id: String(member.team.id),
                namaTim: String(member.team.namaTim),
              }
            : undefined;
          const id = member.id ?? member.teamId;
          if (!id) {
            return null;
          }
          return {
            id: String(id),
            teamId: String(member.teamId),
            isLeader: Boolean(member.isLeader),
            ...(team ? { team } : {}),
          };
        })
        .filter(
          (
            member
          ): member is {
            id: string;
            teamId: string;
            isLeader: boolean;
            team?: { id: string; namaTim: string };
          } => Boolean(member)
        ) || [];
    const sortedMembers = [...members].sort((a, b) => a.teamId.localeCompare(b.teamId));
    const primaryMember = sortedMembers.find((member) => member.isLeader) || sortedMembers[0];
    const { roles: sourceRoles, members: sourceMembers, ...base } = user;
    void sourceRoles;
    void sourceMembers;
    return {
      ...base,
      members: sortedMembers,
      roles: roleNames,
      ...(primaryRole ? { role: primaryRole } : {}),
      ...(primaryMember
        ? {
            teamId: primaryMember.teamId,
            ...(primaryMember.team?.namaTim ? { teamName: primaryMember.team.namaTim } : {}),
          }
        : {}),
    };
  }

  private normalizeRoleList(roles?: string[]): Role[] {
    if (roles && roles.length > 0) {
      return normalizeRoles(roles);
    }
    throw new BadRequestException('roles is required');
  }

  async findAll(page = 1, pageSize = 10, all = false) {
    const p = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const ps = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : 10;

    const [total, data] = await this.prisma.$transaction([
      this.prisma.user.count(),
      this.prisma.user.findMany({
        ...(all ? {} : { skip: (p - 1) * ps, take: ps }),
        orderBy: { nama: 'asc' },
        select: this.userSelect,
      }),
    ]);

    return {
      data: data.map((user) => this.transformUser(user)),
      meta: {
        page: p,
        pageSize: all ? total : ps,
        total,
        totalPages: all ? 1 : Math.max(1, Math.ceil(total / ps)),
      },
    };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: this.userSelect,
    });
    if (!user) throw new NotFoundException('not found');
    return this.transformUser(user);
  }

  async create(data: CreateUserDto) {
    const { memberships = [], roles, ...rest } = data;
    const normalizedRoles = this.normalizeRoleList(roles);
    if (rest.password) {
      rest.password = await hashPassword(rest.password);
    }
    if (!rest.username && rest.email) {
      rest.username = rest.email.split('@')[0];
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          id: ulid(),
          ...rest,
          phone: rest.phone,
          roles: {
            create: normalizedRoles.map((role) => ({
              role: { connect: { name: role } },
            })),
          },
        },
        select: this.userSelect,
      });
      const members = await this.syncMemberships(
        tx,
        user.id,
        memberships.map((membership) => ({
          teamId: membership.teamId,
          isLeader: Boolean(membership.isLeader),
        }))
      );
      return this.transformUser({ ...user, members });
    });
    await this.invalidateMonitoringCache();
    return result;
  }

  async update(id: string, data: UpdateUserDto) {
    const { memberships, roles, ...rest } = data;
    const hasRoleUpdate = Array.isArray(roles) && roles.length > 0;
    const normalizedRoles = hasRoleUpdate ? this.normalizeRoleList(roles) : undefined;
    const shouldRevokeSessions = Boolean(rest.password) || Boolean(normalizedRoles);
    if (rest.password) {
      rest.password = await hashPassword(rest.password);
    }
    if (rest.email) {
      rest.username = rest.email.split('@')[0];
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          ...rest,
          phone: rest.phone,
          ...(shouldRevokeSessions ? { tokenVersion: { increment: 1 } } : {}),
          ...(normalizedRoles
            ? {
                roles: {
                  deleteMany: {},
                  create: normalizedRoles.map((role) => ({
                    role: { connect: { name: role } },
                  })),
                },
              }
            : {}),
        },
        select: this.userSelect,
      });
      const members = await this.syncMemberships(
        tx,
        id,
        memberships?.map((membership) => ({
          teamId: membership.teamId,
          isLeader: Boolean(membership.isLeader),
        }))
      );
      return this.transformUser({ ...user, members });
    });
    await this.invalidateMonitoringCache();
    return result;
  }

  async findProfile(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: this.userSelect,
    });
    if (!user) throw new NotFoundException('not found');
    return this.transformUser(user);
  }

  async updateProfile(id: string, data: UpdateUserDto) {
    const shouldRevokeForPassword = Boolean(data.password);
    if (data.password) {
      data.password = await hashPassword(data.password);
    }
    if (data.email && !data.username) {
      data.username = data.email.split('@')[0];
    }
    const { memberships, roles, ...rest } = data;
    const hasRoleUpdate = Array.isArray(roles) && roles.length > 0;
    const normalizedRoles = hasRoleUpdate ? this.normalizeRoleList(roles) : undefined;
    const shouldRevokeSessions = shouldRevokeForPassword || Boolean(normalizedRoles);

    const result = await this.prisma.$transaction(async (tx) => {
      const updateData: Prisma.UserUpdateInput = {
        ...rest,
        phone: rest.phone,
        ...(shouldRevokeSessions ? { tokenVersion: { increment: 1 } } : {}),
      };
      if (normalizedRoles) {
        updateData.roles = {
          deleteMany: {},
          create: normalizedRoles.map((role) => ({
            role: { connect: { name: role } },
          })),
        };
      }

      const user = await tx.user.update({
        where: { id },
        data: updateData,
        select: this.userSelect,
      });
      const members = await this.syncMemberships(
        tx,
        id,
        memberships?.map((membership) => ({
          teamId: membership.teamId,
          isLeader: Boolean(membership.isLeader),
        }))
      );
      return this.transformUser({ ...user, members });
    });
    await this.invalidateMonitoringCache();
    return result;
  }

  async remove(id: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const exists = await tx.user.findUnique({ where: { id }, select: { id: true } });
      if (!exists) {
        throw new NotFoundException('not found');
      }

      // Keep assignments for other users but drop the creator link for this user.
      await tx.penugasan.updateMany({
        where: { creatorId: id },
        data: { creatorId: null },
      });

      // Explicit cleanup to avoid FK errors on environments without cascading deletes.
      await tx.laporanHarian.deleteMany({
        where: {
          OR: [{ pegawaiId: id }, { penugasan: { pegawaiId: id } }],
        },
      });

      await tx.kegiatanTambahan.deleteMany({
        where: { userId: id },
      });

      await tx.penugasan.deleteMany({
        where: { pegawaiId: id },
      });

      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.member.deleteMany({ where: { userId: id } });
      await tx.userRole.deleteMany({ where: { userId: id } });

      const user = await tx.user.delete({
        where: { id },
        select: this.userSelect,
      });
      return this.transformUser(user);
    });
    await this.invalidateMonitoringCache();
    return result;
  }

  async revokeSessions(id: string) {
    const result = await this.prisma.user.updateMany({
      where: { id },
      data: { tokenVersion: { increment: 1 } },
    });
    if (result.count === 0) throw new NotFoundException('not found');
    return { revoked: true };
  }

  private async syncMemberships(
    tx: Prisma.TransactionClient,
    userId: string,
    memberships?: { teamId: string; isLeader?: boolean }[]
  ) {
    if (memberships === undefined) {
      return tx.member.findMany({
        where: { userId },
        select: this.memberSelect,
        orderBy: { teamId: 'asc' },
      });
    }

    const normalized = memberships.map((membership) => ({
      teamId: membership.teamId,
      isLeader: Boolean(membership.isLeader),
    }));

    const existing = await tx.member.findMany({
      where: { userId },
      select: { id: true, teamId: true, isLeader: true },
    });
    const existingMap = new Map(existing.map((member) => [member.teamId, member]));

    for (const membership of normalized) {
      const current = existingMap.get(membership.teamId);
      if (!current) {
        await tx.member.create({
          data: {
            id: ulid(),
            userId,
            teamId: membership.teamId,
            isLeader: membership.isLeader,
          },
        });
      } else if (current.isLeader !== membership.isLeader) {
        await tx.member.update({
          where: { id: current.id },
          data: { isLeader: membership.isLeader },
        });
      }
    }

    if (normalized.length === 0) {
      await tx.member.deleteMany({ where: { userId } });
    } else {
      const desiredTeamIds = new Set(normalized.map((membership) => membership.teamId));
      const idsToRemove = existing
        .filter((member) => !desiredTeamIds.has(member.teamId))
        .map((member) => member.id);
      if (idsToRemove.length > 0) {
        await tx.member.deleteMany({ where: { id: { in: idsToRemove } } });
      }
    }

    return tx.member.findMany({
      where: { userId },
      select: this.memberSelect,
      orderBy: { teamId: 'asc' },
    });
  }
}
