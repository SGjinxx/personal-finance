import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { today } from '../src/model.js';
import { server } from './serve.mjs';

if (!process.argv[3]) throw new Error('Pass the paths to playwright-core/index.mjs and a Chromium executable.');
const { chromium } = await import(pathToFileURL(resolve(process.argv[2])));
const base = 'http://127.0.0.1:4173/personal-finance/';
const user = { id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', email: 'qa@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' }), 'fakeSignature'].join('.');
const session = { access_token: token, refresh_token: 'fake-refresh-token', token_type: 'bearer', expires_in: 3600, user };
const date = today();
const month = date.slice(0, 7) + '-01';
const id = index => '99999999-9999-4999-8999-' + String(index).padStart(12, '0');
const tables = {
  settings: [{ user_id: user.id, salary_day: 10, advance_day: 25, housing_amount: 18000, car_loan_amount: 9500,
    monthly_savings: 5000, currency: 'RUB', theme: 'dark', categories: { limits: { 'Продукты': 1500 } }, revision: 0 }],
  incomes: [{ id: id(1), user_id: user.id, type: 'salary', source: null, amount: 93000, date, comment: '', revision: 0 }],
  expenses: [
    { id: id(2), user_id: user.id, category: 'Продукты', amount: 1300, date, description: 'Супермаркет', revision: 0 },
    { id: id(3), user_id: user.id, category: 'Топливо', amount: 4200, date, description: '', revision: 0 },
    { id: id(4), user_id: user.id, category: 'Кафе и доставка', amount: 1800, date, description: '', revision: 0 }
  ],
  monthly_payments: [],
  savings: [{ id: id(5), user_id: user.id, type: 'deposit', amount: 2000, date, description: '', revision: 0 }]
};
let blockWrites = false;
let observedOffline = false;
const screen = [];

function fixture(route) {
  const request = route.request();
  const url = new URL(request.url());
  const method = request.method();
  const reply = (data, status = 200, headers = {}) => route.fulfill({ status, json: data,
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', ...headers } });
  if (method === 'OPTIONS') return reply({}, 200, { 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' });
  if (url.pathname === '/auth/v1/token') {
    const { password } = request.postDataJSON();
    return password === 'fixture-password' ? reply(session) : reply({ code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
  }
  if (url.pathname === '/auth/v1/user') return reply(user);
  if (url.pathname === '/auth/v1/logout') return reply({});
  if (request.headers().authorization !== 'Bearer ' + token) return reply({ code: '42501' }, 401);
  if (blockWrites && !['GET', 'HEAD'].includes(method)) {
    observedOffline = true;
    return route.abort('internetdisconnected');
  }
  if (url.pathname === '/rest/v1/rpc/restore_my_finance') {
    const { payload } = request.postDataJSON();
    const counted = {};
    for (const [table, rows] of Object.entries(payload)) {
      if (table === 'settings') continue;
      const added = rows.filter(row => !tables[table].some(saved => row.id === saved.id));
      tables[table].push(...added.map(row => ({ ...row, user_id: user.id, revision: 0 })));
      counted[table] = added.length;
    }
    return reply(counted);
  }
  const table = url.pathname.split('/').at(-1);
  const rows = tables[table];
  if (!rows) return reply({ code: 'PGRST202' }, 404);
  const matching = rows.filter(row => [...url.searchParams].every(([key, value]) =>
    value.startsWith('eq.') ? String(row[key]) === value.slice(3) : value.startsWith('gt.') ? String(row[key]) > value.slice(3) : true));
  if (method === 'GET') return reply(matching);
  if (method === 'PATCH') {
    matching.forEach(row => Object.assign(row, request.postDataJSON(), { revision: row.revision + 1 }));
    return reply(matching);
  }
  if (method === 'DELETE') {
    tables[table] = rows.filter(row => !matching.includes(row));
    return reply(matching);
  }
  const posted = request.postDataJSON();
  const candidates = Array.isArray(posted) ? posted : [posted];
  const fields = (url.searchParams.get('on_conflict') || 'id').split(',');
  const added = candidates.filter(row => !rows.some(saved => fields.every(field => saved[field] === row[field])));
  if (table === 'incomes' && added.some(row => ['salary', 'advance'].includes(row.type) &&
    rows.some(saved => saved.type === row.type && saved.date.slice(0, 7) === row.date.slice(0, 7)))) return reply({ code: '23505' }, 409);
  const created = added.map(row => ({ is_paid: table === 'monthly_payments' ? false : undefined, revision: 0, created_at: new Date().toISOString(), ...row }));
  rows.push(...created);
  return reply(created, 201);
}

await new Promise((done, fail) => server.once('error', fail).listen(4173, '127.0.0.1', done));
let browser;
try {
  browser = await chromium.launch({ executablePath: process.argv[3], headless: true, downloadsPath: resolve('.artifacts') });
  await mkdir('.artifacts', { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: 'ru-RU', acceptDownloads: true });
  await context.route('https://qxybtkiyfjjtzomxouph.supabase.co/**', fixture);
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => screen.push(error.message));
  page.on('console', message => { if (/Content Security Policy|violates/i.test(message.text())) screen.push(message.text()); });
  const click = id => page.locator(`button[data-action="${id}"]:visible`).first().click();
  const dialog = page.locator('#dialog');
  const fill = (name, value) => dialog.locator(`[name="${name}"]`).fill(value);
  const submit = () => dialog.locator('button[type="submit"]').click();
  const waitClosed = () => dialog.waitFor({ state: 'hidden' });
  const navigate = async id => { await click('nav:' + id); await page.locator('#main-view h1').waitFor(); };
  const overview = () => page.getByRole('heading', { name: 'Главная', exact: true }).waitFor();
  const assertNoOverflow = () => page.evaluate(() => ({
    view: document.documentElement.clientWidth, doc: document.documentElement.scrollWidth
  })).then(({ view, doc }) => assert.ok(doc <= view + 1, `Horizontal overflow at ${view}px: ${doc}`));

  await page.goto(base);
  await page.getByRole('heading', { name: 'Вход в My Finance' }).waitFor();
  await page.screenshot({ path: '.artifacts/login-desktop.png' });
  await page.locator('[name="email"]').fill(user.email);
  await page.locator('[name="password"]').fill('wrong');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.getByText('Проверьте электронную почту и пароль.').waitFor();
  await page.locator('[name="password"]').fill('fixture-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await overview();
  await assertNoOverflow();
  await page.screenshot({ path: '.artifacts/dashboard-desktop.png' });
  console.log('PASS: login errors, session initialization and desktop dashboard.');

  await click('add:expense');
  await fill('amount', '250,75');
  const note = '<img src=x onerror="window.unsafe=true">';
  await fill('note', note);
  blockWrites = true;
  await submit();
  await dialog.getByText('Нет связи с Supabase.').waitFor();
  assert.equal(await dialog.locator('[name="amount"]').inputValue(), '250,75');
  assert.equal(tables.expenses.length, 3);
  assert.ok(observedOffline);
  blockWrites = false;
  await submit();
  await waitClosed();
  assert.equal(tables.expenses.length, 4);
  assert.ok(tables.expenses.some(row => row.description === note && row.amount === '250.75'));
  await page.getByText('Превышен бюджет: Продукты').waitFor();
  assert.equal(await page.evaluate(() => window.unsafe), undefined);
  await click('donut:0');
  assert.equal(await page.locator('.donut-graphic [data-chart-label]').textContent(), 'Топливо');
  await click('donut:0');
  assert.equal(await page.locator('.donut-graphic [data-chart-label]').textContent(), 'Всего расходов');

  await click('add:income');
  await fill('amount', '500');
  await submit();
  await dialog.getByText('Этот регулярный доход уже внесён').waitFor();
  await dialog.locator('[name="source"]').selectOption('tutoring');
  await fill('note', 'Урок');
  await submit();
  await waitClosed();
  assert.ok(tables.incomes.some(row => row.source === 'tutoring'));
  await click('generate');
  await submit();
  await waitClosed();
  assert.equal(tables.monthly_payments.length, 3);
  await overview();
  assert.equal(await page.locator('[data-action="generate"]').count(), 0);
  const plan = tables.monthly_payments.find(row => row.kind === 'savings');
  await click('edit:monthly_payments:' + plan.id);
  await dialog.locator('[name="paid"]').check();
  await fill('actual_amount', '4800');
  await submit();
  await waitClosed();
  assert.equal(plan.actual_amount, '4800.00');
  assert.equal(tables.savings.length, 1);
  await page.getByText(/^6\s800 ₽$/).waitFor();
  console.log('PASS: failure retention, retry, expenses, XSS escaping, budget warning, duplicate income check, tutoring, and savings payment.');

  await navigate('history');
  await page.locator('#filters [name="query"]').fill('Супермаркет');
  assert.equal(await page.locator('#history-results .record-row').count(), 1);
  await click('edit:expenses:' + id(2));
  await fill('amount', '1200');
  await submit();
  await waitClosed();
  assert.equal(tables.expenses[0].amount, '1200.00');
  const csv = page.waitForEvent('download');
  await click('export-csv');
  assert.match((await csv).suggestedFilename(), /\.csv$/);
  await click('edit:expenses:' + id(2));
  await click('delete:expenses:' + id(2));
  await submit();
  await waitClosed();
  assert.ok(!tables.expenses.some(row => row.id === id(2)));

  await navigate('analytics');
  await click('period:year');
  assert.equal(await page.locator('.trend-bars').first().locator('button').count(), 12);
  await page.locator('.trend-bars').first().locator('button').first().click();
  assert.match(await page.locator('.trend-detail').first().textContent(), /Январь/);
  await click('add:deposit');
  await fill('amount', '100');
  await submit();
  await waitClosed();
  assert.equal(tables.savings.length, 2);
  console.log('PASS: filtering, editing, CSV, confirmed deletion, yearly charts, and additional savings.');

  await navigate('settings');
  await click('add-category');
  await fill('category', 'Чай: <тест>');
  await submit();
  await waitClosed();
  assert.ok(tables.settings[0].categories.custom.includes('Чай: <тест>'));
  await click('limit:Чай: <тест>');
  await fill('amount', '2000');
  await submit();
  await waitClosed();
  assert.equal(tables.settings[0].categories.limits['Чай: <тест>'], '2000.00');
  const json = page.waitForEvent('download');
  await click('export-json');
  assert.match((await json).suggestedFilename(), /\.json$/);
  const fixtureBackup = {
    format: 'my-finance', version: 1, data: { settings: null, incomes: [], expenses: [{ id: id(90), category: 'Продукты', date, amount: 20 }], monthly_payments: [], savings: [] }
  };
  await page.locator('#backup-file').setInputFiles({ name: 'qa.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixtureBackup)) });
  await dialog.getByText('Восстановить копию?').waitFor();
  assert.ok(!tables.expenses.some(row => row.id === id(90)));
  await submit();
  await waitClosed();
  await page.getByText('Восстановление завершено. Добавлено записей: 1.').waitFor();
  assert.ok(tables.expenses.some(row => row.id === id(90)));
  console.log('PASS: custom categories, limits, JSON export and validated confirmed restore.');

  for (const width of [320, 375, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await navigate('home');
    await assertNoOverflow();
    if (width === 390) await page.screenshot({ path: '.artifacts/dashboard-iphone.png' });
    await navigate('analytics');
    await assertNoOverflow();
    await navigate('history');
    await assertNoOverflow();
    await navigate('settings');
    await assertNoOverflow();
    await click('add:expense');
    await assertNoOverflow();
    assert.ok(await dialog.isVisible());
    await click('close-dialog');
  }
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const cacheUrls = await page.evaluate(async () => {
    const keys = await caches.keys();
    return (await Promise.all(keys.map(async key => (await caches.open(key)).keys()))).flat().map(request => request.url);
  });
  assert.ok(cacheUrls.some(url => url.includes('manifest.webmanifest')));
  assert.ok(cacheUrls.every(url => url.startsWith(base)));
  assert.ok(cacheUrls.every(url => !/auth\/v1|rest\/v1|token|settings\?/.test(url)));
  await context.setOffline(true);
  await page.getByText('Нет интернета. Доступны данные последней загрузки.').waitFor();
  await click('add:expense');
  await fill('amount', '123');
  await submit();
  await dialog.getByText('Поля сохранены в этом окне.').waitFor();
  assert.equal(await dialog.locator('[name="amount"]').inputValue(), '123');
  await click('close-dialog');
  await page.reload();
  await page.getByText('Для первой загрузки данных после запуска нужно подключение.').waitFor();
  await context.setOffline(false);
  await page.getByRole('heading', { name: 'Настройки', exact: true }).waitFor();
  await click('sign-out');
  await page.getByRole('heading', { name: 'Вход в My Finance' }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Вход в My Finance' }).waitFor();
  assert.deepEqual(screen, []);
  console.log('PASS: 320–768px layout, offline shell, static-only cache, lossless open form, persistent session, and sign-out.');
} finally {
  await browser?.close();
  server.close();
}
