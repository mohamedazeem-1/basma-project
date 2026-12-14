import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Global,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsIn, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, Length, MaxLength, Min } from 'class-validator';
import { DbService, type Tx } from '../db/db.service.js';
import { AuditService } from '../audit/audit.module.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CurrentUser, isHr, Roles, type AuthUser } from '../common/auth-user.js';
import { todayInCairo } from '../common/dates.js';

const CATEGORIES = ['laptop', 'phone', 'car', 'keys', 'sim', 'tools', 'other'] as const;

export class CreateAssetDto {
  @IsString() @Length(2, 120) name: string;
  @IsIn(CATEGORIES) category: (typeof CATEGORIES)[number];
  @IsOptional() @IsString() @MaxLength(120) serial?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) value?: number;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class UpdateAssetDto extends PartialType(CreateAssetDto) {
  @IsOptional() @IsBoolean() retired?: boolean;
}

export class AssignAssetDto {
  @IsUUID() employeeId: string;
  @IsOptional() @IsISO8601({ strict: true }) assignedOn?: string;
  @IsOptional() @IsString() @MaxLength(300) condition?: string;
}

export class ReturnAssetDto {
  @IsOptional() @IsISO8601({ strict: true }) returnedOn?: string;
  @IsIn(['good', 'damaged', 'lost']) condition: 'good' | 'damaged' | 'lost';
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export interface Holding {
  assignmentId: string;
  assetId: string;
  assetName: string;
  category: string;
  serial: string | null;
  value: number | null;
  employeeId: string;
  employeeName: string;
  assignedOn: string;
  conditionOut: string | null;
  acknowledgedAt: string | null;
  returnedOn: string | null;
  returnCondition: 'good' | 'damaged' | 'lost' | null;
  returnNote: string | null;
}

export interface Asset {
  id: string;
  name: string;
  category: string;
  serial: string | null;
  value: number | null;
  notes: string | null;
  retired: boolean;
  holder: Holding | null;
}

const HOLDING_SELECT = `
  select h.*, a.name as asset_name, a.category, a.serial, a.value, e.full_name as employee_name
  from asset_assignments h join assets a on a.id = h.asset_id join employees e on e.id = h.employee_id`;

function toHolding(r: Record<string, any>): Holding {
  return {
    assignmentId: r.id,
    assetId: r.asset_id,
    assetName: r.asset_name,
    category: r.category,
    serial: r.serial,
    value: r.value,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    assignedOn: r.assigned_on,
    conditionOut: r.condition_out,
    acknowledgedAt: r.acknowledged_at,
    returnedOn: r.returned_on,
    returnCondition: r.return_condition,
    returnNote: r.return_note,
  };
}

@Injectable()
export class AssetsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  list(user: AuthUser): Promise<Asset[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const assets = (await tx.query('select * from assets order by retired, category, name')).rows;
      const open = new Map((await tx.query(`${HOLDING_SELECT} where h.returned_on is null`)).rows.map((r) => [r.asset_id as string, toHolding(r)]));
      return assets.map((a) => ({ id: a.id, name: a.name, category: a.category, serial: a.serial, value: a.value, notes: a.notes, retired: a.retired, holder: open.get(a.id) ?? null }));
    });
  }

  create(user: AuthUser, dto: CreateAssetDto) {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`insert into assets (company_id, name, category, serial, value, notes) values (app_company_id(), $1, $2, $3, $4, $5) returning id`, [
        dto.name,
        dto.category,
        dto.serial ?? null,
        dto.value ?? null,
        dto.notes ?? null,
      ]);
      await this.audit.record(tx, user, { action: 'asset.create', entity: 'asset', entityId: r.rows[0].id, entityLabel: dto.name, changes: { category: dto.category, serial: dto.serial ?? null, value: dto.value ?? null } });
      return this.one(tx, r.rows[0].id);
    });
  }

  update(user: AuthUser, id: string, dto: UpdateAssetDto) {
    return this.db.tenant(user.companyId, async (tx) => {
      const before = await this.one(tx, id);
      if (dto.retired && before.holder) throw new ConflictException('Take the asset back before retiring it.');
      await tx.query(
        `update assets set name = coalesce($2, name), category = coalesce($3, category), serial = coalesce($4, serial), value = coalesce($5, value), notes = coalesce($6, notes), retired = coalesce($7, retired) where id = $1`,
        [id, dto.name ?? null, dto.category ?? null, dto.serial ?? null, dto.value ?? null, dto.notes ?? null, dto.retired ?? null],
      );
      await this.audit.record(tx, user, { action: 'asset.update', entity: 'asset', entityId: id, entityLabel: dto.name ?? before.name, changes: { ...dto } });
      return this.one(tx, id);
    });
  }

  /** Hands an asset to an employee; they confirm receipt in the app. */
  assign(user: AuthUser, id: string, dto: AssignAssetDto) {
    return this.db.tenant(user.companyId, async (tx) => {
      const a = await this.one(tx, id);
      if (a.retired) throw new ConflictException('This asset is retired.');
      if (a.holder) throw new ConflictException(`${a.holder.employeeName} has it. Take it back first.`);
      const emp = (await tx.query('select id, code, full_name, status from employees where id = $1', [dto.employeeId])).rows[0];
      if (!emp) throw new NotFoundException('Employee not found.');
      if (emp.status !== 'active') throw new BadRequestException('This employee has left.');
      await tx.query(
        `insert into asset_assignments (company_id, asset_id, employee_id, assigned_on, assigned_by, condition_out) values (app_company_id(), $1, $2, $3, $4, $5)`,
        [id, dto.employeeId, dto.assignedOn ?? todayInCairo(), user.userId, dto.condition ?? null],
      );
      await this.audit.record(tx, user, { action: 'asset.assign', entity: 'asset', entityId: id, entityLabel: a.name, changes: { employee: `${emp.code} · ${emp.full_name}` } });
      await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, emp.id)], {
        category: 'people',
        titleAr: `استلمت عهدة: ${a.name}`,
        titleEn: `You were given: ${a.name}`,
        bodyAr: 'أكّد إنك استلمتها من «طلباتي ومستنداتي»',
        bodyEn: 'Confirm you received it, from My requests',
        link: 'assets',
      }, user.userId);
      return this.one(tx, id);
    });
  }

  /** Takes the asset back (offboarding or a swap). */
  takeBack(user: AuthUser, id: string, dto: ReturnAssetDto) {
    return this.db.tenant(user.companyId, async (tx) => {
      const a = await this.one(tx, id);
      if (!a.holder) throw new ConflictException('Nobody holds this asset.');
      const on = dto.returnedOn ?? todayInCairo();
      if (on < a.holder.assignedOn) throw new BadRequestException('Returned before it was handed over.');
      await tx.query(`update asset_assignments set returned_on = $2, return_condition = $3, return_note = $4, received_by = $5 where id = $1`, [
        a.holder.assignmentId,
        on,
        dto.condition,
        dto.note ?? null,
        user.userId,
      ]);
      await this.audit.record(tx, user, {
        action: 'asset.return',
        entity: 'asset',
        entityId: id,
        entityLabel: a.name,
        changes: { employee: a.holder.employeeName, condition: dto.condition, note: dto.note ?? null },
      });
      return this.one(tx, id);
    });
  }

  /** Everything an employee holds or held. HR, or the employee themself. */
  forEmployee(user: AuthUser, employeeId: string): Promise<Holding[]> {
    if (!isHr(user) && user.role !== 'accountant' && user.employeeId !== employeeId) throw new ForbiddenException();
    return this.db.tenant(user.companyId, async (tx) =>
      (await tx.query(`${HOLDING_SELECT} where h.employee_id = $1 order by h.returned_on nulls first, h.assigned_on desc`, [employeeId])).rows.map(toHolding),
    );
  }

  mine(user: AuthUser): Promise<Holding[]> {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return this.forEmployee(user, user.employeeId);
  }

  /** The employee's electronic acknowledgement that they received the asset. */
  acknowledge(user: AuthUser, assignmentId: string): Promise<Holding> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = (await tx.query(`${HOLDING_SELECT} where h.id = $1`, [assignmentId])).rows[0];
      if (!r || r.employee_id !== user.employeeId) throw new NotFoundException('Not found.');
      if (r.returned_on) throw new ConflictException('Already returned.');
      if (!r.acknowledged_at) await tx.query('update asset_assignments set acknowledged_at = now() where id = $1', [assignmentId]);
      return toHolding((await tx.query(`${HOLDING_SELECT} where h.id = $1`, [assignmentId])).rows[0]);
    });
  }

  private async one(tx: Tx, id: string): Promise<Asset> {
    const a = (await tx.query('select * from assets where id = $1', [id])).rows[0];
    if (!a) throw new NotFoundException('Asset not found.');
    const h = (await tx.query(`${HOLDING_SELECT} where h.asset_id = $1 and h.returned_on is null`, [id])).rows[0];
    return { id: a.id, name: a.name, category: a.category, serial: a.serial, value: a.value, notes: a.notes, retired: a.retired, holder: h ? toHolding(h) : null };
  }
}

@Controller()
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Roles('owner', 'hr')
  @Get('assets')
  list(@CurrentUser() user: AuthUser) {
    return this.assets.list(user);
  }

  @Get('assets/me')
  mine(@CurrentUser() user: AuthUser) {
    return this.assets.mine(user);
  }

  @Roles('owner', 'hr')
  @Post('assets')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAssetDto) {
    return this.assets.create(user, dto);
  }

  @Roles('owner', 'hr')
  @Patch('assets/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAssetDto) {
    return this.assets.update(user, id, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post('assets/:id/assign')
  assign(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignAssetDto) {
    return this.assets.assign(user, id, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post('assets/:id/return')
  takeBack(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReturnAssetDto) {
    return this.assets.takeBack(user, id, dto);
  }

  @HttpCode(200)
  @Post('assets/assignments/:id/acknowledge')
  acknowledge(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assets.acknowledge(user, id);
  }

  @Get('employees/:id/assets')
  forEmployee(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assets.forEmployee(user, id);
  }
}

@Global()
@Module({ controllers: [AssetsController], providers: [AssetsService], exports: [AssetsService] })
export class AssetsModule {}
