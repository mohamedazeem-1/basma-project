import 'reflect-metadata';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { PgExceptionFilter } from './common/pg-exception.filter.js';
import { config } from './config.js';
import { assertEncryptionKey } from './common/crypto.js';

/** Builds the configured Nest app (used by main.ts and the integration tests). */
export async function createApp(options: { logger?: false } = {}): Promise<INestApplication> {
  // Fail at startup, not on the first request that touches a national ID or a file.
  assertEncryptionKey();
  const app = await NestFactory.create(AppModule, { ...(options.logger === false ? { logger: false } : {}) });
  app.setGlobalPrefix('api/v1', { exclude: ['health'] });
  app.enableCors({ origin: config.corsOrigins, credentials: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new PgExceptionFilter(app.get(HttpAdapterHost).httpAdapter));
  app.enableShutdownHooks();
  return app;
}
