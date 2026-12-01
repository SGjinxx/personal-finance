begin;

-- Existing rows are kept. Resolve any legacy duplicates before creating the index.
do $$
begin
  if exists (
    select 1 from public.incomes
    where type in ('salary', 'advance')
    group by user_id, type, date_trunc('month', date::timestamp)
    having count(*) > 1
  ) then
    raise exception 'Existing salary or advance duplicates. Review them before applying this migration.';
  end if;
end $$;

alter table public.incomes add column if not exists source text;
alter table public.monthly_payments add column if not exists actual_amount numeric(12,2);
alter table public.monthly_payments add column if not exists kind text;
update public.monthly_payments
set kind = case when lower(trim(name)) = 'копилка' then 'savings' else 'expense' end
where kind is null;
alter table public.monthly_payments alter column kind set default 'expense';
alter table public.monthly_payments alter column kind set not null;

alter table public.incomes
  add constraint mf_income_source check (
    source is null or (type = 'other' and source in ('tutoring', 'bonus', 'side_job', 'gift', 'other'))
  );
alter table public.monthly_payments
  add constraint mf_payment_kind check (kind in ('expense', 'savings')),
  add constraint mf_payment_actual check (
    actual_amount is null or (is_paid and actual_amount > 0)
  );

create unique index if not exists mf_regular_income_month
on public.incomes (user_id, type, (date_trunc('month', date::timestamp)))
where type in ('salary', 'advance');

create or replace function public.mf_bump_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  return new;
end $$;
revoke all on function public.mf_bump_revision() from public;

do $$
declare table_name text;
begin
  foreach table_name in array array['incomes','expenses','monthly_payments','savings','settings'] loop
    execute format('alter table public.%I add column if not exists revision bigint not null default 0', table_name);
    execute format('create trigger mf_revision before update on public.%I for each row execute function public.mf_bump_revision()', table_name);
  end loop;
end $$;

-- Runs as the signed-in caller and preserves each table's owner_access RLS.
-- The transaction either imports every new row or imports none.
create or replace function public.restore_my_finance(
  payload jsonb,
  replace_settings boolean default false,
  settings_revision bigint default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  inserted_incomes integer;
  inserted_expenses integer;
  inserted_payments integer;
  inserted_savings integer;
  saved_settings integer := 0;
  config public.settings;
begin
  if owner_id is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(payload), '') <> 'object'
    or coalesce(jsonb_typeof(payload->'incomes'), '') <> 'array'
    or coalesce(jsonb_typeof(payload->'expenses'), '') <> 'array'
    or coalesce(jsonb_typeof(payload->'monthly_payments'), '') <> 'array'
    or coalesce(jsonb_typeof(payload->'savings'), '') <> 'array' then
    raise exception 'Invalid backup' using errcode = '23514';
  end if;

  if exists (
    select 1 from jsonb_populate_recordset(null::public.incomes, payload->'incomes') i
    where i.id is null or i.date is null or i.amount is null or i.amount <= 0
      or i.type is null or i.type not in ('salary','advance','other') or length(i.comment) > 240
  ) or exists (
    select 1 from jsonb_populate_recordset(null::public.expenses, payload->'expenses') e
    where e.id is null or e.date is null or e.amount is null or e.amount <= 0
      or coalesce(length(trim(e.category)), 0) not between 1 and 60 or length(e.description) > 240
  ) or exists (
    select 1 from jsonb_populate_recordset(null::public.monthly_payments, payload->'monthly_payments') p
    where p.id is null or p.month is null or p.due_date is null
      or p.month <> date_trunc('month', p.due_date::timestamp)::date
      or p.amount is null or p.amount < 0 or p.is_paid is null
      or coalesce(length(trim(p.name)), 0) not between 1 and 60
      or (p.is_paid and (p.paid_date is null or coalesce(p.actual_amount, p.amount) <= 0))
      or (not p.is_paid and (p.paid_date is not null or p.actual_amount is not null))
  ) or exists (
    select 1 from jsonb_populate_recordset(null::public.savings, payload->'savings') s
    where s.id is null or s.date is null or s.amount is null or s.amount <= 0
      or s.type is null or s.type not in ('deposit','withdrawal') or length(s.description) > 240
  ) then
    raise exception 'Invalid backup row' using errcode = '23514';
  end if;

  insert into public.incomes (id, user_id, type, source, amount, date, comment)
  select i.id, owner_id, i.type, i.source, i.amount, i.date, i.comment
  from jsonb_populate_recordset(null::public.incomes, payload->'incomes') i
  on conflict (id) do nothing;
  get diagnostics inserted_incomes = row_count;

  insert into public.expenses (id, user_id, category, amount, date, description)
  select e.id, owner_id, e.category, e.amount, e.date, e.description
  from jsonb_populate_recordset(null::public.expenses, payload->'expenses') e
  on conflict (id) do nothing;
  get diagnostics inserted_expenses = row_count;

  insert into public.monthly_payments (id, user_id, name, amount, actual_amount, month, due_date, is_paid, paid_date, kind)
  select p.id, owner_id, p.name, p.amount, p.actual_amount, p.month, p.due_date, p.is_paid, p.paid_date, p.kind
  from jsonb_populate_recordset(null::public.monthly_payments, payload->'monthly_payments') p
  on conflict (id) do nothing;
  get diagnostics inserted_payments = row_count;

  insert into public.savings (id, user_id, amount, date, type, description)
  select s.id, owner_id, s.amount, s.date, s.type, s.description
  from jsonb_populate_recordset(null::public.savings, payload->'savings') s
  on conflict (id) do nothing;
  get diagnostics inserted_savings = row_count;

  if replace_settings and jsonb_typeof(payload->'settings') = 'object' then
    config := jsonb_populate_record(null::public.settings, payload->'settings');
    if config.salary_day is null or config.salary_day not between 1 and 31
      or config.advance_day is null or config.advance_day not between 1 and 31
      or config.housing_amount is null or config.housing_amount < 0
      or config.car_loan_amount is null or config.car_loan_amount < 0
      or config.monthly_savings is null or config.monthly_savings < 0
      or coalesce(jsonb_typeof(config.categories), '') <> 'object' then
      raise exception 'Invalid backup settings' using errcode = '23514';
    end if;
    if settings_revision is null then
      insert into public.settings (user_id, currency, salary_day, advance_day, housing_amount, car_loan_amount, monthly_savings, categories, theme)
      values (owner_id, 'RUB', config.salary_day, config.advance_day, config.housing_amount, config.car_loan_amount,
        config.monthly_savings, config.categories, 'dark')
      on conflict (user_id) do nothing;
    else
      update public.settings set currency = 'RUB', salary_day = config.salary_day, advance_day = config.advance_day,
        housing_amount = config.housing_amount, car_loan_amount = config.car_loan_amount,
        monthly_savings = config.monthly_savings, categories = config.categories, theme = 'dark'
      where user_id = owner_id and revision = settings_revision;
    end if;
    get diagnostics saved_settings = row_count;
    if saved_settings <> 1 then
      raise exception 'Settings changed' using errcode = '40001';
    end if;
  end if;

  return jsonb_build_object('incomes', inserted_incomes, 'expenses', inserted_expenses,
    'monthly_payments', inserted_payments, 'savings', inserted_savings, 'settings', saved_settings);
end $$;
revoke all on function public.restore_my_finance(jsonb, boolean, bigint) from public, anon;
grant execute on function public.restore_my_finance(jsonb, boolean, bigint) to authenticated;

notify pgrst, 'reload schema';
commit;
