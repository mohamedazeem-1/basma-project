-- Group 6: subscriptions and billing (SDLC FR-20/21/22).
--
-- Every company has one subscription row. New companies start a 14-day trial of the Pro plan
-- with no card. Prices are per active employee per month in EGP, before 14% VAT; the plans
-- themselves live in code (src/billing/plans.ts) so a price change is a reviewed deploy.
-- Payments go through Paymob; each paid invoice is queued for the ETA e-invoice system.

create table subscriptions (
  company_id      uuid primary key references companies(id) on delete cascade,
  plan            text not null check (plan in ('starter', 'basic', 'pro', 'enterprise')),
  cycle           text not null default 'monthly' check (cycle in ('monthly', 'annual')),
  -- trialing → active → past_due (a payment failed or is late) → read_only after the grace days.
  status          text not null check (status in ('trialing', 'active', 'past_due', 'read_only')),
  trial_ends_at   timestamptz,
  period_start    date,
  period_end      date,
  -- The saved card for automatic renewal (Paymob card token, encrypted), and what to show.
  card_token      bytea,
  card_masked     text,
  card_brand      text,
  failed_attempts integer not null default 0,
  next_attempt_at timestamptz,
  grace_ends_at   timestamptz,
  updated_at      timestamptz not null default now()
);

create sequence invoice_number_seq;

create table invoices (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references companies(id) on delete cascade,
  number                text not null unique,
  plan                  text not null check (plan in ('basic', 'pro', 'enterprise')),
  cycle                 text not null check (cycle in ('monthly', 'annual')),
  period_start          date not null,
  period_end            date not null,
  -- Active employees counted when the invoice was made, and how many were billed (plan minimum).
  employees             integer not null,
  billed_employees      integer not null,
  unit_price            numeric(12, 2) not null,
  subtotal              numeric(12, 2) not null,
  vat                   numeric(12, 2) not null,
  total                 numeric(12, 2) not null,
  status                text not null default 'open' check (status in ('open', 'paid', 'void')),
  kind                  text not null default 'new' check (kind in ('new', 'renewal')),
  method                text check (method in ('card', 'wallet', 'kiosk', 'bank_transfer', 'saved_card', 'manual')),
  provider_order_id     text,
  provider_txn_id       text,
  paid_at               timestamptz,
  -- Egyptian Tax Authority e-invoice: queued when paid, submitted by a later integration.
  eta_status            text not null default 'not_due' check (eta_status in ('not_due', 'pending', 'submitted', 'valid', 'rejected')),
  eta_uuid              text,
  created_at            timestamptz not null default now(),
  check (period_end > period_start)
);
create index invoices_company on invoices (company_id, created_at desc);
create unique index invoices_provider_order on invoices (provider_order_id) where provider_order_id is not null;

-- Every try to collect money: checkout links, renewals and retries.
create table payment_attempts (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references companies(id) on delete cascade,
  invoice_id        uuid not null references invoices(id) on delete cascade,
  method            text not null,
  provider_order_id text,
  status            text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  error             text,
  created_at        timestamptz not null default now()
);
create index payment_attempts_invoice on payment_attempts (invoice_id, created_at desc);

-- Gateway callbacks already handled, so a repeated callback does nothing. Not company data.
create table billing_events (
  provider    text not null,
  kind        text not null,
  external_id text not null,
  received_at timestamptz not null default now(),
  primary key (provider, kind, external_id)
);

alter table notifications drop constraint notifications_category_check;
alter table notifications add constraint notifications_category_check
  check (category in ('requests', 'pay', 'onboarding', 'documents', 'people', 'billing'));

-- Companies that already exist get the same trial as new ones.
insert into subscriptions (company_id, plan, status, trial_ends_at)
select id, 'pro', 'trialing', now() + interval '14 days' from companies
on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['subscriptions', 'invoices', 'payment_attempts'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;
grant select, insert, update, delete on subscriptions, invoices, payment_attempts to basma_app;
grant select, insert on billing_events to basma_app;
grant usage on sequence invoice_number_seq to basma_app;

-- A gateway callback names only its order: find the company and invoice it belongs to.
create or replace function billing_invoice_by_order(p_order text)
returns table (company_id uuid, invoice_id uuid)
language sql stable security definer set search_path = public as $$
  select i.company_id, i.id from invoices i where i.provider_order_id = p_order
  union all
  select a.company_id, a.invoice_id from payment_attempts a where a.provider_order_id = p_order
  limit 1
$$;

-- Companies whose subscription needs the billing job: a trial or period that ended, a retry
-- that is due, or grace days that ran out.
create or replace function billing_due(p_now timestamptz)
returns table (company_id uuid)
language sql stable security definer set search_path = public as $$
  select s.company_id from subscriptions s
  where (s.status = 'trialing' and s.trial_ends_at <= p_now)
     or (s.status = 'active' and s.plan <> 'starter' and s.period_end <= p_now::date)
     or (s.status = 'past_due' and (s.next_attempt_at <= p_now or s.grace_ends_at <= p_now))
$$;

-- The admin panel's subscriptions list.
create or replace function admin_subscriptions()
returns table (company_id uuid, name text, plan text, cycle text, status text, trial_ends_at timestamptz,
               period_end date, grace_ends_at timestamptz, has_card boolean, employees bigint,
               paid_total numeric, open_total numeric, last_paid_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, s.plan, s.cycle, s.status, s.trial_ends_at, s.period_end, s.grace_ends_at,
         s.card_token is not null,
         (select count(*) from employees e where e.company_id = c.id and e.status = 'active'),
         coalesce((select sum(i.total) from invoices i where i.company_id = c.id and i.status = 'paid'), 0),
         coalesce((select sum(i.total) from invoices i where i.company_id = c.id and i.status = 'open'), 0),
         (select max(i.paid_at) from invoices i where i.company_id = c.id)
  from companies c join subscriptions s on s.company_id = c.id
  order by c.created_at desc
$$;

revoke all on function billing_invoice_by_order(text), billing_due(timestamptz), admin_subscriptions() from public;
grant execute on function billing_invoice_by_order(text), billing_due(timestamptz), admin_subscriptions() to basma_app;
