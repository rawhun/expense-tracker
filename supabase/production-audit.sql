-- Read-only launch audit. Run manually against the intended project as an
-- authorized database operator; this does not alter data or permissions.
-- Results contain counts/metadata only, not the user's financial records.
-- Existing production data should be backed up before any optional schema
-- migration. The app does not require any new columns or migrations.
begin transaction read only;

select c.relname as table_name, c.relrowsecurity as row_security_enabled,
  c.relforcerowsecurity as row_security_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('users','expenses','goals')
order by c.relname;

select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename in ('users','expenses','goals')
order by tablename, policyname;

select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('users','expenses','goals')
  and grantee in ('PUBLIC','anon','authenticated')
order by table_name, grantee, privilege_type;

select 'profiles with invalid display currency or name' as check_name, count(*) as invalid_rows
from public.users
where currency is null or currency not in ('INR','USD','EUR','GBP')
  or length(coalesce(name,'')) > 80
union all
select 'expenses with invalid amount, description, category, payment method or note', count(*)
from public.expenses
where amount is null or amount <= 0 or amount::text in ('NaN','Infinity','-Infinity')
  or length(coalesce(merchant,'')) > 160 or length(coalesce(category,'')) > 80
  or length(coalesce(payment_method,'')) > 80 or length(coalesce(notes,'')) > 1000
  or date is null or not isfinite(date)
union all
select 'goals with invalid amounts, title or deadline', count(*)
from public.goals
where target_amount is null or target_amount <= 0 or current_amount < 0
  or target_amount::text in ('NaN','Infinity','-Infinity')
  or current_amount::text in ('NaN','Infinity','-Infinity')
  or length(btrim(title)) not between 1 and 120
  or (deadline is not null and not isfinite(deadline));

-- Expected for fresh-install.sql: all three tables have RLS enabled;
-- owner-scoped authenticated policies; no anonymous table grants; and zero
-- invalid rows. A bespoke schema or historical data may require review.
rollback;
