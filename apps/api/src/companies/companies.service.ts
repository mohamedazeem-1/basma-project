import { Injectable, NotFoundException } from '@nestjs/common';
import { DbService, type Tx } from '../db/db.service.js';
import { AuditService, diff } from '../audit/audit.module.js';
import type { AuthUser } from '../common/auth-user.js';
import { withDefaults, type CompanySettings } from './company-settings.js';
import type { CreateDepartmentDto, UpdateCompanyDto } from './companies.dto.js';

export interface Company {
  id: string;
  name: string;
  nameEn: string | null;
  commercialRegister: string | null;
  taxCardNumber: string | null;
  insuranceNumber: string | null;
  country: string;
  slug: string | null;
  settings: CompanySettings;
  createdAt: string;
}

@Injectable()
export class CompaniesService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  get(companyId: string): Promise<Company> {
    return this.db.tenant(companyId, (tx) => this.load(tx));
  }

  /** Company row inside an existing tenant transaction. */
  async load(tx: Tx): Promise<Company> {
    const r = await tx.query(`select * from companies where id = app_company_id()`);
    const c = r.rows[0];
    if (!c) throw new NotFoundException();
    return {
      id: c.id,
      name: c.name,
      nameEn: c.name_en,
      commercialRegister: c.commercial_register,
      taxCardNumber: c.tax_card_number,
      insuranceNumber: c.insurance_number,
      country: c.country,
      slug: c.slug,
      settings: withDefaults(c.settings),
      createdAt: c.created_at,
    };
  }

  async settings(tx: Tx): Promise<CompanySettings> {
    return (await this.load(tx)).settings;
  }

  update(user: AuthUser, dto: UpdateCompanyDto): Promise<Company> {
    return this.db.tenant(user.companyId, async (tx) => {
      const current = await this.load(tx);
      const settings = dto.settings ? { ...current.settings, ...dto.settings } : current.settings;
      await tx.query(
        `update companies set
           name = coalesce($1, name), name_en = coalesce($2, name_en),
           commercial_register = coalesce($3, commercial_register),
           tax_card_number = coalesce($4, tax_card_number),
           insurance_number = coalesce($5, insurance_number),
           settings = $6
         where id = app_company_id()`,
        [dto.name, dto.nameEn, dto.commercialRegister, dto.taxCardNumber, dto.insuranceNumber, JSON.stringify(settings)],
      );
      if (dto.slug !== undefined) await tx.query('update companies set slug = $1 where id = app_company_id()', [dto.slug]);
      const after = await this.load(tx);
      const flat = (c: Company) => ({ ...c, ...Object.fromEntries(Object.entries(c.settings).map(([k, v]) => [`settings.${k}`, v])) });
      const fields = ['name', 'nameEn', 'commercialRegister', 'taxCardNumber', 'insuranceNumber', 'slug', ...Object.keys(after.settings).map((k) => `settings.${k}`)];
      const changes = diff(flat(current), flat(after), fields);
      if (Object.keys(changes).length) await this.audit.record(tx, user, { action: 'company.update', entity: 'company', entityId: after.id, entityLabel: after.name, changes });
      return after;
    });
  }

  departments(companyId: string) {
    return this.db.tenant(companyId, async (tx) => {
      const r = await tx.query(
        `select d.id, d.name, count(e.id) filter (where e.status = 'active') as "employeeCount"
         from departments d left join employees e on e.department_id = d.id
         group by d.id order by d.name`,
      );
      return r.rows;
    });
  }

  createDepartment(companyId: string, dto: CreateDepartmentDto) {
    return this.db.tenant(companyId, async (tx) => {
      const r = await tx.query(`insert into departments (company_id, name) values ($1, $2) returning id, name`, [companyId, dto.name]);
      return r.rows[0];
    });
  }
}
