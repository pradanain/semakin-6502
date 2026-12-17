import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';

export class CreateMasterKegiatanDto {
  @ApiProperty()
  @IsString()
  teamId!: string;

  @ApiProperty()
  @IsString()
  namaKegiatan!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  deskripsi?: string;
}
