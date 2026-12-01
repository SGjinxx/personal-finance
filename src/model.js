export const CATEGORIES = [
  'Продукты', 'Кафе и доставка', 'Топливо', 'Обслуживание автомобиля',
  'Бытовые расходы', 'Здоровье', 'Одежда', 'Связь и интернет',
  'Подписки', 'Развлечения', 'Подарки', 'Прочее'
];
export const INCOMES = {
  salary: 'Зарплата', advance: 'Аванс', tutoring: 'Репетиторство',
  bonus: 'Премия', side_job: 'Подработка', gift: 'Подарок', other: 'Прочие поступления'
};
export const TYPES = {
  expense: 'Расход', income: 'Доход', payment: 'Обязательный платёж',
  deposit: 'Пополнение', withdrawal: 'Снятие'
};
export const TABLES = ['incomes', 'expenses', 'monthly_payments', 'savings'];
export const COLORS = ['#69eab0', '#a4b5ff', '#f9a584', '#7cdcea', '#c9e784', '#c496ec', '#f4cd84', '#ef8bad'];
const moneyFormatter = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const monthFormatter = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekdayFormatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', timeZone: 'UTC' });

export const iso = date => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
export const today = () => iso(new Date());
export const toDate = date => new Date(date + 'T00:00:00Z');
export const monthOf = date => date.slice(0, 7) + '-01';
export const yearOf = date => date.slice(0, 4);
export const shiftMonth = (month, delta) => {
  const date = toDate(monthOf(month));
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 10);
};
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
export const scheduleDate = (month, day) => {
  const length = daysBetween(monthOf(month), shiftMonth(month, 1));
  return month.slice(0, 7) + '-' + String(Math.min(day, length)).padStart(2, '0');
};
export const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1);
export const monthLabel = month => capitalize(monthFormatter.format(toDate(month)).replace(/\s*г\.$/, ''));
export const dateLabel = date => dateFormatter.format(toDate(date));
export const weekdayLabel = date => weekdayFormatter.format(toDate(date));
export const rub = amount => moneyFormatter.format(amount / 100) + ' ₽';
export const signedRub = (amount, positive) => (positive ? '+' : '−') + rub(amount);
export const cents = amount => Math.round(Number(amount || 0) * 100);
export const units = amount => (amount / 100).toFixed(2);

export function readAmount(input, allowZero = false) {
  const value = String(input ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value) || (!allowZero && Number(value) <= 0)) {
    throw new Error(allowZero ? 'Укажите сумму от 0 ₽ с точностью до копейки.' : 'Укажите сумму больше 0 ₽ с точностью до копейки.');
  }
  return units(cents(value));
}

export function readDate(value) {
  if (typeof value !== 'string' || !/^(19\d\d|20\d\d|21\d\d)-\d\d-\d\d$/.test(value) ||
      !Number.isFinite(+toDate(value)) || toDate(value).toISOString().slice(0, 10) !== value) {
    throw new Error('Проверьте дату операции.');
  }
  return value;
}

export function readDay(value) {
  if (!/^\d{1,2}$/.test(String(value)) || +value < 1 || +value > 31) throw new Error('Введите день от 1 до 31.');
  return Number(value);
}

export function readText(value, max = 240, required = false) {
  if (typeof value !== 'string') throw new Error('Проверьте текстовые поля.');
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > max || normalized.includes('\0')) {
    throw new Error(required ? `Введите текст длиной до ${max} символов.` : `Допустимо до ${max} символов.`);
  }
  return normalized;
}

