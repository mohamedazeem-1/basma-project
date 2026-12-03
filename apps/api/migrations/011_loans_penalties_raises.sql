-- Loans and advances paid back from payroll, disciplinary wage deductions, salary history with
-- the annual raise, and the employee's social insurance number for the insurance file (FR-10).

alter table employees add column insurance_number text check (insurance_number ~ '^\d{4,20}$');

-- Money lent to an employee and taken back in monthly instalments. An advance is a loan of one
-- instalment. What is left = amount − instalments already in payroll runs before the month.
create table employee_loans (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  employee_id   uuid not null references employees(id) on delete cascade,
  kind          text not null check (kind in ('loan', 'advance')),
  amount        numeric(12, 2) not null check (amount > 0),
  installment   numeric(12, 2) not null check (installment > 0),
  -- First payroll month that takes an instalment (YYYY-MM).
  start_period  text not null check (start_period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  note          text,
  status        text not null default 'active' check (status in ('active', 'cancelled')),
  created_by    uuid references users(id) on delete set null,
  created_at    timestamptz not null default now(),
  check (installment <= amount)
);
create index employee_loans_employee on employee_loans (company_id, employee_id);

-- One instalment taken in one payroll run. Rewritten each time a draft run is recalculated.
create table loan_payments (
  company_id uuid not null references companies(id) on delete cascade,
  loan_id    uuid not null references employee_loans(id) on delete cascade,
  run_id     uuid not null references payroll_runs(id) on delete cascade,
  period     text not null,
  amount     numeric(12, 2) not null check (amount > 0),
  primary key (loan_id, run_id)
);
create index loan_payments_run on loan_payments (run_id);

-- A disciplinary deduction: a number of days' wage, or a fixed amount, taken in one month.
create table penalties (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references companies(id) on delete cascade,
  employee_id    uuid not null references employees(id) on delete cascade,
  incident_date  date not null,
  period         text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  reason         text not null,
  -- Days of wage, or a fixed amount: exactly one is set.
  days           numeric(4, 1) check (days > 0),
  amount         numeric(12, 2) check (amount > 0),
  -- The employee was heard / an investigation was held before the penalty.
  investigated   boolean not null default false,
  status         text not null default 'active' check (status in ('active', 'cancelled')),
  created_by     uuid references users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check ((days is null) <> (amount is null))
);
create index penalties_period on penalties (company_id, period);

-- Every pay change: the annual raise, a promotion, or an edit on the employee form.
create table salary_changes (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  employee_id      uuid not null references employees(id) on delete cascade,
  effective_date   date not null,
  kind             text not null check (kind in ('annual_raise', 'promotion', 'adjustment')),
  basic_before     numeric(12, 2) not null,
  basic_after      numeric(12, 2) not null,
  allowances_before numeric(12, 2) not null,
  allowances_after  numeric(12, 2) not null,
  insurable_before numeric(12, 2),
  insurable_after  numeric(12, 2),
  note             text,
  created_by       uuid references users(id) on delete set null,
  created_at       timestamptz not null default now()
);
create index salary_changes_employee on salary_changes (company_id, employee_id, effective_date);

do $$
declare t text;
begin
  foreach t in array array['employee_loans', 'loan_payments', 'penalties', 'salary_changes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant_isolation on %I using (company_id = app_company_id()) with check (company_id = app_company_id())', t);
  end loop;
end $$;
grant select, insert, update, delete on employee_loans, loan_payments, penalties to basma_app;
-- Salary history is append-only.
grant select, insert on salary_changes to basma_app;

alter table payroll_lines
  add column loan_deduction    numeric(12, 2) not null default 0,
  add column penalty_days      numeric(5, 1) not null default 0,
  add column penalty_deduction numeric(12, 2) not null default 0;
