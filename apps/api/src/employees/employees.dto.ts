import { OmitType, PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const MONEY = { maxDecimalPlaces: 2 };

export class EmployeeLoginDto {
  @IsEmail() @MaxLength(254) email: string;
  /** Initial password; the employee should change it after the first sign-in. */
  @IsString() @MinLength(10) @MaxLength(200) password: string;
  @IsOptional() @IsIn(['hr', 'accountant', 'manager', 'employee']) role?: 'hr' | 'accountant' | 'manager' | 'employee';
}

/** Changes to an existing sign-in. Turning two-factor off is for someone who lost their phone. */
export class UpdateLoginDto {
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsIn(['hr', 'accountant', 'manager', 'employee']) role?: 'hr' | 'accountant' | 'manager' | 'employee';
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsBoolean() twoFactorOff?: boolean;
}

export class LoginPasswordDto {
  @IsString() @MinLength(10) @MaxLength(200) password: string;
}

export class CreateEmployeeDto {
  @IsString() @Length(1, 30) code: string;
  @IsString() @Length(2, 200) fullName: string;
  @IsOptional() @IsString() @MaxLength(200) fullNameEn?: string;
  @IsOptional() @Matches(/^[23]\d{13}$/, { message: 'nationalId must be 14 digits starting with 2 or 3' }) nationalId?: string;
  @IsOptional() @Matches(/^01[0125]\d{8}$/, { message: 'phone must be an Egyptian mobile number (01xxxxxxxxx)' }) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsISO8601({ strict: true }) birthDate?: string;
  @IsOptional() @IsIn(['male', 'female']) gender?: 'male' | 'female';
  @IsOptional() @IsBoolean() hasDisability?: boolean;
  @IsOptional() @IsBoolean() hazardousWork?: boolean;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() managerId?: string;
  @IsOptional() @IsString() @MaxLength(120) jobTitle?: string;
  /** Usual shift; null = the company's working hours. */
  @IsOptional() @IsUUID() shiftId?: string | null;
  /** Social insurance number (for the monthly insurance file). */
  @IsOptional() @Matches(/^\d{4,20}$/, { message: 'insuranceNumber must be digits' }) insuranceNumber?: string | null;
  @IsISO8601({ strict: true }) hireDate: string;
  @IsNumber(MONEY) @Min(0) basicSalary: number;
  @IsOptional() @IsNumber(MONEY) @Min(0) allowances?: number;
  /** Actual insurable wage; defaults to basic + allowances. */
  @IsOptional() @IsNumber(MONEY) @Min(0) insurableWage?: number;
  @IsOptional() @IsString() @MaxLength(120) bankName?: string;
  @IsOptional() @Matches(/^[A-Z0-9]{8,34}$/, { message: 'bankAccount must be an IBAN or account number (letters and digits)' }) bankAccount?: string;
  /** Creates a sign-in for the employee (mobile app / self service). */
  @IsOptional() @ValidateNested() @Type(() => EmployeeLoginDto) login?: EmployeeLoginDto;
}

export class UpdateEmployeeDto extends PartialType(OmitType(CreateEmployeeDto, ['login'] as const)) {}

export class TerminateEmployeeDto {
  @IsISO8601({ strict: true }) lastDay: string;
  @IsIn(['resignation', 'fixed_term_ended', 'economic', 'court_dismissal', 'retirement', 'death_or_disability'])
  terminationType: string;
}

export class ListEmployeesQuery {
  @IsOptional() @IsIn(['active', 'terminated', 'all']) status?: 'active' | 'terminated' | 'all';
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}
