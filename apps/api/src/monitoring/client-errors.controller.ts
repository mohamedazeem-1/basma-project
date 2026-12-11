import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Public } from '../common/auth-user.js';
import { reportError, stripQuery } from './monitoring.js';

export class ClientErrorDto {
  @IsIn(['web', 'mobile'])
  source!: 'web' | 'mobile';

  @IsString()
  @MaxLength(500)
  message!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  stack?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  release?: string;
}

/** Errors from the website and phone app, so they reach the same place as the API's. */
@Controller('client-errors')
export class ClientErrorsController {
  private readonly log = new Logger('ClientError');

  @Public()
  @Throttle({ default: { limit: () => Number(process.env.CLIENT_ERROR_RATE_LIMIT ?? 20), ttl: 60_000 } })
  @Post()
  @HttpCode(204)
  report(@Body() dto: ClientErrorDto): void {
    const path = dto.url ? stripQuery(dto.url) : undefined;
    this.log.warn(`${dto.source}${path ? ` ${path}` : ''}: ${dto.message}`);
    const err = new Error(dto.message);
    err.name = `${dto.source[0]!.toUpperCase()}${dto.source.slice(1)}Error`;
    if (dto.stack) err.stack = `${err.name}: ${dto.message}\n${dto.stack}`;
    reportError(err, { source: dto.source, path });
  }
}
