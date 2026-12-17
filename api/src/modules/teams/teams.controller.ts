import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES } from '@shared/constants/roles.constants';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { Roles } from '@shared/guards/roles.decorator';
import { RolesGuard } from '@shared/guards/roles.guard';
import { AuthRequestUser } from '@shared/interfaces/auth-request-user.interface';
import { Request } from 'express';

import { AddMemberDto } from './dto/add-member.dto';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { TeamsService } from './teams.service';

@ApiTags('teams')
@Controller('teams')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TeamsController {
  constructor(private teamsService: TeamsService) {}

  @Get()
  findAll(@Req() req: Request) {
    const user = req.user as AuthRequestUser;
    if (user.roles.includes(ROLES.ADMIN)) {
      return this.teamsService.findAll();
    }
    return this.teamsService.findByLeader(user.userId);
  }

  @Get('all')
  findAllPublic() {
    return this.teamsService.findAllPublic();
  }

  @Get('member')
  findMemberTeams(@Req() req: Request) {
    const user = req.user as AuthRequestUser;
    return this.teamsService.findByMember(user.userId);
  }

  @Get(':id')
  @Roles(ROLES.ADMIN)
  findOne(@Param('id') id: string) {
    return this.teamsService.findOne(id);
  }

  @Post()
  @Roles(ROLES.ADMIN)
  create(@Body() body: CreateTeamDto) {
    return this.teamsService.create(body);
  }

  @Put(':id')
  @Roles(ROLES.ADMIN)
  update(@Param('id') id: string, @Body() body: UpdateTeamDto) {
    return this.teamsService.update(id, body);
  }

  @Delete(':id')
  @Roles(ROLES.ADMIN)
  remove(@Param('id') id: string) {
    return this.teamsService.remove(id);
  }

  @Post(':id/members')
  @Roles(ROLES.ADMIN)
  addMember(@Param('id') teamId: string, @Body() member: AddMemberDto) {
    return this.teamsService.addMember(teamId, member);
  }
}
