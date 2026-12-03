-- The encrypted copies were filled in by the 008 step; the plain columns go.
alter table employees drop constraint if exists employees_company_id_national_id_key;
alter table employees drop column national_id, drop column bank_account;
