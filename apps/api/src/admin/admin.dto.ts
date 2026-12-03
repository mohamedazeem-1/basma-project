import { IsBoolean, IsEmail, IsIn, IsISO8601, IsObject, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { RULE_KINDS, type RuleKind } from '../rules/rule-kinds.js';

export class AdminLoginDto {
  @IsEmail() @MaxLength(200) email: string;
  @IsString() @Length(1, 200) password: string;
  @Matches(/^\d{6}$/) totpCode: string;
}

/** The figures of one rule entry, before saving: checked and tried on sample salaries. */
export class RuleDraftDto {
  @IsIn(RULE_KINDS) kind: RuleKind;
  @IsISO8601({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) from: string;
  @IsObject() data: Record<string, unknown>;
}

export class AddRuleDto extends RuleDraftDto {
  /** The law, decree or authority statement the figure comes from. */
  @IsString() @Length(5, 500) source: string;
  @IsOptional() @IsBoolean() needsReview?: boolean;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class RuleNoteDto {
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}
