import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ConsentDto {
  @IsBoolean() granted: boolean;
}

export class SelfieDto {
  @IsString() @MaxLength(100) clientRef: string;
}

export class PunchDto {
  @IsIn(['gps', 'qr']) method: 'gps' | 'qr';
  @IsOptional() @IsLatitude() lat?: number;
  @IsOptional() @IsLongitude() lng?: number;
  /** Token read from the office QR screen (method = qr). */
  @IsOptional() @IsString() @MaxLength(100) qrToken?: string;
  /** Unique id made on the phone, so a re-sent punch is not counted twice. */
  @IsOptional() @IsString() @MaxLength(100) clientRef?: string;
}

export class SyncEventDto extends PunchDto {
  @IsIn(['in', 'out']) kind: 'in' | 'out';
  /** When the punch happened on the phone (it may have been offline). */
  @IsISO8601() at: string;
  @IsString() @MaxLength(100) declare clientRef: string;
}

export class SyncDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => SyncEventDto) events: SyncEventDto[];
}

export class AttendanceQuery {
  @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @IsOptional() @IsISO8601({ strict: true }) to?: string;
  @IsOptional() @IsUUID() employeeId?: string;
}

export class TrendQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(62) days?: number;
}

export class TeamQuery {
  @IsOptional() @IsISO8601({ strict: true }) date?: string;
}

export class ManualAttendanceDto {
  @IsUUID() employeeId: string;
  @IsIn(['in', 'out']) kind: 'in' | 'out';
  @IsISO8601() at: string;
}
