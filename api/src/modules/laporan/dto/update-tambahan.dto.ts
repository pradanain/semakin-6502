import { ApiProperty } from '@nestjs/swagger';
import STATUS, { Status } from '@shared/constants/status.constants';
import { Transform } from 'class-transformer';
import { IsDateString, IsOptional, IsString, ValidateIf, IsInt, Min, Max } from 'class-validator';

export class UpdateTambahanDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  kegiatanId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsDateString()
  tanggal?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  status?: Status;

  @ApiProperty({ required: false })
  @Transform(({ value }) => (value === '' ? undefined : value))
  @ValidateIf((o) => o.status === STATUS.SELESAI_DIKERJAKAN)
  @IsString()
  buktiLink?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsString()
  deskripsi?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsString()
  capaianKegiatan?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsDateString()
  tanggalSelesai?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsDateString()
  tanggalSelesaiAkhir?: string;

  @ApiProperty({ required: false, minimum: 0, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === undefined ? undefined : String(value)))
  @IsString()
  progressNote?: string;
}
