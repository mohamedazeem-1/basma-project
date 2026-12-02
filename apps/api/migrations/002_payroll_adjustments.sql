-- One-off inputs (overtime hours, bonus, deductions) used for a run, so recalculating
-- after editing one employee keeps everyone else's.
alter table payroll_runs add column adjustments jsonb not null default '[]'::jsonb;
