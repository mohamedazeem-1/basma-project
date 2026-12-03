-- Consent for location and selfie at check-in (screen 04-mobile-employee/03-consent), and the selfies.
--
-- An employee who agrees punches by GPS with a selfie. One who declines punches by the office QR
-- code only, so no location or photo is taken. They can change their answer from the app.

create table attendance_consents (
  employee_id    uuid primary key references employees(id) on delete cascade,
  company_id     uuid not null references companies(id) on delete cascade,
  granted        boolean not null,
  -- Which wording the employee saw, so a later change to the text can ask again.
  policy_version text not null,
  decided_at     timestamptz not null default now()
);

-- One selfie per check-in event. Only the employee's manager, HR and the employee can see it,
-- and it is deleted after 90 days (purge_expired_selfies).
create table attendance_selfies (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  event_id    uuid not null unique references attendance_events(id) on delete cascade,
  mime        text not null check (mime in ('image/jpeg', 'image/png')),
  size_bytes  integer not null,
  content     bytea not null,
  created_at  timestamptz not null default now()
);
create index attendance_selfies_created_idx on attendance_selfies (created_at);

do $$
declare t text;
begin
  foreach t in array array['attendance_consents', 'attendance_selfies'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;

grant select, insert, update, delete on attendance_consents, attendance_selfies to basma_app;

-- Retention runs across all companies, so it goes through this narrow function instead of RLS.
create or replace function purge_expired_selfies()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from attendance_selfies where created_at < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function purge_expired_selfies() from public;
grant execute on function purge_expired_selfies() to basma_app;
