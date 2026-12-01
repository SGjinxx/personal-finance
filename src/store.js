import { SUPABASE_KEY, SUPABASE_URL } from './config.js';
import { TABLES } from './model.js';

export const cloud = globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
  global: { fetch: (input, options) => fetch(input, { ...options, cache: 'no-store' }) }
});

const PAGE_SIZE = 500;
const COLUMNS = {
  settings: 'user_id,currency,salary_day,advance_day,housing_amount,car_loan_amount,monthly_savings,categories,theme,created_at,revision',
  incomes: 'id,user_id,type,source,amount,date,comment,created_at,revision',
  expenses: 'id,user_id,category,amount,date,description,created_at,revision',
  monthly_payments: 'id,user_id,name,amount,actual_amount,month,due_date,is_paid,paid_date,kind,created_at,revision',
  savings: 'id,user_id,amount,date,type,description,created_at,revision'
};
const comparison = (left, right, key) => {
  if (['amount', 'actual_amount'].includes(key) && left != null && right != null) return Number(left) === Number(right);
  return (left ?? null) === (right ?? null);
};

function result(response) {
  if (response.error) throw response.error;
  return response.data;
}

async function pageTable(table, user) {
  const rows = [];
  let cursor;
  while (true) {
    let query = cloud.from(table).select(COLUMNS[table]).eq('user_id', user).order('id').limit(PAGE_SIZE);
    if (cursor) query = query.gt('id', cursor);
    const page = result(await query);
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
    cursor = page.at(-1).id;
  }
}

export async function load(user) {
  const [settings, ...rows] = await Promise.all([
    cloud.from('settings').select(COLUMNS.settings).eq('user_id', user).maybeSingle().then(result),
    ...TABLES.map(table => pageTable(table, user))
  ]);
  return { settings, ...Object.fromEntries(TABLES.map((table, index) => [table, rows[index]])) };
}

export async function generatePayments(user, plans) {
  if (!plans.length) return [];
  const rows = plans.map(plan => ({ ...plan, id: crypto.randomUUID(), user_id: user }));
  result(await cloud.from('monthly_payments').upsert(rows, { onConflict: 'user_id,name,month', ignoreDuplicates: true }));
  const month = rows[0].month;
  return result(await cloud.from('monthly_payments').select('*').eq('user_id', user).eq('month', month));
}

const confirmRow = row => {
  if (!row) throw new Error('Запись уже изменилась на другом устройстве. Обновите данные и откройте её заново.');
  return row;
};

export async function saveRow(user, table, id, payload, revision) {
  if (revision != null) {
    const row = result(await cloud.from(table).update(payload)
      .eq('user_id', user).eq('id', id).eq('revision', revision).select('*').maybeSingle());
    return confirmRow(row);
  }
  result(await cloud.from(table).upsert({ ...payload, id, user_id: user }, { onConflict: 'id', ignoreDuplicates: true }));
  const row = confirmRow(result(await cloud.from(table).select('*').eq('user_id', user).eq('id', id).maybeSingle()));
  if (!Object.entries(payload).every(([key, value]) => comparison(row[key], value, key))) {
    throw new Error('Запись с этим номером уже сохранена с другими значениями. Проверьте историю операций.');
  }
  return row;
}

export async function saveSettings(user, payload, revision) {
  if (revision != null) return confirmRow(result(await cloud.from('settings').update(payload)
    .eq('user_id', user).eq('revision', revision).select('*').maybeSingle()));
  return confirmRow(result(await cloud.from('settings').upsert({ ...payload, user_id: user },
    { onConflict: 'user_id', ignoreDuplicates: true }).select('*').maybeSingle()));
}

export async function removeRow(user, table, row) {
  return confirmRow(result(await cloud.from(table).delete().eq('user_id', user)
    .eq('id', row.id).eq('revision', row.revision).select('id').maybeSingle()));
}

export async function restoreBackup(data, replaceSettings, revision) {
  return result(await cloud.rpc('restore_my_finance', {
    payload: data, replace_settings: replaceSettings, settings_revision: revision ?? null
  }));
}

export function errorMessage(error) {
  if (error.code === '23505') return 'Регулярная запись за этот месяц уже существует. Обновите историю.';
  if (error.code === '40001') return 'Настройки изменились на другом устройстве. Обновите данные и повторите импорт.';
  if (error.code === '42501' || error.status === 401) return 'Supabase отклонил запрос. Проверьте сеанс и права доступа.';
  if (['PGRST202', 'PGRST204', '42703'].includes(error.code)) return 'В Supabase требуется миграция. Порядок применения указан в README.';
  if (error.code === '23514' || error.code === '22P02') return 'Supabase отклонил некорректные значения. Проверьте введённые данные.';
  if (error.code === 'invalid_credentials' || error.status === 400 && /invalid login/i.test(error.message)) {
    return 'Проверьте электронную почту и пароль.';
  }
  if (!navigator.onLine || /fetch|network|failed to load|load failed/i.test(error.message ?? '')) {
    return 'Нет связи с Supabase. Проверьте соединение и повторите действие.';
  }
  if (error instanceof Error && !error.code && !error.status) return error.message;
  return 'Запрос не выполнен. Повторите попытку после обновления данных.';
}
