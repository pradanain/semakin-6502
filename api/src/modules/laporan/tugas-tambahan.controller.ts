import { PrismaService } from '@core/database/prisma.service';
import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Req,
  Param,
  Query,
  Put,
  Delete,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES } from '@shared/constants/roles.constants';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { Roles } from '@shared/guards/roles.decorator';
import { RolesGuard } from '@shared/guards/roles.guard';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import { Request } from 'express';

import { AddTambahanDto } from './dto/add-tambahan.dto';
import { SubmitTambahanLaporanDto } from './dto/submit-tambahan-laporan.dto';
import { UpdateTambahanDto } from './dto/update-tambahan.dto';
import { TambahanService } from './tugas-tambahan.service';

@ApiTags('tugas-tambahan')
@Controller('tugas-tambahan')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TambahanController {
  constructor(
    private readonly tambahanService: TambahanService,
    private prisma: PrismaService
  ) {}

  @Post()
  @Roles(ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA)
  add(@Body() body: AddTambahanDto, @Req() req: Request) {
    const userId = (req.user as AuthRequestUser).userId;
    return this.tambahanService.add({ ...body, userId });
  }

  @Get()
  getByUser(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('bulan') bulan?: string,
    @Query('tahun') tahun?: string,
    @Query('minggu') minggu?: string,
    @Query('search') search?: string
  ) {
    const userId = (req.user as AuthRequestUser).userId;
    if (page !== undefined || limit !== undefined) {
      return this.tambahanService.getAllPage(
        {
          userId,
          bulan: bulan ? parseInt(bulan, 10) : undefined,
          tahun: tahun ? parseInt(tahun, 10) : undefined,
          minggu: minggu ? parseInt(minggu, 10) : undefined,
          search: search?.trim() || undefined,
        },
        page ? parseInt(page, 10) : undefined,
        limit ? parseInt(limit, 10) : undefined
      );
    }
    return this.tambahanService.getByUser(userId);
  }

  @Get('all')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async getAll(
    @Query('teamId') teamId: string | undefined,
    @Query('userId') userId: string | undefined,
    @Query('page') page: string | undefined,
    @Query('limit') limit: string | undefined,
    @Query('bulan') bulan: string | undefined,
    @Query('tahun') tahun: string | undefined,
    @Query('minggu') minggu: string | undefined,
    @Query('search') search: string | undefined,
    @Req() req: Request
  ) {
    const { roles, userId: requesterId } = req.user as AuthRequestUser;
    const isManagement = roles.includes(ROLES.ADMIN) || roles.includes(ROLES.PIMPINAN);
    const periodFilter = {
      bulan: bulan ? parseInt(bulan, 10) : undefined,
      tahun: tahun ? parseInt(tahun, 10) : undefined,
      minggu: minggu ? parseInt(minggu, 10) : undefined,
      search: search?.trim() || undefined,
    };
    const getScoped = (scope: { teamId?: string; teamIds?: string[]; userId?: string }) =>
      page !== undefined || limit !== undefined
        ? this.tambahanService.getAllPage(
            { ...scope, ...periodFilter },
            page ? parseInt(page, 10) : undefined,
            limit ? parseInt(limit, 10) : undefined
          )
        : this.tambahanService.getAll({ ...scope, ...periodFilter });
    if (isManagement) return getScoped({ teamId, userId });

    if (teamId) {
      const leader = await this.prisma.member.findFirst({
        where: { teamId, userId: requesterId, isLeader: true },
        select: { teamId: true },
      });
      if (!leader) throw new ForbiddenException('bukan ketua tim');
      return getScoped({ teamId, userId });
    }

    const leaderships = await this.prisma.member.findMany({
      where: { userId: requesterId, isLeader: true },
      select: { teamId: true },
    });
    if (leaderships.length === 0) throw new ForbiddenException('bukan ketua tim');
    return getScoped({
      teamIds: leaderships.map((membership) => membership.teamId),
      userId,
    });
  }

  @Post(':id/laporan')
  addLaporan(@Param('id') id: string, @Body() body: SubmitTambahanLaporanDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.tambahanService.addLaporan(id, body, u.userId, u.roles);
  }

  @Get(':id')
  detail(@Param('id') id: string, @Req() req: Request) {
    const { userId, roles } = req.user as AuthRequestUser;
    return this.tambahanService.getOne(id, userId, roles);
  }

  @Put(':id')
  @Roles(ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA)
  update(@Param('id') id: string, @Body() body: UpdateTambahanDto, @Req() req: Request) {
    const userId = (req.user as AuthRequestUser).userId;
    return this.tambahanService.update(id, body, userId);
  }

  @Delete(':id')
  @Roles(ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA)
  remove(@Param('id') id: string, @Req() req: Request) {
    const userId = (req.user as AuthRequestUser).userId;
    return this.tambahanService.remove(id, userId);
  }
}