export const BASE_PLANS = [
  { name: 'Жильё', field: 'housing_amount', day: 10, kind: 'expense' },
  { name: 'Кредит за автомобиль', field: 'car_loan_amount', day: 25, kind: 'expense' },
  { name: 'Копилка', field: 'monthly_savings', day: 25, kind: 'savings' }
];
const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const array = value => Array.isArray(value) ? value : [];
export function settingsOf(raw = {}) {
  const config = object(raw.categories);
  const custom = Array.isArray(raw.categories) ? raw.categories : array(config.custom);
  const categories = [...new Set([...CATEGORIES, ...custom.filter(item => typeof item === 'string' && item.trim())])];
  const limits = Object.fromEntries(Object.entries(object(config.limits)).filter(([, value]) => cents(value) > 0));
  const extra = array(config.payments).filter(item => item && typeof item.name === 'string' && item.name.trim()
    && !BASE_PLANS.some(plan => plan.name === item.name));
  return {
    salary_day: raw.salary_day || 10, advance_day: raw.advance_day || 25,
    housing_amount: raw.housing_amount ?? '0.00', car_loan_amount: raw.car_loan_amount ?? '0.00',
    monthly_savings: raw.monthly_savings ?? '5000.00',
    categories, limits, paymentDays: object(config.paymentDays), extra
  };
}

export function encodeSettings(settings) {
  const { salary_day, advance_day, housing_amount, car_loan_amount, monthly_savings } = settings;
  return {
    currency: 'RUB', theme: 'dark', salary_day, advance_day, housing_amount, car_loan_amount, monthly_savings,
    categories: {
      custom: settings.categories.filter(category => !CATEGORIES.includes(category)),
      limits: settings.limits, paymentDays: settings.paymentDays, payments: settings.extra
    }
  };
}

export function paymentTemplates(settings) {
  return [
    ...BASE_PLANS.map(plan => ({ ...plan, amount: settings[plan.field], day: settings.paymentDays[plan.name] || plan.day })),
    ...settings.extra.map(({ name, amount, day }) => ({ name, amount, day, kind: 'expense' }))
  ];
}

export function projectPayments(settings, existing, month) {
  const names = new Set(existing.filter(row => row.month === month).map(row => row.name));
  return paymentTemplates(settings).filter(plan => cents(plan.amount) > 0 && !names.has(plan.name))
    .map(plan => ({
      name: plan.name, amount: units(cents(plan.amount)), month, due_date: scheduleDate(month, plan.day),
      kind: plan.kind, is_paid: false
    }));
}

export const isSavingsPayment = row => row.kind === 'savings' || (row.kind == null && row.name.toLowerCase() === 'копилка');
export const paymentActual = row => cents(row.actual_amount ?? row.amount);
export const incomeSource = row => row.type === 'other' ? (Object.hasOwn(INCOMES, row.source) ? row.source : 'other') : row.type;
export const paymentDate = row => row.paid_date ?? row.due_date;

export function operations(data) {
  return [
    ...data.incomes.map(row => ({
      table: 'incomes', type: 'income', category: INCOMES[incomeSource(row)] || INCOMES.other,
      source: incomeSource(row), amount: cents(row.amount), date: row.date, note: row.comment, row
    })),
    ...data.expenses.map(row => ({
      table: 'expenses', type: 'expense', category: row.category,
      amount: cents(row.amount), date: row.date, note: row.description, row
    })),
    ...data.monthly_payments.filter(row => row.is_paid).map(row => ({
      table: 'monthly_payments', type: isSavingsPayment(row) ? 'deposit' : 'payment', category: row.name,
      amount: paymentActual(row), date: paymentDate(row), note: 'Обязательный платёж', row
    })),
    ...data.savings.map(row => ({
      table: 'savings', type: row.type, category: TYPES[row.type] || 'Накопления',
      amount: cents(row.amount), date: row.date, note: row.description, row
    }))
  ].sort((a, b) => b.date.localeCompare(a.date) || String(b.row.created_at ?? '').localeCompare(String(a.row.created_at ?? '')) ||
    String(b.row.id).localeCompare(String(a.row.id)));
}

