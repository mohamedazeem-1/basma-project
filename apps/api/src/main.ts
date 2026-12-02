import { Logger } from '@nestjs/common';
import { createApp } from './app.factory.js';
import { config } from './config.js';

const app = await createApp();
await app.listen(config.port);
new Logger('Basma').log(`API listening on http://localhost:${config.port}/api/v1`);
