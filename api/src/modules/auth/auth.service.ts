import { PrismaService } from '@core/database/prisma.service';
import { Injectable, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

type SessionPayload = {
  sub: string;
  roles: string[];
  tokenVersion: number;
};

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService
  ) {}

  private mapMembers(
    members?:
      | {
          teamId?: string | null;
          isLeader?: boolean | null;
          team?: { namaTim?: string | null } | null;
        }[]
      | null
  ) {
    return (
      members
        ?.map((member) => {
          if (!member?.teamId) {
            return null;
          }
          const teamId = String(member.teamId);
          const teamName = member.team?.namaTim != null ? String(member.team.namaTim) : null;
          return {
            teamId,
            teamName,
            isLeader: Boolean(member.isLeader),
          };
        })
        .filter(
          (member): member is { teamId: string; teamName: string | null; isLeader: boolean } =>
            Boolean(member)
        ) || []
    );
  }

  async login(identifier: string, password: string, remember = false) {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: identifier }, { username: identifier }],
      },
      select: {
        id: true,
        nama: true,
        username: true,
        email: true,
        phone: true,
        password: true,
        tokenVersion: true,
        members: {
          select: {
            teamId: true,
            isLeader: true,
            team: { select: { namaTim: true } },
          },
        },
        roles: {
          select: {
            role: {
              select: { name: true },
            },
          },
        },
      },
    });
    if (!user) throw new UnauthorizedException('Invalid credentials');

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) throw new UnauthorizedException('Invalid credentials');

    const roleNames =
      user.roles
        ?.map((userRole) => userRole.role?.name)
        .filter((name): name is string => Boolean(name)) || [];
    const members = this.mapMembers(user.members);
    // Ensure JWT contains 'ketua' when user leads at least one team
    const isLeaderSomewhere = members.some((m) => m.isLeader);
    if (isLeaderSomewhere && !roleNames.includes('ketua')) {
      roleNames.push('ketua');
    }
    const primaryRole = roleNames[0];
    const payload: SessionPayload = {
      sub: user.id,
      roles: roleNames,
      tokenVersion: user.tokenVersion ?? 0,
    };

    const primaryMember = members.find((member) => member.isLeader) || members[0];
    return {
      access_token: this.jwtService.sign(payload, remember ? { expiresIn: '30d' } : undefined),
      user: {
        id: user.id,
        nama: user.nama,
        username: user.username,
        email: user.email,
        phone: user.phone,
        roles: roleNames,
        ...(primaryRole ? { role: primaryRole } : {}),
        members,
        ...(primaryMember
          ? {
              teamId: primaryMember.teamId,
              teamName: primaryMember.teamName ?? undefined,
            }
          : {}),
      },
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        nama: true,
        username: true,
        email: true,
        phone: true,
        members: {
          select: {
            teamId: true,
            isLeader: true,
            team: { select: { namaTim: true } },
          },
        },
        roles: { select: { role: { select: { name: true } } } },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    const members = this.mapMembers(user.members);
    const primaryMember = members.find((member) => member.isLeader) || members[0];
    const roleNames =
      user.roles
        ?.map((userRole) => userRole.role?.name)
        .filter((name): name is string => Boolean(name)) || [];
    const primaryRole = roleNames[0];
    return {
      id: user.id,
      nama: user.nama,
      username: user.username,
      email: user.email,
      phone: user.phone,
      members,
      ...(primaryMember
        ? {
            teamId: primaryMember.teamId,
            teamName: primaryMember.teamName ?? undefined,
          }
        : {}),
      roles: roleNames,
      ...(primaryRole ? { role: primaryRole } : {}),
    };
  }
}
