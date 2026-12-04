-- Job roles (developer, content writer, sales…) that the company defines itself, and the daily
-- report every employee writes. A job role is not a permission: sign-in roles (owner, hr,
-- manager…) still decide what someone can do. A role can ask its people for extra fields in their
-- daily report (e.g. a developer's pull requests, a writer's articles).

create table job_roles (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  name          text not null,
  name_en       text,
  description   text,
  color         text not null default 'teal',
  -- [{ key, label, labelEn, type: text|number|link, required }]
  report_fields jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now()
);
create unique index job_roles_name_uq on job_roles (company_id, lower(name));

create table employee_job_roles (
  company_id  uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  job_role_id uuid not null references job_roles(id) on delete cascade,
  added_at    timestamptz not null default now(),
  primary key (employee_id, job_role_id)
);
create index employee_job_roles_role on employee_job_roles (job_role_id);

create table daily_reports (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  employee_id  uuid not null references employees(id) on delete cascade,
  report_date  date not null,
  -- What was done today, in the employee's words.
  summary      text not null,
  -- Answers to the job roles' fields, with the question kept: [{ roleId, roleName, key, label, type, value }]
  answers      jsonb not null default '[]'::jsonb,
  blockers     text,
  tomorrow     text,
  hours        numeric(4, 1) check (hours >= 0 and hours <= 24),
  reviewed_by  uuid references users(id),
  reviewed_at  timestamptz,
  review_note  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (employee_id, report_date)
);
create index daily_reports_company_date on daily_reports (company_id, report_date);

do $$
declare t text;
begin
  foreach t in array array['job_roles', 'employee_job_roles', 'daily_reports'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;
grant select, insert, update, delete on job_roles, employee_job_roles, daily_reports to basma_app;
