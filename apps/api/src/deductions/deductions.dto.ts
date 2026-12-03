import { IsBoolean, IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';

const MONEY = { maxDecimalPlaces: 2 };
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;

export class CreateLoanDto {
  @IsUUID() employeeId: string;
  /** An advance is taken back in one go. */
  @IsIn(['loan', 'advance']) kind: 'loan' | 'advance';
  @IsNumber(MONEY) @Min(1) @Max(10_000_000) amount: number;
  /** Number of monthly instalments (a loan only). */
  @IsOptional() @IsInt() @Min(1) @Max(120) installments?: number;
  @Matches(PERIOD, { message: 'startPeriod must be YYYY-MM' }) startPeriod: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class CreatePenaltyDto {
  @IsUUID() employeeId: string;
  @IsISO8601({ strict: true }) incidentDate: string;
  /** Payroll month that takes it; defaults to the incident's month. */
  @IsOptional() @Matches(PERIOD, { message: 'period must be YYYY-MM' }) period?: string;
  @IsString() @Length(3, 500) reason: string;
  /** Days of wage (half days allowed), or a fixed amount: exactly one. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0.5) @Max(30) days?: number;
  @IsOptional() @IsNumber(MONEY) @Min(1) amount?: number;
  @IsBoolean() investigated: boolean;
}

export class DeductionsQuery {
  @IsOptional() @IsUUID() employeeId?: string;
  @IsOptional() @Matches(PERIOD, { message: 'period must be YYYY-MM' }) period?: string;
}
