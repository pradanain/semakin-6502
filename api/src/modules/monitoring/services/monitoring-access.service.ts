import { PrismaService } from '@core/database/prisma.service';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { Role, ROLES } from '@shared/constants/roles.constants';

interface ResolveScopeOptions {
  roles: Role[];
  currentUserId: string;
  teamId?: string;
  requestedUserId?: string;
}

@Injectable()
export class MonitoringAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveUserScope({
    roles,
    currentUserId,
    teamId,
    requestedUserId,
  }: ResolveScopeOptions): Promise<string | undefined> {
    const roleSet = new Set(roles);

    if (roleSet.has(ROLES.ADMIN) || roleSet.has(ROLES.PIMPINAN)) {
      return requestedUserId;
    }

    if (!teamId) {
      if (requestedUserId && requestedUserId !== currentUserId) {
        throw new ForbiddenException('teamId diperlukan untuk mengakses pegawai lain');
      }
      return currentUserId;
    }

    const membership = await this.prisma.member.findFirst({
      where: { teamId, userId: currentUserId },
    });

    if (!membership) throw new ForbiddenException('bukan anggota tim');

    if (membership.isLeader) {
      return requestedUserId;
    }

    if (requestedUserId && requestedUserId !== currentUserId) {
      throw new ForbiddenException('bukan ketua tim');
    }

    return currentUserId;
  }

  async resolveTeamScope({
    roles,
    currentUserId,
    teamId,
  }: Omit<ResolveScopeOptions, 'requestedUserId'>): Promise<string | undefined> {
    const roleSet = new Set(roles);
    if (roleSet.has(ROLES.ADMIN) || roleSet.has(ROLES.PIMPINAN)) return teamId;

    if (!roleSet.has(ROLES.KETUA)) {
      throw new ForbiddenException('akses monitoring tim tidak diizinkan');
    }

    if (teamId) {
      const leadership = await this.prisma.member.findFirst({
        where: { teamId, userId: currentUserId, isLeader: true },
        select: { teamId: true },
      });
      if (!leadership) throw new ForbiddenException('bukan ketua tim');
      return teamId;
    }

    const leaderships = await this.prisma.member.findMany({
      where: { userId: currentUserId, isLeader: true },
      select: { teamId: true },
      take: 2,
    });
    if (leaderships.length === 1) return leaderships[0].teamId;
    if (leaderships.length === 0) throw new ForbiddenException('bukan ketua tim');
    throw new BadRequestException(
      'teamId diperlukan untuk ketua yang memimpin lebih dari satu tim'
    );
  }
}
