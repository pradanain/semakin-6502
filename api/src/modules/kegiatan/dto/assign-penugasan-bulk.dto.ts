import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsString, IsArray, ArrayNotEmpty, IsOptional, Min, Max } from 'class-validator';

export class AssignPenugasanBulkDto {
  @ApiProperty()
  @IsString()
  kegiatanId!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  pegawaiIds!: string[];

  @ApiProperty()
  @IsInt()
  minggu!: number;

  @ApiProperty()
  @IsInt()
  bulan!: number;

  @ApiProperty()
  @IsInt()
  tahun!: number;

  @ApiProperty({ required: false })
  @IsString()
  deskripsi?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;

  @ApiPropertyOptional({ description: 'Catatan progres penugasan' })
  @IsOptional()
  @IsString()
  progressNote?: string;
}
