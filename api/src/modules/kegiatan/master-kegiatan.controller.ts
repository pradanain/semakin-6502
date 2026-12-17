import { Controller, Post, Get, Put, Delete, Param, Body, UseGuards, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES } from '@shared/constants/roles.constants';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { Roles } from '@shared/guards/roles.decorator';
import { RolesGuard } from '@shared/guards/roles.guard';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import { Request } from 'express';

import { CreateMasterKegiatanDto } from './dto/create-master-kegiatan.dto';
import { UpdateMasterKegiatanDto } from './dto/update-master-kegiatan.dto';
import { MasterKegiatanService } from './master-kegiatan.service';

@ApiTags('master-kegiatan')
@Controller('master-kegiatan')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MasterKegiatanController {
  constructor(private readonly masterService: MasterKegiatanService) {}

  @Post()
  @Roles(ROLES.ADMIN, ROLES.KETUA)
  create(@Body() body: CreateMasterKegiatanDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.masterService.create(body, u.userId, u.roles);
  }

  @Get()
  @Roles(ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN)
  findAll(@Req() req: Request) {
    const { page, limit, team, search, tambahan } = req.query;
    const u = req.user as AuthRequestUser;
    return this.masterService.findAll(
      {
        page: page ? parseInt(page as string, 10) : undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
        teamId: team as string | undefined,
        search: search as string | undefined,
        forTambahan:
          (typeof tambahan === 'string' && tambahan.toLowerCase() === 'true') ||
          req.headers['x-for-tambahan'] === '1',
      },
      u.userId,
      u.roles
    );
  }

  @Put(':id')
  @Roles(ROLES.ADMIN, ROLES.KETUA)
  update(@Param('id') id: string, @Body() body: UpdateMasterKegiatanDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.masterService.update(id, body, u.userId, u.roles);
  }

  @Delete(':id')
  @Roles(ROLES.ADMIN, ROLES.KETUA)
  remove(@Param('id') id: string, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.masterService.remove(id, u.userId, u.roles);
  }
}
