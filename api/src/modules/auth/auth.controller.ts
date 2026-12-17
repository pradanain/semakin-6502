import { Controller, Post, Body, Res, Get, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import crypto from 'crypto';
import { Request, Response } from 'express';

import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private configService: ConfigService
  ) {}

  private cookieOptions() {
    const domain = this.configService.get<string>('COOKIE_DOMAIN');
    const configuredSameSite = this.configService.get<string>('COOKIE_SAMESITE')?.toLowerCase();
    const sameSite =
      configuredSameSite === 'strict' || configuredSameSite === 'none' ? configuredSameSite : 'lax';

    return {
      httpOnly: true,
      path: '/',
      sameSite,
      secure: this.configService.get<string>('NODE_ENV') === 'production',
      ...(domain ? { domain } : {}),
    } as const;
  }

  @Post('login')
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(body.identifier, body.password, body.remember);
    const maxAge = body.remember ? 30 * 24 * 60 * 60 * 1000 : undefined;
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const cookieOptions = this.cookieOptions();

    res.cookie('token', result.access_token, {
      ...cookieOptions,
      ...(maxAge ? { maxAge } : {}),
    });

    res.cookie('csrf_token', csrfToken, {
      ...cookieOptions,
      httpOnly: false,
      ...(maxAge ? { maxAge } : {}),
    });
    return { user: { ...result.user, roles: result.user.roles ?? [] } };
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    const cookieOptions = this.cookieOptions();
    res.clearCookie('token', cookieOptions);
    res.clearCookie('csrf_token', { ...cookieOptions, httpOnly: false });
    return { message: 'Logged out' };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@Req() req: Request) {
    const { userId } = req.user as AuthRequestUser;
    const user = await this.authService.me(userId);
    return { user: { ...user, roles: user.roles ?? [] } };
  }
}
