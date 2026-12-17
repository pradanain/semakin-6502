import { PrismaService } from '@core/database/prisma.service';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { normalizeRoles } from '@shared/constants/roles';
import { Role, ROLES } from '@shared/constants/roles.constants';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';

type JwtPayload = {
  sub?: unknown;
  tokenVersion?: unknown;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService
  ) {
    const secret = config.get<string>('JWT_SECRET');
    if (!secret) throw new Error('JWT_SECRET is required');

    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: Request) => req?.cookies?.token,
      ]),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthRequestUser> {
    if (typeof payload.sub !== 'string' || !Number.isInteger(payload.tokenVersion)) {
      throw new UnauthorizedException('Invalid session');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        tokenVersion: true,
        roles: { select: { role: { select: { name: true } } } },
        members: {
          where: { isLeader: true },
          select: { id: true },
          take: 1,
        },
      },
    });

    if (!user || user.tokenVersion !== payload.tokenVersion) {
      throw new UnauthorizedException('Session revoked');
    }

    const roles: Role[] = normalizeRoles(
      user.roles.map((userRole) => userRole.role.name),
      { skipInvalid: true }
    );
    if (user.members.length > 0 && !roles.includes(ROLES.KETUA)) roles.push(ROLES.KETUA);

    return {
      userId: payload.sub,
      roles,
    };
  }
}
