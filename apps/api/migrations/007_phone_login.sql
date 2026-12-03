-- Sign-in with a mobile number and a one-time code by SMS (screen 04-mobile-employee/01-login).
--
-- Numbers are matched against employees.phone, which HR types in any common Egyptian form
-- (01012345678, +20 10 1234 5678, Arabic digits). normalize_eg_phone turns them all into
-- 2010xxxxxxxx; anything that is not an Egyptian mobile number becomes null.

create or replace function normalize_eg_phone(p text)
returns text language sql immutable as $$
  select case
    when d ~ '^00201[0125][0-9]{8}$' then substr(d, 3)
    when d ~ '^201[0125][0-9]{8}$' then d
    when d ~ '^01[0125][0-9]{8}$' then '2' || d
    else null
  end
  from (select regexp_replace(translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g') as d) x
$$;

-- Like auth_user_by_email: sign-in runs before the company is known, so it reads through this
-- narrow function rather than past row-level security. Only active people with a login.
create or replace function auth_users_by_phone(p_phone text)
returns table (id uuid, company_id uuid, totp_secret text, totp_enabled boolean)
language sql stable security definer set search_path = public as $$
  select u.id, u.company_id, u.totp_secret, u.totp_enabled
  from employees e join users u on u.id = e.user_id
  where e.status = 'active' and u.is_active and normalize_eg_phone(e.phone) = p_phone
$$;
revoke all on function auth_users_by_phone(text) from public;
grant execute on function auth_users_by_phone(text) to basma_app;

-- One row per code sent. Only a keyed hash of the code is kept. Not tied to a company, so
-- no row-level security; it holds nothing but a phone number and a hash.
create table phone_login_codes (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null,
  code_hash   text not null,
  expires_at  timestamptz not null,
  attempts    integer not null default 0,
  consumed_at timestamptz,
  created_at  timestamptz not null default now()
);
create index phone_login_codes_phone_idx on phone_login_codes (phone, created_at desc);

grant select, insert, update, delete on phone_login_codes to basma_app;
