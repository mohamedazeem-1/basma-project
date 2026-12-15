import 'reflect-metadata';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { PgExceptionFilter } from './common/pg-exception.filter.js';
import { config } from './config.js';
import { assertEncryptionKey } from './common/crypto.js';
import { checkProductionConfig } from './production-check.js';
import { initMonitoring } from './monitoring/monitoring.js';

/** Builds the configured Nest app (used by main.ts and the integration tests). */
/** TRUST_PROXY as Express wants it: a hop count, true/false, or addresses (e.g. loopback, 10.0.0.0/8). */
export function trustProxySetting(value: string): number | boolean | string {
  const v = value.trim().toLowerCase();
  if (/^\d+$/.test(v)) return Number(v);
  if (v === 'true') return true;
  if (v === 'false') return false;
  return value.trim();
}

export async function createApp(options: { logger?: false } = {}): Promise<INestApplication> {
  checkProductionConfig();
  initMonitoring();
  // Fail at startup, not on the first request that touches a national ID or a file.
  assertEncryptionKey();
  const app = await NestFactory.create(AppModule, { ...(options.logger === false ? { logger: false } : {}) });
  // Security headers. The API answers JSON, files and a few printable HTML pages with inline
  // styles; nothing it serves runs scripts or may be framed by another site.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          styleSrc: ["'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
        },
      },
      // Files and photos are fetched by the web app on another origin.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      strictTransportSecurity: process.env.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );
  // Behind a load balancer: how many proxy hops to trust (e.g. 1), so rate limits see the real IP.
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy) app.getHttpAdapter().getInstance().set('trust proxy', trustProxySetting(trustProxy));
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/live'] });
  app.enableCors({ origin: config.corsOrigins, credentials: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new PgExceptionFilter(app.get(HttpAdapterHost).httpAdapter));
  app.enableShutdownHooks();
  return app;
}
