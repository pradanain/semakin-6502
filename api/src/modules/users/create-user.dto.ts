import { ApiProperty } from '@nestjs/swagger';
import { VALID_ROLES } from '@shared/constants/roles';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class UserMembershipDto {
  @ApiProperty()
  @IsString()
  teamId!: string;

  @ApiProperty({ required: false, default: false })
  @IsOptional()
  @IsBoolean()
  isLeader?: boolean;
}

export class CreateUserDto {
  @ApiProperty()
  @IsString()
  nama!: string;

  @ApiProperty()
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsString()
  username!: string;

  @ApiProperty()
  @IsString()
  @MinLength(6)
  password!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  @IsIn(VALID_ROLES, { each: true })
  roles!: string[];

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ required: false, type: () => [UserMembershipDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UserMembershipDto)
  @ArrayUnique((membership: UserMembershipDto) => membership.teamId)
  memberships?: UserMembershipDto[];
}
