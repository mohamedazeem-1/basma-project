-- Group 5: job requisitions (a manager asks for headcount, owner or HR approve, then a job is
-- posted from it), a salary range on jobs, push notification tokens and the manager step of
-- two-level leave approval.

create table job_requisitions (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references companies(id) on delete cascade,
  requested_by         uuid not null references users(id),
  title                text not null,
  department_id        uuid references departments(id) on delete set null,
  headcount            integer not null default 1 check (headcount between 1 and 100),
  -- A new position, or replacing someone who left or is leaving.
  reason               text not null check (reason in ('new', 'replacement')),
  replaces_employee_id uuid references employees(id) on delete set null,
  contract_type        text not null default 'open_ended'
                       check (contract_type in ('open_ended', 'fixed_term', 'part_time', 'remote', 'internship')),
  salary_min           numeric(12, 2) check (salary_min >= 0),
  salary_max           numeric(12, 2) check (salary_max >= 0),
  target_date          date,
  justification        text not null,
  status               text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by           uuid references users(id),
  decided_at           timestamptz,
  decision_note        text,
  created_at           timestamptz not null default now(),
  check (salary_max is null or salary_min is null or salary_max >= salary_min)
);
create index job_requisitions_company_status on job_requisitions (company_id, status);

alter table jobs
  add column requisition_id uuid references job_requisitions(id) on delete set null,
  add column salary_min     numeric(12, 2) check (salary_min >= 0),
  add column salary_max     numeric(12, 2) check (salary_max >= 0),
  -- The careers page shows the range only when the company chooses to.
  add column show_salary    boolean not null default false;
create unique index jobs_requisition_uq on jobs (requisition_id) where requisition_id is not null;

-- Expo push tokens, one row per device and sign-in.
create table push_tokens (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  user_id      uuid not null references users(id) on delete cascade,
  token        text not null,
  platform     text not null check (platform in ('ios', 'android', 'web')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create unique index push_tokens_token on push_tokens (company_id, token);
create index push_tokens_user on push_tokens (user_id);

-- Two-level leave approval: the manager's yes is recorded, the request stays pending for HR.
alter table leave_requests
  add column manager_approved_by uuid references users(id),
  add column manager_approved_at timestamptz,
  add column manager_note        text;

do $$
declare t text;
begin
  foreach t in array array['job_requisitions', 'push_tokens'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;
grant select, insert, update, delete on job_requisitions, push_tokens to basma_app;
