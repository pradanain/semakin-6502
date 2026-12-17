import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { STATUS } from '@shared/constants/status.constants';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpdateLaporanDto {
  @ApiProperty()
  @IsDateString()
  tanggal!: string;

  @ApiProperty()
  @IsString()
  status!: string;

  @ApiProperty()
  @IsString()
  deskripsi!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  capaianKegiatan?: string;

  @ApiProperty({ required: false })
  @Transform(({ value }) => (value === null || value === '' ? undefined : value))
  @ValidateIf((o) => o.status === STATUS.SELESAI_DIKERJAKAN)
  @IsString()
  buktiLink?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? undefined : value))
  @IsString()
  catatan?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  pegawaiId?: string;

  @ApiPropertyOptional({ description: 'Set true to mark the assignment as completed' })
  @IsOptional()
  @IsBoolean()
  markPenugasanSelesai?: boolean;

  @ApiPropertyOptional({ description: 'Set true to mark the additional task as completed' })
  @IsOptional()
  @IsBoolean()
  markTambahanSelesai?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (value === null || value === undefined ? undefined : String(value)))
  @IsString()
  progressNote?: string;
}
