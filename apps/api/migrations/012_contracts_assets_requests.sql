-- Employment contracts, company assets held by employees, self-service requests (HR letters),
-- company announcements, and the remaining Egyptian leave types (FR-06, FR-34, FR-35).

-- ── Leave types: hajj (once in service) and exams ────────────────────────────
alter table leave_requests drop constraint if exists leave_requests_type_check;
alter table leave_requests add constraint leave_requests_type_check
  check (type in ('annual', 'casual', 'sick', 'unpaid', 'maternity', 'hajj', 'exam', 'other'));

-- ── Contracts ────────────────────────────────────────────────────────────────
-- Remote employees are not held to the office geofence.
alter table employees add column work_mode text not null default 'onsite' check (work_mode in ('onsite', 'remote'));

create table employment_contracts (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  employee_id      uuid not null references employees(id) on delete cascade,
  -- Indefinite or fixed term; how the work is done.
  term             text not null check (term in ('indefinite', 'fixed')),
  pattern          text not null check (pattern in ('full_time', 'part_time', 'remote')),
  start_date       date not null,
  end_date         date,
  probation_months smallint not null default 0 check (probation_months between 0 and 6),
  job_title        text,
  basic_salary     numeric(12, 2) not null check (basic_salary >= 0),
  allowances       numeric(12, 2) not null default 0 check (allowances >= 0),
  weekly_hours     smallint check (weekly_hours between 1 and 48),
  notes            text,
  -- A new contract for the same employee replaces the active one.
  status           text not null default 'active' check (status in ('active', 'superseded', 'ended')),
  created_by       uuid references users(id) on delete set null,
  created_at       timestamptz not null default now(),
  check ((term = 'fixed') = (end_date is not null)),
  check (end_date is null or end_date > start_date)
);
create index employment_contracts_employee on employment_contracts (company_id, employee_id, start_date desc);

-- ── Assets ───────────────────────────────────────────────────────────────────
create table assets (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name       text not null,
  category   text not null check (category in ('laptop', 'phone', 'car', 'keys', 'sim', 'tools', 'other')),
  serial     text,
  value      numeric(12, 2) check (value >= 0),
  notes      text,
  retired    boolean not null default false,
  created_at timestamptz not null default now()
);

-- Who holds an asset. The employee confirms receipt in the app (electronic acknowledgement).
create table asset_assignments (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  asset_id         uuid not null references assets(id) on delete cascade,
  employee_id      uuid not null references employees(id) on delete cascade,
  assigned_on      date not null,
  assigned_by      uuid references users(id) on delete set null,
  condition_out    text,
  acknowledged_at  timestamptz,
  returned_on      date,
  return_condition text check (return_condition in ('good', 'damaged', 'lost')),
  return_note      text,
  received_by      uuid references users(id) on delete set null,
  created_at       timestamptz not null default now(),
  check (returned_on is null or returned_on >= assigned_on)
);
-- One holder at a time.
create unique index asset_assignments_open on asset_assignments (asset_id) where returned_on is null;
create index asset_assignments_employee on asset_assignments (company_id, employee_id);

-- ── Requests to HR (letters) ─────────────────────────────────────────────────
create table employee_requests (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  employee_id   uuid not null references employees(id) on delete cascade,
  type          text not null check (type in ('salary_certificate', 'employment_letter', 'experience_certificate', 'other')),
  -- Who the letter is for, e.g. a bank or an embassy.
  addressed_to  text,
  language      text not null default 'ar' check (language in ('ar', 'en')),
  details       text,
  status        text not null default 'pending' check (status in ('pending', 'done', 'rejected', 'cancelled')),
  decided_by    uuid references users(id) on delete set null,
  decided_at    timestamptz,
  decision_note text,
  -- The letter as issued (figures frozen at that moment).
  letter        jsonb,
  created_at    timestamptz not null default now()
);
create index employee_requests_employee on employee_requests (company_id, employee_id, created_at desc);

-- ── Announcements ────────────────────────────────────────────────────────────
create table announcements (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  title         text not null,
  body          text not null,
  -- null = everyone.
  department_id uuid references departments(id) on delete cascade,
  pinned        boolean not null default false,
  created_by    uuid references users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create table announcement_reads (
  company_id      uuid not null references companies(id) on delete cascade,
  announcement_id uuid not null references announcements(id) on delete cascade,
  user_id         uuid not null references users(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

do $$
declare t text;
begin
  foreach t in array array['employment_contracts', 'assets', 'asset_assignments', 'employee_requests', 'announcements', 'announcement_reads'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;
grant select, insert, update, delete on employment_contracts, assets, asset_assignments, employee_requests, announcements, announcement_reads to basma_app;
