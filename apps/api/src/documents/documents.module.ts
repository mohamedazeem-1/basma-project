import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { DOC_MAX_BYTES, DOCUMENT_KINDS, DocumentsService, type DocumentKind, type UploadedFile as File } from './documents.service.js';

class UploadDocumentDto {
  @IsIn(DOCUMENT_KINDS) kind: DocumentKind;
}

class ReviewDocumentDto {
  @IsIn(['approved', 'rejected']) status: 'approved' | 'rejected';
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

const upload = FileInterceptor('file', { limits: { fileSize: DOC_MAX_BYTES, files: 1, fields: 5 } });

@Controller('documents')
export class DocumentsController {
  constructor(private readonly docs: DocumentsService) {}

  @Get('me')
  mine(@CurrentUser() user: AuthUser) {
    return this.docs.list(user, this.self(user));
  }

  @Post('me')
  @UseInterceptors(upload)
  uploadMine(@CurrentUser() user: AuthUser, @Body() dto: UploadDocumentDto, @UploadedFile() file: File | undefined) {
    return this.docs.upload(user, this.self(user), dto.kind, file);
  }

  @Roles('owner', 'hr')
  @Get('pending')
  pending(@CurrentUser() user: AuthUser) {
    return this.docs.pending(user);
  }

  @Get('employee/:employeeId')
  list(@CurrentUser() user: AuthUser, @Param('employeeId', ParseUUIDPipe) employeeId: string) {
    return this.docs.list(user, employeeId);
  }

  @Post('employee/:employeeId')
  @UseInterceptors(upload)
  uploadFor(@CurrentUser() user: AuthUser, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Body() dto: UploadDocumentDto, @UploadedFile() file: File | undefined) {
    return this.docs.upload(user, employeeId, dto.kind, file);
  }

  @Get(':id/file')
  async file(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: any) {
    const f = await this.docs.file(user, id);
    res.set({
      'content-type': f.type,
      'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    });
    res.send(f.data);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/review')
  review(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDocumentDto) {
    return this.docs.review(user, id, dto.status, dto.note);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.docs.remove(user, id);
    return { ok: true };
  }

  private self(user: AuthUser): string {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return user.employeeId;
  }
}

@Module({ controllers: [DocumentsController], providers: [DocumentsService] })
export class DocumentsModule {}
