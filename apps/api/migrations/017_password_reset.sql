-- "Forgot password": a one-time link by email.
--
-- Only a keyed hash of the token is kept, so a leaked table does not give working links. The
-- row is looked up before the company is known (the person is signed out), so like
-- phone_login_codes it has no row-level security; it holds nothing but ids and a hash.
create table password_reset_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  company_id  uuid not null references companies(id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index password_reset_tokens_user_idx on password_reset_tokens (user_id, created_at desc);

grant select, insert, update, delete on password_reset_tokens to basma_app;
