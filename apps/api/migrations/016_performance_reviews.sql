-- Performance reviews. HR opens a review cycle (e.g. "second half of 2026") with the criteria
-- and their weights; every employee in it gets a review. The employee can rate themself first
-- (if the cycle asks for it), the direct manager rates each criterion from 1 to 5 and writes
-- strengths, what to improve and goals, HR shares the result, and the employee confirms they
-- have read it, with a comment if they want.

create table review_cycles (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  name          text not null,
  period_start  date not null,
  period_end    date not null,
  due_date      date not null,
  self_review   boolean not null default true,
  -- [{ key, label, labelEn, description, weight }] — weights add up to 100.
  criteria      jsonb not null,
  status        text not null default 'open' check (status in ('open', 'closed')),
  created_by    uuid references users(id),
  created_at    timestamptz not null default now(),
  closed_at     timestamptz,
  check (period_end >= period_start)
);
create index review_cycles_company on review_cycles (company_id, created_at desc);

create table performance_reviews (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references companies(id) on delete cascade,
  cycle_id              uuid not null references review_cycles(id) on delete cascade,
  employee_id           uuid not null references employees(id) on delete cascade,
  -- The direct manager when the cycle opened; null = HR reviews.
  reviewer_id           uuid references employees(id) on delete set null,
  -- self: waiting for the employee · manager: waiting for the manager · hr: waiting for HR to
  -- share · shared: the employee can read it · acknowledged: the employee confirmed reading it.
  status                text not null check (status in ('self', 'manager', 'hr', 'shared', 'acknowledged')),
  self_ratings          jsonb not null default '{}'::jsonb,
  self_comment          text,
  self_submitted_at     timestamptz,
  -- { "<criterion key>": { "score": 1-5, "note": "…" } }
  ratings               jsonb not null default '{}'::jsonb,
  strengths             text,
  improvements          text,
  goals                 text,
  manager_comment       text,
  overall               numeric(3, 2) check (overall between 1 and 5),
  manager_submitted_at  timestamptz,
  manager_submitted_by  uuid references users(id),
  shared_at             timestamptz,
  shared_by             uuid references users(id),
  employee_comment      text,
  acknowledged_at       timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (cycle_id, employee_id)
);
create index performance_reviews_employee on performance_reviews (employee_id, created_at desc);
create index performance_reviews_reviewer on performance_reviews (reviewer_id);

do $$
declare t text;
begin
  foreach t in array array['review_cycles', 'performance_reviews'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;
grant select, insert, update, delete on review_cycles, performance_reviews to basma_app;
