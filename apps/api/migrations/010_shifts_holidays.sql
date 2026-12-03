-- Shifts, a weekly rota for variable shifts, official holidays, and the late / overtime figures
-- worked out from them for each attendance day (FR-04, FR-05, FR-09).

-- A named working pattern: hours, break, grace for lateness, and the weekdays it runs.
-- end_time before start_time means the shift ends the next day (night shift).
create table shifts (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  name          text not null,
  start_time    text not null check (start_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  end_time      text not null check (end_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  break_minutes integer not null default 60 check (break_minutes between 0 and 240),
  grace_minutes integer not null default 15 check (grace_minutes between 0 and 120),
  -- 0 = Sunday … 6 = Saturday.
  work_days     smallint[] not null check (work_days <@ array[0,1,2,3,4,5,6]::smallint[] and cardinality(work_days) between 1 and 7),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (company_id, name)
);

-- The employee's usual shift; null = the company's working hours from settings.
alter table employees add column shift_id uuid references shifts(id) on delete set null;

-- Variable shifts: one employee on one day. shift_id null = a day off that day.
create table shift_assignments (
  company_id  uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  work_date   date not null,
  shift_id    uuid references shifts(id) on delete cascade,
  primary key (employee_id, work_date)
);
create index shift_assignments_date on shift_assignments (company_id, work_date);

-- Official holidays per company (copied from Basma's suggested list, then edited by HR).
-- tentative: Hijri dates before the government announces them.
create table public_holidays (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  date       date not null,
  name_ar    text not null,
  name_en    text not null,
  tentative  boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, date)
);

do $$
declare t text;
begin
  foreach t in array array['shifts', 'shift_assignments', 'public_holidays'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;
grant select, insert, update, delete on shifts, shift_assignments, public_holidays to basma_app;

-- What each attendance day was measured against, and the overtime it produced.
alter table attendance_records
  add column shift_id               uuid references shifts(id) on delete set null,
  add column day_type               text not null default 'work' check (day_type in ('work', 'rest', 'holiday')),
  add column scheduled_minutes      integer not null default 0,
  add column overtime_day_minutes   integer not null default 0,
  add column overtime_night_minutes integer not null default 0,
  add column overtime_rest_minutes  integer not null default 0;

-- Hours behind the overtime pay, and absence, on each payslip line.
alter table payroll_lines
  add column overtime_day_hours   numeric(6, 2) not null default 0,
  add column overtime_night_hours numeric(6, 2) not null default 0,
  add column overtime_rest_hours  numeric(6, 2) not null default 0,
  add column absent_days          numeric(5, 1) not null default 0,
  add column absence_deduction    numeric(12, 2) not null default 0;
