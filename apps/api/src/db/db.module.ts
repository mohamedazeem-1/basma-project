import { Global, Module } from '@nestjs/common';
import { DbService } from './db.service.js';
import { FilesService } from '../files/files.service.js';

@Global()
@Module({ providers: [DbService, FilesService], exports: [DbService, FilesService] })
export class DbModule {}
