import { Controller, Get, Param } from '@nestjs/common';
import { RulesService } from './rules.service.js';

/** Read-only view of the legal figures in use. Editing belongs to the Basma admin panel. */
@Controller('rules')
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @Get(':country')
  list(@Param('country') country: string) {
    return this.rules.list(country);
  }
}
