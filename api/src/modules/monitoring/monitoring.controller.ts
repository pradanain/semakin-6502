import { BadRequestException, Controller, Get, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES } from '@shared/constants/roles.constants';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { Roles } from '@shared/guards/roles.decorator';
import { RolesGuard } from '@shared/guards/roles.guard';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import { Request } from 'express';

import { MonitoringService } from './monitoring.service';
import { MonitoringAccessService } from './services/monitoring-access.service';

@ApiTags('monitoring')
@Controller('monitoring')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MonitoringController {
  constructor(
    private readonly monitoringService: MonitoringService,
    private readonly access: MonitoringAccessService
  ) {}

  private shouldBypassCache(refresh?: string) {
    return typeof refresh === 'string' && refresh.trim().length > 0;
  }

  private resolveTeamScope(req: Request, teamId?: string) {
    const user = req.user as AuthRequestUser;
    return this.access.resolveTeamScope({
      roles: user.roles,
      currentUserId: user.userId,
      teamId,
    });
  }

  @Get('last-update')
  async lastUpdate() {
    const date = await this.monitoringService.lastUpdate();
    return {
      lastUpdate: date ? date.toISOString() : null,
      fetchedAt: new Date().toISOString(),
    };
  }

  @Get('harian')
  async harian(
    @Query('tanggal') tanggal?: string,
    @Req() req?: Request,
    @Query('teamId') teamId?: string,
    @Query('userId') userId?: string,
    @Query('__refresh') refresh?: string
  ) {
    if (!tanggal) {
      throw new BadRequestException("query 'tanggal' diperlukan");
    }
    const user = req?.user as AuthRequestUser;
    const roles = user?.roles ?? [];
    const resolvedUserId = user
      ? await this.access.resolveUserScope({
          roles,
          currentUserId: user.userId,
          teamId,
          requestedUserId: userId,
        })
      : userId;

    return this.monitoringService.harian(
      tanggal,
      teamId,
      resolvedUserId,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('harian/all')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async harianAll(
    @Query('tanggal') tanggal?: string,
    @Query('teamId') teamId?: string,
    @Req() req?: Request,
    @Query('__refresh') refresh?: string
  ) {
    if (!tanggal) {
      throw new BadRequestException("query 'tanggal' diperlukan");
    }
    const scopedTeamId = await this.resolveTeamScope(req!, teamId);
    return this.monitoringService.harianAll(tanggal, scopedTeamId, this.shouldBypassCache(refresh));
  }

  @Get('harian/bulan')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async harianBulan(
    @Query('tanggal') tanggal?: string,
    @Query('teamId') teamId?: string,
    @Req() req?: Request,
    @Query('__refresh') refresh?: string
  ) {
    if (!tanggal) {
      throw new BadRequestException("query 'tanggal' diperlukan");
    }
    const scopedTeamId = await this.resolveTeamScope(req!, teamId);
    return this.monitoringService.harianBulan(
      tanggal,
      scopedTeamId,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('mingguan')
  async mingguan(
    @Query('minggu') minggu?: string,
    @Req() req?: Request,
    @Query('teamId') teamId?: string,
    @Query('userId') userId?: string,
    @Query('__refresh') refresh?: string
  ) {
    if (!minggu) {
      throw new BadRequestException("query 'minggu' diperlukan");
    }
    const user = req?.user as AuthRequestUser;
    const roles = user?.roles ?? [];
    const resolvedUserId = user
      ? await this.access.resolveUserScope({
          roles,
          currentUserId: user.userId,
          teamId,
          requestedUserId: userId,
        })
      : userId;

    return this.monitoringService.mingguan(
      minggu,
      teamId,
      resolvedUserId,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('mingguan/all')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async mingguanAll(
    @Query('minggu') minggu?: string,
    @Query('teamId') teamId?: string,
    @Req() req?: Request,
    @Query('__refresh') refresh?: string
  ) {
    if (!minggu) {
      throw new BadRequestException("query 'minggu' diperlukan");
    }
    const scopedTeamId = await this.resolveTeamScope(req!, teamId);
    return this.monitoringService.mingguanAll(
      minggu,
      scopedTeamId,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('penugasan/minggu')
  async penugasanMinggu(
    @Query('minggu') minggu?: string,
    @Req() req?: Request,
    @Query('teamId') teamId?: string,
    @Query('userId') userId?: string,
    @Query('__refresh') refresh?: string
  ) {
    if (!minggu) {
      throw new BadRequestException("query 'minggu' diperlukan");
    }
    const user = req?.user as AuthRequestUser;
    const roles = user?.roles ?? [];
    const resolvedUserId = user
      ? await this.access.resolveUserScope({
          roles,
          currentUserId: user.userId,
          teamId,
          requestedUserId: userId,
        })
      : userId;

    return this.monitoringService.penugasanMinggu(
      minggu,
      teamId,
      resolvedUserId,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('mingguan/bulan')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async mingguanBulan(
    @Query('tanggal') tanggal?: string,
    @Query('teamId') teamId?: string,
    @Req() req?: Request,
    @Query('__refresh') refresh?: string
  ) {
    if (!tanggal) {
      throw new BadRequestException("query 'tanggal' diperlukan");
    }
    const scopedTeamId = await this.resolveTeamScope(req!, teamId);
    return this.monitoringService.mingguanBulan(
      tanggal,
      scopedTeamId,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('bulanan')
  async bulanan(
    @Query('year') year?: string,
    @Req() req?: Request,
    @Query('teamId') teamId?: string,
    @Query('userId') userId?: string,
    @Query('__refresh') refresh?: string
  ) {
    if (!year) {
      throw new BadRequestException("query 'year' diperlukan");
    }
    const user = req?.user as AuthRequestUser;
    const roles = user?.roles ?? [];
    const resolvedUserId = user
      ? await this.access.resolveUserScope({
          roles,
          currentUserId: user.userId,
          teamId,
          requestedUserId: userId,
        })
      : userId;

    return this.monitoringService.bulanan(
      year,
      teamId,
      resolvedUserId,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('bulanan/all')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async bulananAll(
    @Query('year') year?: string,
    @Query('teamId') teamId?: string,
    @Query('bulan') bulan?: string,
    @Req() req?: Request,
    @Query('__refresh') refresh?: string
  ) {
    if (!year) {
      throw new BadRequestException("query 'year' diperlukan");
    }
    const scopedTeamId = await this.resolveTeamScope(req!, teamId);
    return this.monitoringService.bulananAll(
      year,
      scopedTeamId,
      bulan,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('bulanan/matrix')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async bulananMatrix(
    @Query('year') year?: string,
    @Query('teamId') teamId?: string,
    @Req() req?: Request,
    @Query('__refresh') refresh?: string
  ) {
    if (!year) {
      throw new BadRequestException("query 'year' diperlukan");
    }
    const scopedTeamId = await this.resolveTeamScope(req!, teamId);
    return this.monitoringService.bulananMatrix(
      year,
      scopedTeamId,
      this.shouldBypassCache(refresh)
    );
  }

  @Get('laporan/terlambat')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async laporanTerlambat(
    @Query('teamId') teamId?: string,
    @Req() req?: Request,
    @Query('__refresh') refresh?: string
  ) {
    const scopedTeamId = await this.resolveTeamScope(req!, teamId);
    return this.monitoringService.laporanTerlambat(scopedTeamId, this.shouldBypassCache(refresh));
  }

  @Get('holidays')
  async holidays() {
    return this.monitoringService.getHolidays();
  }
}
