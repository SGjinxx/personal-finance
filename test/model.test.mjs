import assert from 'node:assert/strict';
import test from 'node:test';
import { readBackup, writeBackup } from '../src/backup.js';
import {
  csv, dashboard, monthLabel, nextPayday, operations, projectPayments, readAmount, readDate,
  scheduleDate, settingsOf, totals, trend
} from '../src/model.js';
import { filteredRecords } from '../src/views.js';

const base = () => ({
  incomes: [], expenses: [], monthly_payments: [], savings: [], settings: null
});
const id = index => '5c5c3108-b9df-4009-a1b9-' + String(index).padStart(12, '0');
const settings = settingsOf({ housing_amount: '20000.00', car_loan_amount: '10000.00' });

test('sums money in cents and validates decimal amounts and dates', () => {
  assert.equal(readAmount('1 234,5'), '1234.50');
  assert.equal(readAmount('9999999999.99'), '9999999999.99');
  assert.equal(readAmount('0', true), '0.00');
  for (const input of ['0', '-1', '0.001', '1e3', '10000000000']) assert.throws(() => readAmount(input));
  assert.equal(readDate('2028-02-29'), '2028-02-29');
  assert.throws(() => readDate('2026-02-29'));
  assert.equal(scheduleDate('2026-02-01', 31), '2026-02-28');
  assert.match(monthLabel('2026-12-01'), /Декабрь 2026/);
});

test('a paid savings plan transfers money exactly once and uses the actual date and amount', () => {
  const data = {
    ...base(),
    incomes: [
      { id: id(1), type: 'salary', date: '2026-11-10', amount: 50000 },
      { id: id(2), type: 'other', source: 'tutoring', date: '2026-12-01', amount: '1234.56' }
    ],
    expenses: [{ id: id(3), category: 'Топливо', date: '2026-12-04', amount: '654.32' }],
    savings: [
      { id: id(4), type: 'deposit', date: '2026-11-15', amount: 1000 },
      { id: id(5), type: 'withdrawal', date: '2026-12-03', amount: 500 }
    ],
    monthly_payments: [
      { id: id(6), name: 'Копилка', month: '2026-11-01', due_date: '2026-11-25', paid_date: '2026-12-02', is_paid: true, amount: 5000, actual_amount: 4500 },
      { id: id(7), name: 'Кредит за автомобиль', kind: 'expense', month: '2026-12-01', is_paid: true,
        due_date: '2026-12-25', paid_date: '2026-12-02', amount: 10000, actual_amount: 11000 }
    ]
  };
  const rows = operations(data);
  const t = totals(rows);
  assert.equal(t.income, 5123456);
  assert.equal(t.expense, 1165432);
  assert.equal(t.savings, 500000);
  assert.equal(t.balance, 3458024);
  assert.equal(t.balance + t.savings, t.income - t.expense);
  assert.equal(t.mandatory, 1100000);
  assert.equal(t.car, 1165432);
  assert.equal(t.tutoring, 123456);
  assert.equal(t.categories.has('Копилка'), false);
  assert.equal(rows.filter(row => row.row.id === id(6)).length, 1);
  assert.equal(trend(rows, '2026-12-01', true).at(-1).savingsBalance, 500000);
});

test('forecasts reserve obligations and exclude future entries from actuals', () => {
  const now = '2026-12-01';
  const context = { ...settings, paymentDays: { 'Копилка': 5 } };
  const data = { ...base(), incomes: [
    { id: id(7), date: '2026-11-25', type: 'advance', amount: 40000 },
    { id: id(8), date: '2026-12-10', type: 'salary', amount: 40000 }
  ] };
  data.monthly_payments = projectPayments(context, [], '2026-12-01');
  const d = dashboard(data, operations(data), '2026-12-01', context, now);
  assert.equal(d.current.income, 0);
  assert.equal(d.balances.balance, 4000000);
  assert.equal(d.forecast, 500000);
  assert.equal(d.dailyBudget, Math.floor(1500000 / 9));
  assert.equal(d.upcomingPayday.date, '2026-12-10');
  assert.deepEqual(projectPayments(context, data.monthly_payments, '2026-12-01'), []);
  assert.equal(nextPayday('2026-12-31', settings, data.incomes).date, '2027-01-10');
});

test('daily budget includes next month and historical unpaid obligations before payday', () => {
  const data = { ...base(), incomes: [{ id: id(10), type: 'advance', date: '2026-12-23', amount: 40000 }],
    monthly_payments: [{ id: id(11), month: '2026-11-01', amount: 1000, due_date: '2026-11-30', is_paid: false }] };
  const context = { ...settings, paymentDays: { 'Жильё': 5, 'Копилка': 5 } };
  const d = dashboard(data, operations(data), '2026-12-01', context, '2026-12-28');
  assert.equal(d.upcomingPayday.date, '2027-01-10');
  assert.equal(d.dailyBudget, 0);
});

test('JSON preview validates records and detects duplicate regular income', () => {
  const data = base();
  data.incomes.push({ id: id(12), user_id: id(99), type: 'other', source: 'tutoring', date: '2026-12-01', amount: '400.10', comment: 'Занятие' });
  data.monthly_payments.push({ id: id(13), name: 'Копилка', month: '2026-12-01', amount: 5000, due_date: '2026-12-25', is_paid: false });
  const raw = writeBackup(data);
  assert.ok(!raw.includes('user_id'));
  const normalized = readBackup(raw);
  assert.equal(normalized.incomes[0].amount, '400.10');
  assert.equal(normalized.monthly_payments[0].kind, 'savings');
  data.incomes.push(...[14, 15].map(index => ({ id: id(index), type: 'salary', date: `2026-12-${index}`, amount: 40000 })));
  assert.throws(() => readBackup(writeBackup(data)), /Повторяющаяся регулярная запись/);
  assert.throws(() => readBackup('{"format":"my-finance","version":1,"data":{}}'));
});

test('history filters work together and CSV quotes spreadsheet formulas', () => {
  const data = { ...base(), expenses: [
    { id: id(16), category: 'Топливо', amount: '320.10', date: '2026-12-01', description: '=HYPERLINK("https://example.test")' },
    { id: id(17), category: 'Продукты', amount: 500, date: '2026-11-01' }
  ] };
  const filtered = filteredRecords(operations(data), { query: 'hyperlink', from: '2026-12-01', type: 'expense', category: 'Топливо' });
  assert.equal(filtered.length, 1);
  assert.match(csv(filtered), /320,10/);
  assert.match(csv(filtered), /"'=HYPERLINK\(""https:\/\/example\.test""\)"/);
});
