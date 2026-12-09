-- Which terms of service and privacy policy the owner accepted when the company signed up.
-- Companies from before this have nulls; they are asked when the terms next change.
alter table companies add column terms_version text;
alter table companies add column terms_accepted_at timestamptz;
