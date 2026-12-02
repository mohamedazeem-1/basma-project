-- Basma initial schema.
--
-- Multi-tenancy: every company-owned table carries company_id and a row-level security
-- policy that compares it with the transaction setting app.company_id. The API connects
-- as basma_app, which does not own the tables and has no BYPASSRLS, so the policies
-- always apply. The API sets app.company_id with set_config(..., true) at the start of
-- every transaction (see DbService.tenant).

create or replace function app_company_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.company_id', true), '')::uuid
$$;

-- ── Companies ────────────────────────────────────────────────────────────────
create table companies (
  id                  uuid primary key,
  name                text not null,
  name_en             text,
  commercial_register text,
  tax_card_number     text,
  insurance_number    text,
  country             char(2) not null default 'EG',
  settings            jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now()
);

-- ── Users (people who can sign in) ───────────────────────────────────────────
create table users (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  email         text not null,
  password_hash text not null,
  full_name     text not null,
  role          text not null check (role in ('owner', 'hr', 'accountant', 'manager', 'employee')),
  locale        text not null default 'ar' check (locale in ('ar', 'en')),
  totp_secret   text,
  totp_enabled  boolean not null default false,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
-- Email is the login, so it is unique across all companies.
create unique index users_email_uq on users (lower(email));
create index users_company_idx on users (company_id);

-- ── Organisation ─────────────────────────────────────────────────────────────
create table departments (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create table employees (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  user_id          uuid unique references users(id) on delete set null,
  code             text not null,
  full_name        text not null,
  full_name_en     text,
  national_id      char(14),
  phone            text,
  email            text,
  birth_date       date,
  gender           text check (gender in ('male', 'female')),
  has_disability   boolean not null default false,
  hazardous_work   boolean not null default false,
  department_id    uuid references departments(id) on delete set null,
  manager_id       uuid references employees(id) on delete set null,
  job_title        text,
  hire_date        date not null,
  basic_salary     numeric(12, 2) not null check (basic_salary >= 0),
  allowances       numeric(12, 2) not null default 0 check (allowances >= 0),
  -- Actual insurable wage before the legal limits; null = basic + allowances.
  insurable_wage   numeric(12, 2) check (insurable_wage >= 0),
  bank_name        text,
  bank_account     text,
  status           text not null default 'active' check (status in ('active', 'terminated')),
  termination_date date,
  termination_type text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, national_id)
);
create index employees_company_idx on employees (company_id);
create index employees_manager_idx on employees (manager_id);

-- ── Attendance ───────────────────────────────────────────────────────────────
-- Raw check-in / check-out events, including those synced later from offline phones.
-- client_ref makes a re-sent event a no-op.
create table attendance_events (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  kind        text not null check (kind in ('in', 'out')),
  at          timestamptz not null,
  method      text not null check (method in ('gps', 'qr', 'manual')),
  lat         double precision,
  lng         double precision,
  within_geofence boolean,
  client_ref  text,
  received_at timestamptz not null default now(),
  unique (company_id, client_ref)
);
create index attendance_events_emp_idx on attendance_events (employee_id, at);

-- One row per employee per working day (Africa/Cairo date).
create table attendance_records (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references companies(id) on delete cascade,
  employee_id     uuid not null references employees(id) on delete cascade,
  work_date       date not null,
  check_in        timestamptz,
  check_out       timestamptz,
  check_in_method text,
  within_geofence boolean,
  late_minutes    integer not null default 0,
  worked_minutes  integer not null default 0,
  unique (company_id, employee_id, work_date)
);
create index attendance_records_date_idx on attendance_records (company_id, work_date);

-- ── Leave ────────────────────────────────────────────────────────────────────
create table leave_requests (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  type        text not null check (type in ('annual', 'casual', 'sick', 'unpaid', 'maternity', 'other')),
  start_date  date not null,
  end_date    date not null,
  days        numeric(5, 1) not null check (days > 0),
  reason      text,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by  uuid references users(id) on delete set null,
  decided_at  timestamptz,
  decision_note text,
  created_at  timestamptz not null default now(),
  check (end_date >= start_date)
);
create index leave_requests_emp_idx on leave_requests (employee_id, start_date);

-- ── Payroll ──────────────────────────────────────────────────────────────────
create table payroll_runs (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references companies(id) on delete cascade,
  period         char(7) not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status         text not null default 'draft' check (status in ('draft', 'approved')),
  totals         jsonb not null default '{}'::jsonb,
  -- The exact rule pack used, so an approved run can always be reproduced.
  rules_snapshot jsonb not null,
  created_by     uuid references users(id) on delete set null,
  approved_by    uuid references users(id) on delete set null,
  approved_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (company_id, period)
);

create table payroll_lines (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references companies(id) on delete cascade,
  run_id             uuid not null references payroll_runs(id) on delete cascade,
  employee_id        uuid not null references employees(id) on delete restrict,
  paid_days          numeric(5, 2) not null,
  fixed_pay          numeric(12, 2) not null,
  unpaid_leave_days  numeric(5, 1) not null default 0,
  unpaid_leave_deduction numeric(12, 2) not null default 0,
  overtime           numeric(12, 2) not null default 0,
  bonus              numeric(12, 2) not null default 0,
  gross              numeric(12, 2) not null,
  insurable_wage     numeric(12, 2) not null,
  employee_insurance numeric(12, 2) not null,
  employer_insurance numeric(12, 2) not null,
  income_tax         numeric(12, 2) not null,
  martyrs_fund       numeric(12, 2) not null,
  other_deductions   numeric(12, 2) not null,
  total_deductions   numeric(12, 2) not null,
  net                numeric(12, 2) not null,
  cost_to_company    numeric(12, 2) not null,
  warnings           jsonb not null default '[]'::jsonb,
  unique (run_id, employee_id)
);

-- ── Country rule packs (laws are data) ───────────────────────────────────────
-- Global, not per company. Each row is one dated entry of one rule kind; the engine uses
-- the newest entry whose effective_from is on or before the payroll date. Rows are never
-- edited after use: a new decree is a new row.
create table rule_entries (
  id             uuid primary key default gen_random_uuid(),
  country        char(2) not null,
  kind           text not null,
  effective_from date not null,
  data           jsonb not null,
  source         text not null,
  needs_review   boolean not null default false,
  created_at     timestamptz not null default now(),
  unique (country, kind, effective_from)
);

-- ── Row-level security ───────────────────────────────────────────────────────
alter table companies enable row level security;
create policy tenant_isolation on companies
  using (id = app_company_id()) with check (id = app_company_id());

do $$
declare t text;
begin
  foreach t in array array['users', 'departments', 'employees', 'attendance_events', 'attendance_records',
                           'leave_requests', 'payroll_runs', 'payroll_lines'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;

-- Sign-in happens before the company is known, so it goes through this narrow function
-- (owned by the table owner, so it is not filtered by RLS) instead of a policy hole.
create or replace function auth_user_by_email(p_email text)
returns table (id uuid, company_id uuid, password_hash text, full_name text, role text, locale text,
               totp_secret text, totp_enabled boolean, is_active boolean)
language sql stable security definer set search_path = public as $$
  select u.id, u.company_id, u.password_hash, u.full_name, u.role, u.locale, u.totp_secret, u.totp_enabled, u.is_active
  from users u where lower(u.email) = lower(p_email)
$$;

-- ── Privileges for the API role ──────────────────────────────────────────────
revoke all on function auth_user_by_email(text) from public;
grant execute on function auth_user_by_email(text) to basma_app;
grant usage on schema public to basma_app;
grant select, insert, update, delete on
  companies, users, departments, employees, attendance_events, attendance_records,
  leave_requests, payroll_runs, payroll_lines to basma_app;
-- Rule packs are edited by Basma staff through the owner role, never by tenants.
grant select on rule_entries to basma_app;
