-- Uploaded files kept inside the database (FILES_PROVIDER=database), for hosts with no lasting
-- disk and no bucket (for example Render with Neon). The API encrypts every file before it gets
-- here, and only the API makes or reads keys, from rows that row-level security already allowed.
-- Backups of the database include these files.
create table if not exists stored_files (
  key text primary key check (key ~ '^[0-9a-f-]{36}/[a-z-]+/[0-9a-f-]{36}$'),
  data bytea not null,
  created_at timestamptz not null default now()
);
grant select, insert, delete on stored_files to basma_app;
