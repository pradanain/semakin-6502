import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Req,
  Query,
  Param,
  Put,
  Delete,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES } from '@shared/constants/roles.constants';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { Roles } from '@shared/guards/roles.decorator';
import { RolesGuard } from '@shared/guards/roles.guard';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import { Request } from 'express';

import { AssignPenugasanBulkDto } from './dto/assign-penugasan-bulk.dto';
import { AssignPenugasanDto } from './dto/assign-penugasan.dto';
import { PenugasanService } from './penugasan.service';

type PenugasanFilter = Parameters<PenugasanService['findAll']>[2];

@ApiTags('penugasan')
@Controller('penugasan')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PenugasanController {
  constructor(private readonly penugasanService: PenugasanService) {}

  @Post()
  assign(@Body() body: AssignPenugasanDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.penugasanService.assign(body, u.userId, u.roles);
  }

  @Post('bulk')
  assignBulk(@Body() body: AssignPenugasanBulkDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.penugasanService.assignBulk(body, u.userId, u.roles);
  }

  @Get()
  findAll(
    @Req() req: Request,
    @Query('bulan') bulan?: string,
    @Query('tahun') tahun?: string,
    @Query('minggu') minggu?: string,
    @Query('creator') creator?: string,
    @Query('scope') scope?: string,
    @Query('teamId') teamId?: string,
    @Query('search') search?: string,
    @Query('withMeta') withMeta?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    const u = req.user as AuthRequestUser;
    const filter: PenugasanFilter = {};
    if (bulan) filter.bulan = bulan;
    if (tahun) filter.tahun = parseInt(tahun, 10);
    if (minggu) filter.minggu = parseInt(minggu, 10);
    if (teamId) filter.teamId = teamId;
    if (search?.trim()) filter.search = search.trim();
    const creatorId = scope === 'created' ? u.userId : creator;
    if (scope === 'mine') filter.pegawaiId = u.userId;
    if (scope === 'created') filter.excludePegawaiId = u.userId;
    if (scope === 'all' && !u.roles.includes(ROLES.ADMIN) && !u.roles.includes(ROLES.PIMPINAN)) {
      filter.excludePegawaiId = u.userId;
    }
    if (page !== undefined || limit !== undefined) {
      return this.penugasanService.findPage(
        u.roles,
        u.userId,
        filter,
        creatorId,
        page ? parseInt(page, 10) : undefined,
        limit ? parseInt(limit, 10) : undefined
      );
    }
    const wantsMeta = withMeta === 'true' || withMeta === '1';
    if (wantsMeta) {
      return this.penugasanService.listWithMeta(u.roles, u.userId, filter, creatorId);
    }
    return this.penugasanService.findAll(u.roles, u.userId, filter, creatorId);
  }

  @Get('minggu/all')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA)
  async getWeekAll(
    @Req() req: Request,
    @Query('minggu') minggu?: string,
    @Query('teamId') teamId?: string
  ) {
    if (!minggu) {
      throw new BadRequestException("query 'minggu' diperlukan");
    }
    const user = req.user as AuthRequestUser;
    return this.penugasanService.byWeekGrouped(minggu, teamId, user.roles, user.userId);
  }

  @Get(':id')
  detail(@Param('id') id: string, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.penugasanService.findOne(id, u.roles, u.userId);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: AssignPenugasanDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.penugasanService.update(id, body, u.userId, u.roles);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.penugasanService.remove(id, u.userId, u.roles);
  }
}