export function totals(records) {
  const sums = { income: 0, expense: 0, mandatory: 0, deposit: 0, withdrawal: 0, tutoring: 0, car: 0, categories: new Map() };
  for (const { type, amount, category, source } of records) {
    if (type === 'expense' || type === 'payment') {
      const key = type === 'payment' ? 'Обязательные платежи' : category;
      sums.expense += amount;
      sums.categories.set(key, (sums.categories.get(key) ?? 0) + amount);
      if (type === 'payment') sums.mandatory += amount;
      if (['Топливо', 'Обслуживание автомобиля', 'Кредит за автомобиль'].includes(category)) sums.car += amount;
    } else if (Object.hasOwn(sums, type)) {
      sums[type] += amount;
    }
    if (type === 'income' && source === 'tutoring') sums.tutoring += amount;
  }
  return { ...sums, balance: sums.income - sums.expense - sums.deposit + sums.withdrawal, savings: sums.deposit - sums.withdrawal };
}

export function nextPayday(date, settings, incomes) {
  const recorded = new Set(incomes.filter(row => row.date <= date).map(row => monthOf(row.date) + ':' + row.type));
  for (const month of [monthOf(date), shiftMonth(date, 1)]) {
    const next = ['salary', 'advance'].filter(type => !recorded.has(month + ':' + type))
      .map(type => ({ type, date: scheduleDate(month, settings[type + '_day']) }))
      .filter(item => item.date >= date).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (next) return next;
  }
}

export function dashboard(data, records, month, settings, now = today()) {
  const open = data.monthly_payments.filter(row => !row.is_paid);
  const monthPayments = open.filter(row => row.month === month);
  const planned = monthPayments.reduce((sum, row) => sum + cents(row.amount), 0);
  const end = shiftMonth(month, 1);
  const actual = records.filter(item => item.date <= now);
  const current = totals(actual.filter(item => item.date >= month && item.date < end));
  const balances = totals(actual.filter(item => item.date < end));
  const liveBalance = totals(actual).balance;
  const upcomingPayday = nextPayday(now, settings, data.incomes);
  const untilPayday = upcomingPayday ? daysBetween(now, upcomingPayday.date) : null;
  const monthsUntilPayday = [...new Set([monthOf(now), upcomingPayday && monthOf(upcomingPayday.date)].filter(Boolean))];
  const payableByThen = upcomingPayday ? [
    ...open, ...monthsUntilPayday.flatMap(period => projectPayments(settings, data.monthly_payments, period))
  ].filter(row => row.due_date <= upcomingPayday.date).reduce((sum, row) => sum + cents(row.amount), 0) : 0;
  return {
    current, balances, forecast: balances.balance - planned, planned, monthPayments,
    upcomingPayday, untilPayday, liveBalance,
    dailyBudget: untilPayday === null || untilPayday === 0 ? null : Math.max(0, Math.floor((liveBalance - payableByThen) / untilPayday))
  };
}

export function trend(records, month, yearly) {
  const start = yearly ? yearOf(month) + '-01-01' : shiftMonth(month, -5);
  return Array.from({ length: yearly ? 12 : 6 }, (_, index) => {
    const date = shiftMonth(start, index);
    const end = shiftMonth(date, 1);
    return {
      date, ...totals(records.filter(item => item.date >= date && item.date < end)),
      savingsBalance: totals(records.filter(item => item.date < end)).savings
    };
  });
}

export const categoryTotals = sums => [...sums.categories].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
export const isInMonth = (date, month) => monthOf(date) === month;

export function csv(records) {
  const escape = input => {
    const value = String(input ?? '');
    const safe = /^[\s]*[=+\-@\t\r\n]/u.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return '\ufeff' + [
    ['Дата', 'Тип', 'Категория', 'Сумма (RUB)', 'Комментарий'],
    ...records.map(row => [row.date, TYPES[row.type], row.category, units(row.amount).replace('.', ','), row.note])
  ].map(row => row.map(escape).join(';')).join('\r\n');
}
