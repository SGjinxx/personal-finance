import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

if (!process.argv[2]) throw new Error('Pass the path to @electric-sql/pglite/dist/index.js.');
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2])));
const db = new PGlite();
const userA = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const userB = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const id = index => '11111111-1111-4111-8111-' + String(index).padStart(12, '0');
const owner = user => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user}', false); set role authenticated`);

try {
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon;
    create table public.incomes (id uuid primary key default gen_random_uuid(), user_id uuid not null, type text not null, amount numeric(12,2), date date, comment text, created_at timestamptz default now());
    create table public.expenses (id uuid primary key default gen_random_uuid(), user_id uuid not null, category text, amount numeric(12,2), date date, description text, created_at timestamptz default now());
    create table public.monthly_payments (id uuid primary key default gen_random_uuid(), user_id uuid not null, name text, amount numeric(12,2), month date, due_date date, is_paid boolean default false, paid_date date, created_at timestamptz default now(), unique (user_id,name,month));
    create table public.savings (id uuid primary key default gen_random_uuid(), user_id uuid not null, amount numeric(12,2), date date, type text, description text, created_at timestamptz default now());
    create table public.settings (user_id uuid primary key, currency text default 'RUB', salary_day integer default 10, advance_day integer default 25, housing_amount numeric(12,2), car_loan_amount numeric(12,2), monthly_savings numeric(12,2) default 5000, categories jsonb, theme text default 'dark', created_at timestamptz default now());
    do $$ declare tab text; begin
      foreach tab in array array['incomes','expenses','monthly_payments','savings','settings'] loop
        execute format('alter table public.%I enable row level security', tab);
        execute format('create policy owner_access on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', tab);
        execute format('grant select, insert, update, delete on public.%I to authenticated', tab);
      end loop;
    end $$;
    insert into public.monthly_payments (user_id,name,amount,month,due_date,is_paid)
      values ('${userA}','Копилка',5000,'2026-11-01','2026-11-25',true);
  `);
  const migration = await readFile('supabase/migrations/001_my_finance.sql', 'utf8');
  await db.exec(migration);
  assert.equal((await db.query('select kind from monthly_payments')).rows[0].kind, 'savings');
  assert.equal((await db.query("select count(*)::int as count from pg_policies where policyname = 'owner_access'")).rows[0].count, 5);

  const recurring = `insert into incomes (user_id,type,amount,date) values ('${userA}','salary',40000,'2026-12-10')`;
  await owner(userA);
  await db.exec(recurring);
  await assert.rejects(db.exec(recurring), { code: '23505' });
  await db.exec(`insert into incomes (user_id,type,source,amount,date) values
    ('${userA}','other','tutoring',700,'2026-12-02'), ('${userA}','other','tutoring',800,'2026-12-02')`);
  const monthly = `insert into monthly_payments (user_id,name,amount,month,due_date,kind) values
    ('${userA}','Копилка',5000,'2026-12-01','2026-12-25','savings') on conflict (user_id,name,month) do nothing`;
  await db.exec(monthly);
  await db.exec(monthly);
  assert.equal((await db.query("select count(*)::int as count from monthly_payments where month = '2026-12-01'")).rows[0].count, 1);
  assert.equal((await db.query("update monthly_payments set is_paid=true,actual_amount=4750,paid_date='2026-12-07' where month='2026-12-01' and revision=0 returning revision")).rows[0].revision, 1);
  assert.equal((await db.query("delete from monthly_payments where month='2026-12-01' and revision=0 returning id")).rows.length, 0);

  const payload = {
    incomes: [], expenses: [{ id: id(1), user_id: userB, category: 'Продукты', amount: '123.45', date: '2026-12-01' }],
    monthly_payments: [], savings: [],
    settings: { salary_day: 10, advance_day: 25, housing_amount: 0, car_loan_amount: 0, monthly_savings: 5000, categories: {} }
  };
  const restore = async (data, settings = false, revision = null) =>
    (await db.query('select restore_my_finance($1::jsonb,$2,$3) as result', [JSON.stringify(data), settings, revision])).rows[0].result;
  assert.deepEqual(await restore(payload, true), { incomes: 0, expenses: 1, monthly_payments: 0, savings: 0, settings: 1 });
  assert.equal((await db.query('select user_id from expenses')).rows[0].user_id, userA);
  assert.equal((await restore(payload)).expenses, 0);
  assert.equal((await restore(payload, true, 0)).settings, 1);
  await assert.rejects(restore({ ...payload, expenses: [{ ...payload.expenses[0], id: id(4) }] }, true, 0), { code: '40001' });
  await assert.rejects(restore({
    ...payload, expenses: [{ ...payload.expenses[0], id: id(2) }],
    monthly_payments: [{ id: id(3), name: 'Копилка', amount: 5000, month: '2026-12-01', due_date: '2026-12-25', is_paid: false, kind: 'savings' }]
  }), { code: '23505' });
  assert.equal((await db.query('select count(*)::int as count from expenses')).rows[0].count, 1);
  assert.equal((await db.query("select count(*)::int as count from incomes where source='tutoring'")).rows[0].count, 2);

  await owner(userB);
  for (const table of ['incomes', 'expenses', 'monthly_payments', 'savings', 'settings']) {
    assert.deepEqual((await db.query(`select * from ${table}`)).rows, []);
  }
  assert.equal((await db.query(`update expenses set amount=1 where id='${id(1)}' returning id`)).rows.length, 0);
  assert.equal((await db.query(`delete from expenses where id='${id(1)}' returning id`)).rows.length, 0);
  await assert.rejects(db.exec(`insert into expenses (user_id, category) values ('${userA}', 'Попытка')`), { code: '42501' });
  await db.exec(`insert into incomes (user_id,type,amount,date) values ('${userB}','salary',30000,'2026-12-10')`);
  await db.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
  await assert.rejects(db.query('select * from expenses'), { code: '42501' });
  await assert.rejects(restore(payload), { code: '42501' });
  console.log('PASS: migration, legacy rows, uniqueness, revisions, atomic restore, and owner/anon RLS.');
} finally {
  await db.close();
}
