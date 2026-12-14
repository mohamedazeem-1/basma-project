-- Tasks: the owner, HR or a manager gives work to an employee (or an employee writes their own),
-- and it moves new → doing → review → done. What was done and said is kept in task_events.

create table tasks (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  title        text not null,
  details      text,
  -- The website or project it belongs to, in the company's own words.
  project      text,
  link         text,
  priority     text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  due_date     date,
  status       text not null default 'todo' check (status in ('todo', 'doing', 'review', 'done')),
  employee_id  uuid not null references employees(id) on delete cascade,
  created_by   uuid references users(id) on delete set null,
  started_at   timestamptz,
  finished_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index tasks_employee on tasks (employee_id, status);
create index tasks_company on tasks (company_id, status, due_date);

create table task_events (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  task_id     uuid not null references tasks(id) on delete cascade,
  user_id     uuid references users(id) on delete set null,
  -- 'comment' (body) or the status it moved to, with an optional note in body.
  kind        text not null check (kind in ('comment', 'todo', 'doing', 'review', 'done')),
  body        text,
  created_at  timestamptz not null default clock_timestamp()
);
create index task_events_task on task_events (task_id, created_at);

do $$
declare t text;
begin
  foreach t in array array['tasks', 'task_events'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;
grant select, insert, update, delete on tasks, task_events to basma_app;
