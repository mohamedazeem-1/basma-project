-- Files (selfies, documents, CVs) move out of the database into a file store (a disk folder or an
-- S3-compatible bucket); rows keep only the file's key. Files are still encrypted before they
-- leave the API. Older rows keep their bytes in the column until `move-files` moves them.

alter table employee_documents alter column content drop not null;
alter table employee_documents add column storage_key text;
alter table employee_documents add constraint employee_documents_has_file check (content is not null or storage_key is not null);

alter table attendance_selfies alter column content drop not null;
alter table attendance_selfies add column storage_key text;
alter table attendance_selfies add constraint attendance_selfies_has_file check (content is not null or storage_key is not null);

alter table candidates add column cv_key text;

-- Keys of files whose row is gone (deleted, cascaded, purged or replaced). The API deletes
-- the files and then these rows. Only the owner and the functions below touch this table.
create table file_deletions (
  storage_key text primary key,
  queued_at   timestamptz not null default now()
);
revoke all on file_deletions from public;

-- The trigger's argument names the key column.
create or replace function queue_file_deletion() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  old_key text := to_jsonb(old) ->> tg_argv[0];
begin
  if tg_op = 'UPDATE' and old_key is not distinct from (to_jsonb(new) ->> tg_argv[0]) then
    return new;
  end if;
  if old_key is not null then
    insert into file_deletions (storage_key) values (old_key) on conflict do nothing;
  end if;
  return null;
end $$;
revoke all on function queue_file_deletion() from public;

create trigger employee_documents_file_gone after delete or update of storage_key on employee_documents
  for each row execute function queue_file_deletion('storage_key');
create trigger attendance_selfies_file_gone after delete or update of storage_key on attendance_selfies
  for each row execute function queue_file_deletion('storage_key');
create trigger candidates_file_gone after delete or update of cv_key on candidates
  for each row execute function queue_file_deletion('cv_key');

create or replace function pending_file_deletions(p_limit integer)
returns setof text language sql security definer set search_path = public as $$
  select storage_key from file_deletions order by queued_at limit p_limit
$$;
create or replace function finish_file_deletions(p_keys text[])
returns void language sql security definer set search_path = public as $$
  delete from file_deletions where storage_key = any(p_keys)
$$;
revoke all on function pending_file_deletions(integer), finish_file_deletions(text[]) from public;
grant execute on function pending_file_deletions(integer), finish_file_deletions(text[]) to basma_app;
