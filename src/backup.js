import { BASE_PLANS, TABLES, encodeSettings, monthOf, readAmount, readDate, readDay, readText, settingsOf, today } from './model.js';

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sources = ['tutoring', 'bonus', 'side_job', 'gift', 'other'];
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
const isObject = item => Boolean(item && typeof item === 'object' && !Array.isArray(item));

function normalizeSettings(row) {
  requireValue(isObject(row), 'Настройки в копии повреждены.');
  const settings = settingsOf(row);
  for (const key of ['housing_amount', 'car_loan_amount', 'monthly_savings']) settings[key] = readAmount(settings[key], true);
  for (const key of ['salary_day', 'advance_day']) settings[key] = readDay(settings[key]);
  settings.categories = [...new Set(settings.categories.map(category => readText(category, 60, true)))];
  settings.limits = Object.fromEntries(Object.entries(settings.limits).map(([name, amount]) =>
    [readText(name, 60, true), readAmount(amount)]));
  settings.paymentDays = Object.fromEntries(BASE_PLANS.filter(plan => Object.hasOwn(settings.paymentDays, plan.name))
    .map(plan => [plan.name, readDay(settings.paymentDays[plan.name])]));
  const names = new Set(BASE_PLANS.map(plan => plan.name.toLowerCase()));
  settings.extra = settings.extra.map(item => {
    const name = readText(item.name, 60, true);
    requireValue(!names.has(name.toLowerCase()), 'В копии повторяется название платежа.');
    names.add(name.toLowerCase());
    return { name, day: readDay(item.day), amount: readAmount(item.amount) };
  });
  return encodeSettings(settings);
}

function normalizeRow(table, row) {
  requireValue(isObject(row) && typeof row.id === 'string' && uuidPattern.test(row.id), 'В копии есть запись без корректного UUID.');
  const id = row.id.toLowerCase();
  const amount = readAmount(row.amount, table === 'monthly_payments');
  if (table === 'monthly_payments') {
    const name = readText(row.name, 60, true);
    const month = readDate(row.month);
    const due_date = readDate(row.due_date);
    requireValue(month === monthOf(month) && monthOf(due_date) === month, 'Дата платежа должна входить в его плановый месяц.');
    requireValue(typeof row.is_paid === 'boolean', 'В копии неверный статус платежа.');
    const kind = row.kind ?? (name.toLowerCase() === 'копилка' ? 'savings' : 'expense');
    requireValue(['expense', 'savings'].includes(kind), 'В копии неверный тип платежа.');
    const paid_date = row.is_paid ? readDate(row.paid_date ?? due_date) : null;
    return { id, name, amount, month, due_date, kind, is_paid: row.is_paid, paid_date,
      actual_amount: row.is_paid ? readAmount(row.actual_amount ?? amount) : null };
  }
  const date = readDate(row.date);
  if (table === 'incomes') {
    requireValue(['salary', 'advance', 'other'].includes(row.type), 'В копии неверный тип дохода.');
    const source = row.type === 'other' ? (row.source ?? 'other') : null;
    requireValue(source === null || sources.includes(source), 'В копии неверный источник дохода.');
    return { id, amount, date, type: row.type, source, comment: readText(row.comment ?? '') };
  }
  const description = readText(row.description ?? '');
  if (table === 'expenses') return { id, amount, date, category: readText(row.category, 60, true), description };
  requireValue(['deposit', 'withdrawal'].includes(row.type), 'В копии неверный тип накоплений.');
  return { id, amount, date, type: row.type, description };
}

export function readBackup(input) {
  const value = JSON.parse(input);
  requireValue(isObject(value) && value.format === 'my-finance' && value.version === 1 && isObject(value.data),
    'Выберите JSON-копию My Finance версии 1.');
  const data = {};
  for (const table of TABLES) {
    requireValue(Array.isArray(value.data[table]), 'В копии отсутствуют обязательные разделы.');
    const ids = new Set();
    const recurring = new Set();
    data[table] = value.data[table].map((raw, index) => {
      try {
        const row = normalizeRow(table, raw);
        requireValue(!ids.has(row.id), 'Повторяющийся UUID.');
        ids.add(row.id);
        const key = table === 'monthly_payments' ? JSON.stringify([row.month, row.name]) :
          table === 'incomes' && row.type !== 'other' ? monthOf(row.date) + row.type : null;
        requireValue(!key || !recurring.has(key), 'Повторяющаяся регулярная запись.');
        if (key) recurring.add(key);
        return row;
      } catch (error) {
        throw new Error(`Раздел ${table}, строка ${index + 1}. ${error.message}`);
      }
    });
  }
  return { ...data, settings: value.data.settings == null ? null : normalizeSettings(value.data.settings) };
}

export function writeBackup(data) {
  const keep = row => {
    const { user_id, created_at, revision, ...copy } = row;
    return copy;
  };
  return JSON.stringify({
    format: 'my-finance', version: 1, exported_at: today(),
    data: {
      ...Object.fromEntries(TABLES.map(table => [table, data[table].map(keep)])),
      settings: data.settings ? keep(data.settings) : null
    }
  }, null, 2);
}
