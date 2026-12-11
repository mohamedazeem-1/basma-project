import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { reportError } from '../monitoring/monitoring.js';

interface PgError {
  code?: string;
  constraint?: string;
  detail?: string;
}

/** Turns PostgreSQL constraint errors into 409 / 400 responses instead of 500, and reports real 500s. */
@Catch()
export class PgExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Database');

  override catch(exception: unknown, host: ArgumentsHost): void {
    const err = exception as PgError;
    const status =
      err?.code === '23505' ? HttpStatus.CONFLICT
      : err?.code === '23503' || err?.code === '23514' || err?.code === '22P02' ? HttpStatus.BAD_REQUEST
      : null;
    if (status === null) {
      if (!(exception instanceof HttpException) || exception.getStatus() >= 500) {
        const req = host.switchToHttp().getRequest<{ method?: string; route?: { path?: string }; originalUrl?: string; user?: { userId: string; companyId: string } }>();
        reportError(exception, { method: req?.method, path: req?.route?.path ?? req?.originalUrl, userId: req?.user?.userId, companyId: req?.user?.companyId });
      }
      return super.catch(exception, host);
    }

    const res = host.switchToHttp().getResponse<{ status(n: number): { json(b: unknown): void } }>();
    const message =
      err.code === '23505' ? `Already exists (${err.constraint ?? 'unique'}).`
      : err.code === '23503' ? `Refers to a record that does not exist (${err.constraint ?? 'foreign key'}).`
      : err.code === '23514' ? `Value not allowed (${err.constraint ?? 'check'}).`
      : 'Invalid value.';
    this.logger.debug(`${err.code} ${err.constraint ?? ''} ${err.detail ?? ''}`);
    res.status(status).json({ statusCode: status, message, code: err.code });
  }
}
