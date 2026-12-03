import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const MONEY = { maxDecimalPlaces: 2 };
const HOURS = { maxDecimalPlaces: 2 };

/** One-off items for one employee in one month. */
export class PayrollAdjustmentDto {
  @IsUUID() employeeId: string;
  @IsOptional() @IsNumber(HOURS) @Min(0) @Max(200) overtimeDayHours?: number;
  @IsOptional() @IsNumber(HOURS) @Min(0) @Max(200) overtimeNightHours?: number;
  @IsOptional() @IsNumber(HOURS) @Min(0) @Max(200) overtimeRestDayHours?: number;
  /** Taxable bonus / commission for the month. */
  @IsOptional() @IsNumber(MONEY) @Min(0) bonus?: number;
  /** Advances, loans, penalties deducted after tax. */
  @IsOptional() @IsNumber(MONEY) @Min(0) otherDeductions?: number;
}

export class CreatePayrollRunDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'period must be YYYY-MM' }) period: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5000) @ValidateNested({ each: true }) @Type(() => PayrollAdjustmentDto) adjustments?: PayrollAdjustmentDto[];
}

export class TaxFileQuery {
  @Type(() => Number) @IsInt() @Min(2024) @Max(2100) year: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(4) quarter: number;
}

export class SettlementDto {
  @IsISO8601({ strict: true }) lastDay: string;
  @IsIn(['resignation', 'fixed_term_ended', 'economic', 'court_dismissal', 'retirement', 'death_or_disability'])
  terminationType: 'resignation' | 'fixed_term_ended' | 'economic' | 'court_dismissal' | 'retirement' | 'death_or_disability';
  /** Defaults to the day of the month of lastDay. */
  @IsOptional() @IsNumber(HOURS) @Min(0) @Max(31) finalMonthDaysWorked?: number;
  /** Defaults to the remaining annual leave balance. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(365) unusedLeaveDays?: number;
  @IsOptional() @IsNumber(MONEY) @Min(0) outstandingAdvances?: number;
}
