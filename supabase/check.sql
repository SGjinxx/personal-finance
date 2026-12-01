-- Read-only diagnostics for the project's SQL Editor.
select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('incomes','expenses','monthly_payments','savings','settings');

select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('incomes','expenses','monthly_payments','savings','settings')
order by tablename, policyname;

select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon','authenticated')
  and table_name in ('incomes','expenses','monthly_payments','savings','settings')
order by grantee, table_name, privilege_type;

select type, date_trunc('month', date::timestamp)::date as month, count(*) as duplicate_count
from public.incomes where type in ('salary','advance')
group by user_id, type, date_trunc('month', date::timestamp)
having count(*) > 1;
