import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class GeofenceDto {
  @IsLatitude() lat: number;
  @IsLongitude() lng: number;
  @IsInt() @Min(20) @Max(5000) radiusM: number;
}

export class CareersTextDto {
  @IsString() @MaxLength(2000) aboutAr: string;
  @IsString() @MaxLength(2000) aboutEn: string;
}

export class CompanySettingsDto {
  @IsOptional() @IsIn([26, 30]) dailyDivisor?: number;
  @IsOptional() @IsInt() @Min(1) @Max(12) hoursPerDay?: number;
  @IsOptional() @Matches(HHMM) workStart?: string;
  @IsOptional() @Matches(HHMM) workEnd?: string;
  @IsOptional() @IsInt() @Min(0) @Max(120) graceMinutes?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) weekendDays?: number[];
  @IsOptional() @IsBoolean() remoteWork?: boolean;
  @IsOptional() @ValidateNested() @Type(() => GeofenceDto) geofence?: GeofenceDto | null;
  @IsOptional() @IsBoolean() requireGeofence?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(30) casualLeaveDaysPerYear?: number;
  @IsOptional() @IsBoolean() overtimeFromAttendance?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(240) overtimeMinMinutes?: number;
  @IsOptional() @Matches(HHMM) nightStart?: string;
  @IsOptional() @Matches(HHMM) nightEnd?: string;
  @IsOptional() @IsBoolean() deductAbsence?: boolean;
  @IsOptional() @IsBoolean() leaveHrApproval?: boolean;
  @IsOptional() @ValidateNested() @Type(() => CareersTextDto) careers?: CareersTextDto;
}

export class UpdateCompanyDto {
  @IsOptional() @IsString() @Length(2, 200) name?: string;
  @IsOptional() @IsString() @MaxLength(200) nameEn?: string;
  @IsOptional() @IsString() @MaxLength(50) commercialRegister?: string;
  @IsOptional() @IsString() @MaxLength(50) taxCardNumber?: string;
  @IsOptional() @IsString() @MaxLength(50) insuranceNumber?: string;
  /** Address of the public careers page; null turns the page off. */
  @IsOptional() @Matches(/^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/, { message: 'slug must be 3–40 lowercase letters, digits or dashes' }) slug?: string | null;
  @IsOptional() @ValidateNested() @Type(() => CompanySettingsDto) settings?: CompanySettingsDto;
}

export class CreateDepartmentDto {
  @IsString() @Length(1, 120) name: string;
}
