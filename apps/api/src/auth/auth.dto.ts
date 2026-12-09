import { Equals, IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

export class RegisterCompanyDto {
  @IsString() @Length(2, 200) companyName: string;
  @IsOptional() @IsString() @MaxLength(200) companyNameEn?: string;
  @IsString() @Length(2, 200) ownerName: string;
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @MinLength(10) @MaxLength(200) password: string;
  @IsOptional() @IsIn(['ar', 'en']) locale?: 'ar' | 'en';
  /** The owner accepts the terms of service and privacy policy (must be true). */
  @Equals(true, { message: 'You must accept the terms of service and privacy policy.' }) acceptTerms: boolean;
}

export class LoginDto {
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @MaxLength(200) password: string;
  @IsOptional() @Matches(/^\d{6}$/) totpCode?: string;
}

export class PhoneCodeRequestDto {
  @IsString() @MaxLength(30) phone: string;
  @IsOptional() @IsIn(['ar', 'en']) lang?: 'ar' | 'en';
}

export class PhoneLoginDto {
  @IsString() @MaxLength(30) phone: string;
  @Matches(/^\d{6}$/) code: string;
  @IsOptional() @Matches(/^\d{6}$/) totpCode?: string;
}

export class TotpCodeDto {
  @Matches(/^\d{6}$/) code: string;
}

export class ChangePasswordDto {
  @IsString() @MaxLength(200) currentPassword: string;
  @IsString() @MinLength(10) @MaxLength(200) newPassword: string;
}

export class ForgotPasswordDto {
  @IsEmail() @MaxLength(254) email: string;
}

export class ResetPasswordDto {
  @IsString() @Length(20, 200) token: string;
  @IsString() @MinLength(10) @MaxLength(200) password: string;
}
