import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  UseGuards,
  Req,
  Param,
  Put,
  Delete,
  Res,
  BadRequestException,
} from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { ROLES } from '@shared/constants/roles.constants';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { Roles } from '@shared/guards/roles.decorator';
import { RolesGuard } from '@shared/guards/roles.guard';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import { Request, Response } from 'express';

import { SubmitLaporanRangeDto } from './dto/submit-laporan-range.dto';
import { SubmitLaporanDto } from './dto/submit-laporan.dto';
import { UpdateLaporanDto } from './dto/update-laporan.dto';
import { LaporanService } from './laporan.service';

@ApiTags('laporan-harian')
@Controller('laporan-harian')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LaporanController {
  constructor(private readonly laporanService: LaporanService) {}

  private assertValidDate(input?: string) {
    if (!input) throw new BadRequestException("query 'tanggal' diperlukan");
    const parsed = new Date(input);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('tanggal tidak valid');
    }
    return parsed;
  }

  @Get('all')
  @Roles(ROLES.ADMIN, ROLES.PIMPINAN)
  @ApiQuery({ name: 'skip', required: false, type: Number })
  @ApiQuery({ name: 'take', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Alias take' })
  @ApiQuery({ name: 'teamId', required: false, type: String })
  @ApiQuery({ name: 'bulan', required: false, type: String })
  @ApiQuery({ name: 'minggu', required: false, type: String })
  @ApiQuery({ name: 'tahun', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  getAll(
    @Query('skip') skip?: string,
    @Query('take') take?: string,
    @Query('limit') limit?: string,
    @Query('teamId') teamId?: string,
    @Query('bulan') bulan?: string,
    @Query('minggu') minggu?: string,
    @Query('tahun') tahun?: string,
    @Query('page') page?: string,
    @Query('search') search?: string
  ) {
    const s = skip ? parseInt(skip, 10) : undefined;
    const tRaw = take ?? limit;
    const t = tRaw ? parseInt(tRaw, 10) : undefined;
    const filters = { teamId, bulan, minggu, tahun, search: search?.trim() || undefined };
    if (page !== undefined) {
      return this.laporanService.getAllPage(parseInt(page, 10), t, filters);
    }
    return this.laporanService.getAll(s, t, filters);
  }

  @Post()
  submit(@Body() body: SubmitLaporanDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.laporanService.submit(body, u.userId, u.roles);
  }

  @Post('batch')
  submitBatch(@Body() body: SubmitLaporanRangeDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.laporanService.submitBatch(body, u.userId, u.roles);
  }

  @Get()
  getByTanggal(@Query('tanggal') tanggal: string, @Req() req: Request) {
    this.assertValidDate(tanggal);
    const requester = req.user as AuthRequestUser;
    return this.laporanService.getByTanggal(tanggal, requester);
  }

  @Get('penugasan/:id')
  getByPenugasan(@Param('id') id: string, @Req() req: Request) {
    const requester = req.user as AuthRequestUser;
    return this.laporanService.getByPenugasan(id, requester);
  }

  @Get('tambahan/:id')
  getByTambahan(@Param('id') id: string, @Req() req: Request) {
    const requester = req.user as AuthRequestUser;
    return this.laporanService.getByTambahan(id, requester);
  }

  @Get('mine')
  myReports(@Req() req: Request) {
    const requester = req.user as AuthRequestUser;
    return this.laporanService.getByUser(requester.userId, requester);
  }

  @Get('mine/filter')
  myReportsFiltered(
    @Req() req: Request,
    @Query('bulan') bulan?: string,
    @Query('minggu') minggu?: string,
    @Query('tambahan') tambahan?: string
  ) {
    const userId = (req.user as AuthRequestUser).userId;
    const week = minggu ? parseInt(minggu, 10) : undefined;
    return this.laporanService.getByMonthWeek(userId, bulan, week, tambahan === 'true');
  }

  @Get('mine/export')
  async export(
    @Req() req: Request,
    @Res() res: Response,
    @Query('format') format = 'xlsx',
    @Query('bulan') bulan?: string,
    @Query('minggu') minggu?: string,
    @Query('tambahan') tambahan?: string,
    @Query('tanggal') tanggal?: string
  ) {
    const userId = (req.user as AuthRequestUser).userId;
    const requester = req.user as AuthRequestUser;
    const week = minggu ? parseInt(minggu, 10) : undefined;
    if (tanggal) this.assertValidDate(tanggal);
    const { buffer, fileName } = await this.laporanService.export(
      userId,
      format,
      bulan,
      week,
      tambahan === 'true',
      tanggal,
      requester
    );

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
    res.send(buffer);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: UpdateLaporanDto, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.laporanService.update(id, body, u.userId, u.roles);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: Request) {
    const u = req.user as AuthRequestUser;
    return this.laporanService.remove(id, u.userId, u.roles);
  }
}
