-- Recruiting (jobs → candidates → offer → hire) and the new-hire onboarding checklist.

-- ── Public careers page address ──────────────────────────────────────────────
-- basma.app/careers/<slug>. Optional until the company turns the page on.
alter table companies add column slug text check (slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$');
create unique index companies_slug_uq on companies (slug) where slug is not null;

-- ── Jobs ─────────────────────────────────────────────────────────────────────
create table jobs (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references companies(id) on delete cascade,
  title          text not null,
  department_id  uuid references departments(id) on delete set null,
  location       text,
  contract_type  text not null default 'open_ended'
                 check (contract_type in ('open_ended', 'fixed_term', 'part_time', 'remote', 'internship')),
  description    text,
  requirements   text,
  experience_min integer check (experience_min between 0 and 50),
  experience_max integer check (experience_max between 0 and 50),
  openings       integer not null default 1 check (openings between 1 and 500),
  status         text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  recruiter_id   uuid references users(id) on delete set null,
  published_at   timestamptz,
  closed_at      timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (experience_max is null or experience_min is null or experience_max >= experience_min)
);
create index jobs_company_idx on jobs (company_id, status);

-- ── Candidates (one row per application) ─────────────────────────────────────
-- Personal data collected for hiring only (Law 151/2020 on personal data protection):
-- consent_at records the applicant's consent from the careers page, and a candidate can be
-- erased on request (DELETE /recruiting/candidates/:id).
create table candidates (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  job_id           uuid not null references jobs(id) on delete cascade,
  full_name        text not null,
  phone            text,
  email            text,
  source           text not null default 'manual'
                   check (source in ('careers', 'linkedin', 'wuzzuf', 'referral', 'manual', 'other')),
  years_experience numeric(4, 1) check (years_experience >= 0),
  skills           text,
  notes            text,
  stage            text not null default 'applied'
                   check (stage in ('applied', 'screening', 'interview', 'offer', 'hired', 'rejected', 'withdrawn')),
  consent_at       timestamptz,
  cv               bytea,
  cv_name          text,
  cv_type          text,
  offer            jsonb,
  employee_id      uuid references employees(id) on delete set null,
  created_at       timestamptz not null default now(),
  stage_changed_at timestamptz not null default now()
);
create index candidates_job_idx on candidates (job_id, stage);
create index candidates_company_idx on candidates (company_id, created_at);

-- Activity on a candidate: notes, stage moves, interviews (with a 1–5 rating), offer events.
create table candidate_events (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  candidate_id uuid not null references candidates(id) on delete cascade,
  kind         text not null check (kind in ('note', 'stage', 'interview', 'offer')),
  title        text,
  note         text,
  rating       numeric(2, 1) check (rating between 1 and 5),
  scheduled_at timestamptz,
  by_user      uuid references users(id) on delete set null,
  at           timestamptz not null default now()
);
create index candidate_events_idx on candidate_events (candidate_id, at);

-- ── Onboarding checklist ─────────────────────────────────────────────────────
create table onboarding_tasks (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  phase       text not null check (phase in ('before', 'documents', 'first_week')),
  owner       text not null check (owner in ('hr', 'manager', 'employee')),
  code        text not null,
  title_ar    text not null,
  title_en    text not null,
  due_date    date,
  sort        integer not null default 0,
  done_at     timestamptz,
  done_by     uuid references users(id) on delete set null,
  note        text,
  created_at  timestamptz not null default now(),
  unique (employee_id, code)
);
create index onboarding_tasks_emp_idx on onboarding_tasks (employee_id, sort);

-- ── Row-level security ───────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['jobs', 'candidates', 'candidate_events', 'onboarding_tasks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;

-- The careers page is public: the company is found by its slug before any tenant is set.
-- Only the fields the public page shows come out; everything after that runs as the tenant.
create or replace function careers_company(p_slug text)
returns table (id uuid, name text, name_en text, careers jsonb)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.name_en, coalesce(c.settings -> 'careers', '{}'::jsonb)
  from companies c where c.slug = lower(p_slug)
$$;

revoke all on function careers_company(text) from public;
grant execute on function careers_company(text) to basma_app;
grant select, insert, update, delete on jobs, candidates, candidate_events, onboarding_tasks to basma_app;
