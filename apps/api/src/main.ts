import { Logger } from '@nestjs/common';
import { createApp } from './app.factory.js';
import { config } from './config.js';
import { flushMonitoring, reportError } from './monitoring/monitoring.js';

// A crash is reported before the process exits (Docker then restarts it).
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(event, (err) => {
    console.error(event, err);
    reportError(err);
    void flushMonitoring().finally(() => process.exit(1));
  });
}

const app = await createApp();
await app.listen(config.port);
new Logger('Basma').log(`API listening on http://localhost:${config.port}/api/v1`);
