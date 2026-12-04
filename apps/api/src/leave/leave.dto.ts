import { IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

export const LEAVE_TYPES = ['annual', 'casual', 'sick', 'unpaid', 'maternity', 'hajj', 'exam', 'other'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export class CreateLeaveDto {
  @IsIn(LEAVE_TYPES) type: LeaveType;
  @IsISO8601({ strict: true }) startDate: string;
  @IsISO8601({ strict: true }) endDate: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  /** HR can file a request for another employee. */
  @IsOptional() @IsUUID() employeeId?: string;
}

export class DecideLeaveDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class LeaveQuery {
  @IsOptional() @IsIn(['pending', 'approved', 'rejected', 'cancelled']) status?: string;
  @IsOptional() @IsUUID() employeeId?: string;
  /** Requests that overlap this range (YYYY-MM-DD). */
  @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @IsOptional() @IsISO8601({ strict: true }) to?: string;
}

export class BalanceQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year?: number;
}
