import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';

export class UpdateMasterKegiatanDto {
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
