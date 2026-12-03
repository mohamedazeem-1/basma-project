-- Audit log, and encrypted columns for sensitive employee data (data protection law 151/2020).

-- ── Audit log ────────────────────────────────────────────────────────────────
-- Who changed a salary, approved a payroll, changed a company setting or exported personal data,
-- and when. Rows can only be added: updates and deletes are refused even for the table owner,
-- and each row carries a hash of the one before it (per company), so a row removed or edited
-- directly in the database shows up in audit_verify().
--
-- company_id has no foreign key on purpose: the log outlives the records it talks about.
create table audit_log (
  id            bigserial primary key,
  company_id    uuid not null,
  seq           bigint not null,
  at            timestamptz not null default now(),
  actor_user_id uuid,
  actor_name    text,
  actor_role    text,
  action        text not null,
  entity        text not null,
  entity_id     text,
  entity_label  text,
  changes       jsonb,
  prev_hash     bytea,
  hash          bytea not null,
  unique (company_id, seq)
);
create index audit_log_entity on audit_log (company_id, entity, entity_id, seq desc);
create index audit_log_company_at on audit_log (company_id, at desc);

create or replace function audit_row_payload(r audit_log) returns bytea
language sql immutable as $$
  select convert_to(concat_ws('|',
    r.seq, r.company_id, coalesce(r.actor_user_id::text, ''), coalesce(r.actor_name, ''), coalesce(r.actor_role, ''),
    r.action, r.entity, coalesce(r.entity_id, ''), coalesce(r.entity_label, ''), coalesce(r.changes::text, ''),
    to_char(r.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')), 'UTF8')
$$;

create or replace function audit_log_chain() returns trigger
language plpgsql as $$
declare last audit_log;
begin
  -- One writer at a time per company, so seq and the hash chain stay in order.
  perform pg_advisory_xact_lock(hashtext('audit_log:' || new.company_id::text));
  select * into last from audit_log where company_id = new.company_id order by seq desc limit 1;
  new.seq := coalesce(last.seq, 0) + 1;
  new.at := now();
  new.prev_hash := last.hash;
  if new.actor_user_id is not null and new.actor_name is null then
    select full_name into new.actor_name from users where id = new.actor_user_id;
  end if;
  new.hash := sha256(coalesce(new.prev_hash, ''::bytea) || audit_row_payload(new));
  return new;
end $$;
create trigger audit_log_chain before insert on audit_log for each row execute function audit_log_chain();

create or replace function audit_log_frozen() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_log rows cannot be changed or deleted' using errcode = 'insufficient_privilege';
end $$;
create trigger audit_log_frozen before update or delete on audit_log for each row execute function audit_log_frozen();

-- The platform rule-pack log was append-only by grants only; make it the same as audit_log.
create trigger rule_changes_frozen before update or delete on rule_changes for each row execute function audit_log_frozen();

alter table audit_log enable row level security;
create policy tenant_isolation on audit_log using (company_id = app_company_id()) with check (company_id = app_company_id());
grant select, insert on audit_log to basma_app;
grant usage on sequence audit_log_id_seq to basma_app;

-- Recomputes the chain for the current company. Returns the first row that doesn't match, or
-- nothing when the log is intact.
create or replace function audit_verify() returns table (checked bigint, broken_seq bigint)
language plpgsql stable as $$
declare
  r audit_log;
  prev bytea := null;
  expected_seq bigint := 1;
  n bigint := 0;
begin
  for r in select * from audit_log where company_id = app_company_id() order by seq loop
    n := n + 1;
    if r.seq <> expected_seq
       or r.prev_hash is distinct from prev
       or r.hash <> sha256(coalesce(prev, ''::bytea) || audit_row_payload(r)) then
      return query select n, r.seq;
      return;
    end if;
    prev := r.hash;
    expected_seq := expected_seq + 1;
  end loop;
  return query select n, null::bigint;
end $$;
grant execute on function audit_verify() to basma_app;

-- ── Encrypted employee fields ─────────────────────────────────────────────────
-- The API encrypts these (AES-256-GCM, src/common/crypto.ts); the database never sees the key.
-- national_id_idx is a keyed hash used only for the uniqueness check. Existing values are moved
-- across by the migration runner right after this file, and 009 drops the plain columns.
alter table employees
  add column national_id_enc  bytea,
  add column national_id_idx  bytea,
  add column bank_account_enc bytea;
create unique index employees_national_id_idx on employees (company_id, national_id_idx);

-- Files (selfies, documents, CVs) are encrypted in place in their existing bytea columns.
