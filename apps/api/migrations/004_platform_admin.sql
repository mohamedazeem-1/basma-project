-- Basma's own staff (the platform admin panel): they edit the country rule packs and see the
-- list of companies. They are not users of any company and sign in separately.

create table platform_admins (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  full_name     text not null,
  password_hash text not null,
  -- Two-factor sign-in is always on for platform admins: they change figures every company uses.
  totp_secret   text not null,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);
create unique index platform_admins_email on platform_admins (lower(email));

-- Every change to a rule pack, with who made it and why. Never updated or deleted.
create table rule_changes (
  id             uuid primary key default gen_random_uuid(),
  country        char(2) not null,
  kind           text not null,
  effective_from date not null,
  action         text not null check (action in ('add', 'remove', 'review')),
  data           jsonb,
  source         text,
  note           text,
  admin_id       uuid references platform_admins(id) on delete set null,
  at             timestamptz not null default now()
);
create index rule_changes_country_at on rule_changes (country, at desc);

-- An entry that has started applying is frozen: payslips were calculated with it. Only its
-- review flag may change. A correction is a new dated entry. Entries that start in the
-- future (scheduled) can still be removed.
create or replace function rule_entries_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.effective_from <= current_date then
      raise exception 'rule entry %/% from % is in force and cannot be removed', old.country, old.kind, old.effective_from
        using errcode = 'check_violation';
    end if;
    return old;
  end if;
  if old.effective_from <= current_date
     and (new.country, new.kind, new.effective_from, new.data, new.source)
         is distinct from (old.country, old.kind, old.effective_from, old.data, old.source) then
    raise exception 'rule entry %/% from % is in force and cannot be changed', old.country, old.kind, old.effective_from
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger rule_entries_guard before update or delete on rule_entries
  for each row execute function rule_entries_guard();

-- The companies list for the admin panel. Companies are protected by row-level security,
-- so this narrow function (owned by the table owner) returns only summary figures.
create or replace function admin_companies()
returns table (id uuid, name text, name_en text, slug text, created_at timestamptz,
               employees bigint, users bigint, last_payroll text, open_jobs bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.name_en, c.slug, c.created_at,
         (select count(*) from employees e where e.company_id = c.id and e.status = 'active'),
         (select count(*) from users u where u.company_id = c.id and u.is_active),
         (select max(p.period) from payroll_runs p where p.company_id = c.id),
         (select count(*) from jobs j where j.company_id = c.id and j.status = 'open')
  from companies c
  order by c.created_at desc
$$;

revoke all on function admin_companies() from public;
grant execute on function admin_companies() to basma_app;
grant select on platform_admins to basma_app;
grant update (last_login_at) on platform_admins to basma_app;
grant select, insert on rule_changes to basma_app;
grant insert, update, delete on rule_entries to basma_app;
