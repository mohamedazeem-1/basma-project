import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ShiftShapeDto {
  @Matches(HHMM, { message: 'startTime must be HH:mm' }) startTime: string;
  @Matches(HHMM, { message: 'endTime must be HH:mm' }) endTime: string;
  @IsInt() @Min(0) @Max(240) breakMinutes: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) workDays: number[];
}

export class CreateShiftDto extends ShiftShapeDto {
  @IsString() @Length(1, 80) name: string;
  @IsInt() @Min(0) @Max(120) graceMinutes: number;
}

export class UpdateShiftDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @Matches(HHMM) startTime?: string;
  @IsOptional() @Matches(HHMM) endTime?: string;
  @IsOptional() @IsInt() @Min(0) @Max(240) breakMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(120) graceMinutes?: number;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) workDays?: number[];
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class RotaQuery {
  @IsISO8601({ strict: true }) from: string;
  @IsISO8601({ strict: true }) to: string;
}

export class RotaCellDto {
  @IsUUID() employeeId: string;
  @IsISO8601({ strict: true }) date: string;
  /** A shift for that day. Leave out with off=false to go back to the employee's usual shift. */
  @IsOptional() @IsUUID() shiftId?: string;
  /** A day off that day. */
  @IsOptional() @IsBoolean() off?: boolean;
}

export class SaveRotaDto {
  @IsArray() @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => RotaCellDto) cells: RotaCellDto[];
}

export class HolidayDto {
  @IsISO8601({ strict: true }) date: string;
  @IsString() @Length(1, 120) nameAr: string;
  @IsString() @Length(1, 120) nameEn: string;
  @IsOptional() @IsBoolean() tentative?: boolean;
}

export class UpdateHolidayDto {
  @IsOptional() @IsISO8601({ strict: true }) date?: string;
  @IsOptional() @IsString() @Length(1, 120) nameAr?: string;
  @IsOptional() @IsString() @Length(1, 120) nameEn?: string;
  @IsOptional() @IsBoolean() tentative?: boolean;
}

export class YearQuery {
  @Type(() => Number) @IsInt() @Min(2020) @Max(2100) year: number;
}
