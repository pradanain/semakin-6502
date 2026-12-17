import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import STATUS, { Status } from '@shared/constants/status.constants';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class SubmitLaporanRangeDto {
  @ApiProperty({ enum: ['weekly', 'extra'] })
  @IsIn(['weekly', 'extra'])
  assignmentType!: 'weekly' | 'extra';

  @ApiProperty({ enum: ['single', 'range'] })
  @IsIn(['single', 'range'])
  dateMode!: 'single' | 'range';

  @ApiPropertyOptional({ description: 'Required when dateMode is single' })
  @ValidateIf((o) => o.dateMode === 'single')
  @IsDateString()
  date?: string;

  @ApiPropertyOptional({ description: 'Required when dateMode is range' })
  @ValidateIf((o) => o.dateMode === 'range')
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'Required when dateMode is range' })
  @ValidateIf((o) => o.dateMode === 'range')
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Required when assignmentType is weekly' })
  @ValidateIf((o) => o.assignmentType === 'weekly')
  @IsString()
  penugasanId?: string;

  @ApiPropertyOptional({ description: 'Required when assignmentType is extra' })
  @ValidateIf((o) => o.assignmentType === 'extra')
  @IsString()
  tambahanId?: string;

  @ApiProperty()
  @IsString()
  status!: Status;

  @ApiProperty()
  @IsString()
  deskripsi!: string;

  @ApiProperty()
  @IsString()
  capaianKegiatan!: string;

  @ApiPropertyOptional({ required: false })
  @Transform(({ value }) => (value === null || value === '' ? undefined : value))
  @ValidateIf((o) => o.status === STATUS.SELESAI_DIKERJAKAN)
  @IsString()
  buktiLink?: string;

  @ApiPropertyOptional({ required: false })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === '' ? undefined : value))
  @IsString()
  catatan?: string;

  @ApiPropertyOptional({ required: false })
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
