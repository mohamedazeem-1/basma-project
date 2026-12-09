-- Signing out other devices. Every access token carries the user's session_version; raising
-- it (new password, "sign out everywhere") makes every older token stop working at once.
alter table users add column session_version integer not null default 0;

-- Checked on every signed-in request, before the company is set, so like auth_user_by_email it
-- reads through this narrow function. It also gives the current role and employee, so a token
-- never carries a stale role.
create or replace function auth_session(p_user uuid)
returns table (company_id uuid, role text, is_active boolean, session_version integer, employee_id uuid)
language sql stable security definer set search_path = public as $$
  select u.company_id, u.role, u.is_active, u.session_version,
         (select e.id from employees e where e.user_id = u.id limit 1)
  from users u where u.id = p_user
$$;
revoke all on function auth_session(uuid) from public;
grant execute on function auth_session(uuid) to basma_app;
