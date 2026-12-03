-- Employee self-service: in-app notifications, personal documents, resignation requests.

-- ── Notifications (in the app; push can be added on top) ─────────────────────
create table notifications (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  -- Groups the list in the app: requests, pay, onboarding, documents, people.
  category   text not null check (category in ('requests', 'pay', 'onboarding', 'documents', 'people')),
  title_ar   text not null,
  title_en   text not null,
  body_ar    text,
  body_en    text,
  -- Where tapping the notification goes, e.g. 'leave', 'payslip:2026-11', 'onboarding'.
  link       text,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index notifications_user_idx on notifications (user_id, created_at desc);

-- ── Employee documents ───────────────────────────────────────────────────────
create table employee_documents (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  employee_id  uuid not null references employees(id) on delete cascade,
  kind         text not null check (kind in ('national_id', 'qualification', 'criminal_record', 'military', 'birth', 'photos', 'bank', 'contract', 'other')),
  file_name    text not null,
  mime         text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes   integer not null,
  content      bytea not null,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note  text,
  uploaded_by  uuid references users(id) on delete set null,
  reviewed_by  uuid references users(id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index employee_documents_emp_idx on employee_documents (employee_id, created_at desc);

-- ── Resignations ─────────────────────────────────────────────────────────────
create table resignations (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  employee_id   uuid not null references employees(id) on delete cascade,
  last_day      date not null,
  reason        text check (reason in ('better_offer', 'personal', 'travel_study', 'other')),
  note          text,
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'withdrawn')),
  decided_by    uuid references users(id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);
-- One open resignation per employee.
create unique index resignations_one_pending on resignations (employee_id) where status = 'pending';

do $$
declare t text;
begin
  foreach t in array array['notifications', 'employee_documents', 'resignations'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;

grant select, insert, update, delete on notifications, employee_documents, resignations to basma_app;
