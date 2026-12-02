import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { CountryRulePack } from '@basma/payroll-eg';
import { DbService, type Tx } from '../db/db.service.js';
import { RULE_KINDS } from './rule-kinds.js';

export interface RuleEntryView {
  kind: string;
  from: string;
  source: string;
  needsReview: boolean;
  data: Record<string, unknown>;
}

/** Country rule packs come from the database (rule_entries), not from code. */
@Injectable()
export class RulesService {
  constructor(private readonly db: DbService) {}

  async pack(tx: Tx, country = 'EG'): Promise<CountryRulePack> {
    const r = await tx.query<{ kind: string; effective_from: string; data: Record<string, unknown>; source: string; needs_review: boolean }>(
      'select kind, effective_from, data, source, needs_review from rule_entries where country = $1 order by effective_from',
      [country],
    );
    const pack = { country, currency: 'EGP' } as Record<string, unknown>;
    for (const kind of RULE_KINDS) pack[kind] = [];
    for (const row of r.rows) {
      const list = pack[row.kind];
      if (!Array.isArray(list)) continue;
      list.push({ ...row.data, from: row.effective_from, source: row.source, ...(row.needs_review ? { needsReview: true } : {}) });
    }
    if (RULE_KINDS.some((k) => (pack[k] as unknown[]).length === 0)) {
      throw new ServiceUnavailableException(`Rule pack for ${country} is not loaded. Run npm run db:seed.`);
    }
    return pack as unknown as CountryRulePack;
  }

  list(country: string): Promise<RuleEntryView[]> {
    return this.db.transaction(async (tx) => {
      const r = await tx.query(
        'select kind, effective_from, data, source, needs_review from rule_entries where country = $1 order by kind, effective_from',
        [country.toUpperCase()],
      );
      return r.rows.map((x) => ({ kind: x.kind, from: x.effective_from, source: x.source, needsReview: x.needs_review, data: x.data }));
    });
  }
}
