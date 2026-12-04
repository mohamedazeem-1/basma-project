import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsISO8601, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { OmitType, PartialType } from '@nestjs/mapped-types';
import { EmployeeLoginDto } from '../employees/employees.dto.js';

export const CONTRACT_TYPES = ['open_ended', 'fixed_term', 'part_time', 'remote', 'internship'] as const;
export const JOB_STATUSES = ['draft', 'open', 'closed'] as const;
export const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected', 'withdrawn'] as const;
export const SOURCES = ['careers', 'linkedin', 'wuzzuf', 'referral', 'manual', 'other'] as const;
export type Stage = (typeof STAGES)[number];

const PHONE = /^01[0125]\d{8}$/;
const MONEY = { maxDecimalPlaces: 2 };

export class CreateJobDto {
  @IsString() @Length(2, 150) title: string;
  @IsOptional() @IsUUID() departmentId?: string | null;
  @IsOptional() @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsIn(CONTRACT_TYPES) contractType?: (typeof CONTRACT_TYPES)[number];
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsString() @MaxLength(5000) requirements?: string;
  @IsOptional() @IsInt() @Min(0) @Max(50) experienceMin?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(50) experienceMax?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(500) openings?: number;
  @IsOptional() @IsIn(JOB_STATUSES) status?: (typeof JOB_STATUSES)[number];
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salaryMin?: number | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salaryMax?: number | null;
  /** Show the pay range on the public careers page. */
  @IsOptional() @IsBoolean() showSalary?: boolean;
  /** The approved job requisition this posting fills (one job per requisition). */
  @IsOptional() @IsUUID() requisitionId?: string;
}

export class UpdateJobDto extends PartialType(OmitType(CreateJobDto, ['requisitionId'] as const)) {}

export class ListJobsQuery {
  @IsOptional() @IsIn([...JOB_STATUSES, 'all']) status?: (typeof JOB_STATUSES)[number] | 'all';
}

export class CreateCandidateDto {
  @IsString() @Length(2, 150) fullName: string;
  @IsOptional() @Matches(PHONE, { message: 'phone must be an Egyptian mobile number (01xxxxxxxxx)' }) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsIn(SOURCES) source?: (typeof SOURCES)[number];
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(60) yearsExperience?: number;
  @IsOptional() @IsString() @MaxLength(500) skills?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class MoveStageDto {
  @IsIn(STAGES) stage: Stage;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class AddEventDto {
  @IsIn(['note', 'interview']) kind: 'note' | 'interview';
  @IsOptional() @IsString() @MaxLength(150) title?: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(1) @Max(5) rating?: number;
  @IsOptional() @IsISO8601() scheduledAt?: string;
}

export class OfferDto {
  @IsString() @Length(2, 150) jobTitle: string;
  @IsIn(CONTRACT_TYPES) contractType: (typeof CONTRACT_TYPES)[number];
  @IsISO8601({ strict: true }) startDate: string;
  @IsInt() @Min(0) @Max(6) probationMonths: number;
  @IsNumber(MONEY) @Min(0) basicSalary: number;
  @IsOptional() @IsNumber(MONEY) @Min(0) allowances?: number;
  /** Fixed-term contracts: length in months. */
  @IsOptional() @IsInt() @Min(1) @Max(120) termMonths?: number;
  @IsOptional() @IsISO8601({ strict: true }) expiresOn?: string;
  @IsOptional() @IsIn(['draft', 'sent', 'accepted', 'declined']) status?: 'draft' | 'sent' | 'accepted' | 'declined';
}

export class EstimateDto {
  @IsNumber(MONEY) @Min(0) basicSalary: number;
  @IsOptional() @IsNumber(MONEY) @Min(0) allowances?: number;
  @IsOptional() @IsISO8601({ strict: true }) date?: string;
}

/** Fields HR fills when turning an accepted candidate into an employee. */
export class HireDto {
  @IsString() @Length(1, 30) code: string;
  @IsOptional() @Matches(/^[23]\d{13}$/, { message: 'nationalId must be 14 digits starting with 2 or 3' }) nationalId?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() managerId?: string;
  /** Defaults to the offer's start date. */
  @IsOptional() @IsISO8601({ strict: true }) hireDate?: string;
  @IsOptional() @ValidateNested() @Type(() => EmployeeLoginDto) login?: EmployeeLoginDto;
}

/** Public application from the careers page (multipart form; the CV is the `cv` file). */
export class ApplyDto {
  @IsString() @Length(2, 150) fullName: string;
  @Matches(PHONE, { message: 'phone must be an Egyptian mobile number (01xxxxxxxxx)' }) phone: string;
  @IsEmail() @MaxLength(254) email: string;
  /** Must be "true": consent to keep the data for hiring only. */
  @IsIn(['true']) consent: 'true';
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(60) yearsExperience?: number;
}
