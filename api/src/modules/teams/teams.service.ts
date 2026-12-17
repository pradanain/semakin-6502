import { PrismaService } from '@core/database/prisma.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { invalidateCache, InvalidatableCache } from '@shared/cache/cache-invalidation';
import { Role } from '@shared/constants/roles.constants';
import { PUBLIC_USER_WITH_ROLES_SELECT } from '@shared/prisma/public-user-select';
import { ulid } from 'ulid';

import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';

import type { Prisma } from '@prisma/client';

const TEAM_MEMBER_INCLUDE = {
  members: {
    include: {
      user: {
        select: PUBLIC_USER_WITH_ROLES_SELECT,
      },
    },
  },
} as const satisfies Prisma.TeamInclude;

type TeamWithMembers = Prisma.TeamGetPayload<{ include: typeof TEAM_MEMBER_INCLUDE }>;
type PublicUserWithRoles = Prisma.UserGetPayload<{
  select: typeof PUBLIC_USER_WITH_ROLES_SELECT;
}>;

@Injectable()
export class TeamsService {
  private readonly logger = new Logger(TeamsService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() @Inject(CACHE_MANAGER) private cache?: InvalidatableCache
  ) {}

  private invalidateMonitoringCache() {
    return invalidateCache(this.cache, ['monitoring:'], this.logger);
  }

  private transformUserWithRoles(user: PublicUserWithRoles) {
    const roleNames = user.roles
      .map((userRole) => userRole.role.name)
      .filter((name): name is Role => typeof name === 'string');
    const primaryRole = roleNames[0];
    const { roles, ...rest } = user;
    void roles;
    return {
      ...rest,
      roles: roleNames,
      ...(primaryRole ? { role: primaryRole } : {}),
    };
  }

  private transformTeam(team: TeamWithMembers) {
    return {
      ...team,
      members: team.members.map((member) => ({
        ...member,
        user: this.transformUserWithRoles(member.user),
      })),
    };
  }
  async findAll() {
    const teams = await this.prisma.team.findMany({
      include: TEAM_MEMBER_INCLUDE,
    });
    return teams.map((team) => this.transformTeam(team));
  }

  async findAllPublic() {
    const teams = await this.prisma.team.findMany({
      where: { namaTim: { notIn: ['Admin', 'Pimpinan'] } },
      include: TEAM_MEMBER_INCLUDE,
    });
    return teams.map((team) => this.transformTeam(team));
  }

  async findByLeader(userId: string) {
    const teams = await this.prisma.team.findMany({
      where: { members: { some: { userId, isLeader: true } } },
      include: TEAM_MEMBER_INCLUDE,
    });
    return teams.map((team) => this.transformTeam(team));
  }

  async findByMember(userId: string) {
    const teams = await this.prisma.team.findMany({
      where: { members: { some: { userId } } },
      include: TEAM_MEMBER_INCLUDE,
    });
    return teams.map((team) => this.transformTeam(team));
  }

  async findOne(id: string) {
    const team = await this.prisma.team.findUnique({
      where: { id },
      include: TEAM_MEMBER_INCLUDE,
    });
    if (!team) throw new NotFoundException('not found');
    return this.transformTeam(team);
  }

  async create(data: CreateTeamDto) {
    const namaTim = data?.namaTim;
    if (namaTim) {
      const existing = await this.prisma.team.findFirst({
        where: {
          namaTim,
        },
      });
      if (existing) {
        throw new ConflictException('Nama tim sudah ada');
      }
    }

    const team = await this.prisma.team.create({ data: { id: ulid(), ...data } });
    await this.invalidateMonitoringCache();
    return team;
  }

  async update(id: string, data: UpdateTeamDto) {
    const namaTim = data?.namaTim;
    if (namaTim) {
      const existing = await this.prisma.team.findFirst({
        where: {
          namaTim,
          id: { not: id },
        },
      });
      if (existing) {
        throw new ConflictException('Nama tim sudah ada');
      }
    }

    const team = await this.prisma.team.update({ where: { id }, data });
    await this.invalidateMonitoringCache();
    return team;
  }

  async remove(id: string) {
    const team = await this.prisma.team.delete({ where: { id } });
    await this.invalidateMonitoringCache();
    return team;
  }

  async addMember(teamId: string, member: { user_id: string; isLeader: boolean }) {
    const created = await this.prisma.member.create({
      data: {
        id: ulid(),
        teamId,
        userId: member.user_id,
        isLeader: member.isLeader,
      },
    });
    await this.invalidateMonitoringCache();
    return created;
  }
}
