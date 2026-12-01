import {
  BASE_PLANS, INCOMES, TABLES, TYPES, cents, csv, encodeSettings, isInMonth, isSavingsPayment, monthOf, operations,
  paymentDate, paymentTemplates, projectPayments, readAmount, readDate, readDay, readText, rub, settingsOf,
  shiftMonth, today, totals
} from './model.js';
import { readBackup, writeBackup } from './backup.js';
import { cloud, errorMessage, generatePayments, load, removeRow, restoreBackup, saveRow, saveSettings } from './store.js';
import { button, dateField, empty, field, h, iconButton, moneyField, option, selectField } from './ui.js';
import { analytics, filteredRecords, history, historyResults, hydrateCharts, login, overview, settingsPage, shell } from './views.js';
import { registerPwa } from './pwa.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const routes = ['home', 'history', 'analytics', 'settings'];
const newFilters = () => ({ query: '', from: '', to: '', type: '', category: '', sort: 'newest' });
const state = {
  user: null, data: null, records: [], online: navigator.onLine, error: '', sync: 'loading', month: monthOf(today()),
  route: routes.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home',
  yearly: false, filters: newFilters(), historyLimit: 40, dirty: false
};
let handledVersion = 0;
let refreshToken = 0;
let saving = false;
let activeForm;
let noticeTimer;

function notify(message, tone = '') {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.toggle('bad', tone === 'bad');
  notice.classList.add('show');
  noticeTimer = setTimeout(() => notice.classList.remove('show'), 6000);
}

function render({ keepFocus = false } = {}) {
  const action = keepFocus ? document.activeElement?.dataset?.action : '';
  if (!state.user) app.innerHTML = login(state);
  else {
    let content;
    if (!state.data) content = `<section class="card panel standalone-panel">${state.sync === 'loading'
      ? empty('Загружаем данные', 'Подключаемся к вашему аккаунту Supabase.', 'refresh')
      : empty('Данные пока недоступны', 'Проверьте подключение и повторите синхронизацию.', 'info')}
      <div class="panel-actions">${button('sign-out', 'Выйти из аккаунта', 'logout')}</div></section>`;
    else {
      const settings = settingsOf(state.data.settings ?? {});
      content = state.route === 'home' ? overview(state, state.records, settings) :
        state.route === 'history' ? history(state, state.records) :
          state.route === 'analytics' ? analytics(state, state.records, settings) : settingsPage(state, settings);
    }
    app.innerHTML = shell(state, content);
    hydrateCharts(app);
  }
  app.setAttribute('aria-busy', 'false');
  if (action) [...app.querySelectorAll('[data-action]')].find(item => item.dataset.action === action && item.getClientRects().length)?.focus({ preventScroll: true });
}

function status(value) {
  state.sync = value;
  const element = document.querySelector('#sync-state');
  if (!element) return;
  element.classList.toggle('synced', value === 'ready' && state.online);
  element.textContent = !state.online ? 'Нет сети' : ({ loading: 'Синхронизация…', error: 'Ошибка синхронизации', ready: 'Синхронизировано' })[value];
}

function setData(data) {
  state.data = data;
  state.records = operations(data);
}

async function refresh({ force = false } = {}) {
  if (!state.user || !state.online || (!force && (saving || state.dirty || dialog.open || state.sync === 'loading'))) return;
  const user = state.user.id;
  const version = handledVersion;
  const token = ++refreshToken;
  const previousError = state.error;
  status('loading');
  try {
    const data = await load(user);
    if (version !== handledVersion || token !== refreshToken) return;
    const changed = !state.data || JSON.stringify(data) !== JSON.stringify(state.data);
    if (!state.dirty && !dialog.open && !saving) setData(data);
    state.error = '';
    status('ready');
    if ((changed || previousError) && !state.dirty && !dialog.open && !saving) render({ keepFocus: true });
  } catch (error) {
    if (version !== handledVersion || token !== refreshToken) return;
    state.error = errorMessage(error);
    status('error');
    if (!state.dirty && !dialog.open && !saving) render({ keepFocus: true });
  }
}

function adoptSession(session) {
  if (state.user?.id === session?.user?.id) return;
  handledVersion++;
  if (dialog.open) dialog.close();
  activeForm = null;
  state.user = session?.user ?? null;
  state.data = null;
  state.records = [];
  state.dirty = false;
  state.error = state.user && !state.online ? 'Для первой загрузки данных после запуска нужно подключение.' : '';
  state.sync = state.user && !state.online ? 'error' : 'loading';
  state.filters = newFilters();
  state.historyLimit = 40;
  state.route = state.user ? state.route : 'home';
  clearTimeout(noticeTimer);
  notice.textContent = '';
  notice.classList.remove('show');
  render();
  if (state.user) void refresh({ force: true });
}

function sameAccount(version) {
  return version === handledVersion && Boolean(state.user);
}

function replaceRow(table, row) {
  const previous = state.data[table];
  setData({ ...state.data, [table]: [...previous.filter(item => item.id !== row.id), row].sort((a, b) => a.id.localeCompare(b.id)) });
}

function closeDialog() {
  if (!saving && dialog.open) dialog.close();
}

function openForm(title, content, submit, controls = {}) {
  const { label = 'Сохранить', danger = false, extra = '', initial = '[autofocus]', after = null, write = true } = controls;
  activeForm = { submit, after, write };
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${h(title)}</h2>${iconButton('close-dialog', 'Закрыть', 'close')}</div>
    <form id="dialog-form" class="form-stack" autocomplete="off">${content}
      <p class="error-text inline-error" role="alert"></p>
      <div class="dialog-actions">${extra}<div>${button('close-dialog', 'Отмена', '', 'subtle')}
      <button type="submit" class="${danger ? 'danger' : 'primary'}">${h(label)}</button></div></div>
    </form>`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector(initial)?.focus();
}

async function mutate(form, handler, { onSuccess = null, write = true } = {}) {
  if (saving) return;
  const alert = form.querySelector('.inline-error');
  alert.textContent = '';
  if (write && (!state.online || !navigator.onLine)) {
    alert.textContent = 'Нет интернета. Поля сохранены в этом окне. Повторите после подключения.';
    return;
  }
  const payload = new FormData(form);
  const version = handledVersion;
  const controls = [...form.querySelectorAll('button, input, select, textarea')].filter(control => !control.disabled);
  controls.forEach(control => { control.disabled = true; });
  form.setAttribute('aria-busy', 'true');
  saving = true;
  if (write) {
    refreshToken++;
    status('loading');
  }
  try {
    const message = await handler(payload, version);
    if (!sameAccount(version)) return;
    saving = false;
    if (write) {
      state.error = '';
      status('ready');
    }
    if (onSuccess) onSuccess();
    if (typeof message === 'string' && message) notify(message);
  } catch (error) {
    if (sameAccount(version)) {
      alert.textContent = errorMessage(error);
      if (write) status('error');
    }
  } finally {
    saving = false;
    if (form.isConnected) {
      controls.forEach(control => { control.disabled = false; });
      form.removeAttribute('aria-busy');
    }
  }
}

function changePage(route) {
  if (!routes.includes(route)) return;
  state.route = route;
  state.dirty = false;
  if (location.hash.slice(1) !== route) window.history.replaceState(null, '', '#' + route);
  render();
  window.scrollTo(0, 0);
  document.querySelector('#main-view')?.focus({ preventScroll: true });
}

function setMonth(month) {
  readDate(month);
  state.month = monthOf(month);
}

function recordsInCategory(name) {
  return state.records.filter(item => item.category === name && item.type === 'expense');
}

function operationForm(type, row) {
  const id = row?.id ?? crypto.randomUUID();
  const todayDate = today();
  const defaultDate = row?.date || (state.month < monthOf(todayDate) ? state.month : todayDate);
  const settings = settingsOf(state.data.settings ?? {});
  const typeChoices = Object.entries(TYPES).filter(([key]) => key !== 'payment');
  const table = type === 'expense' ? 'expenses' : type === 'income' ? 'incomes' : 'savings';
  const categories = [...new Set([...settings.categories, ...(row?.category ? [row.category] : [])])];
  const source = row?.type === 'other' ? row.source || 'other' : row?.type;
  const options = items => items.map(([key, label]) => option(key, label, source)).join('');
  const detailFields = current => current === 'income' ? selectField('Источник дохода', 'source', options(Object.entries(INCOMES))) :
    current === 'expense' ? selectField('Категория', 'category', categories.map(category => option(category, category, row?.category)).join('')) : '';
  openForm(row ? 'Редактировать операцию' : 'Новая операция',
    `<div class="entry-tabs">${typeChoices.filter(([key]) => !row || key === type).map(([key, label]) =>
      `<button type="button" class="entry-choice" data-action="entry-type:${key}" aria-pressed="${key === type}">${label}</button>`).join('')}</div>
    <input type="hidden" name="kind" value="${type}">
    ${moneyField('Сумма, ₽', 'amount', row?.amount ?? '')}
    <div id="operation-detail">${detailFields(type)}</div>
    ${dateField('Дата', 'date', defaultDate, row?.date > todayDate ? row.date : todayDate)}
    ${field('Комментарий', 'note', row?.comment ?? row?.description ?? '', 'maxlength="240" placeholder="Необязательно"')}`,
    async (fields, version) => {
      const kind = fields.get('kind');
      const amount = readAmount(fields.get('amount'));
      const date = readDate(fields.get('date'));
      if (date > today() && date !== row?.date) throw new Error('Укажите дату не позднее сегодняшней.');
      const note = readText(fields.get('note'));
      const user = state.user.id;
      let body;
      let destination = table;
      if (kind === 'income') {
        const selected = fields.get('source');
        if (!Object.hasOwn(INCOMES, selected)) throw new Error('Выберите источник дохода.');
        const regular = selected === 'salary' || selected === 'advance';
        if (regular && state.data.incomes.some(item => item.id !== id && item.type === selected && isInMonth(item.date, monthOf(date)))) {
          throw new Error('Этот регулярный доход уже внесён за выбранный месяц.');
        }
        destination = 'incomes';
        body = { type: regular ? selected : 'other', source: regular ? null : selected, amount, date, comment: note };
      } else if (kind === 'expense') {
        const category = readText(fields.get('category'), 60, true);
        if (!categories.includes(category)) throw new Error('Выберите категорию из списка.');
        destination = 'expenses';
        body = { category, amount, date, description: note };
      } else {
        if (kind !== 'deposit' && kind !== 'withdrawal') throw new Error('Выберите тип операции.');
        destination = 'savings';
        body = { type: kind, amount, date, description: note };
      }
      const saved = await saveRow(user, destination, id, body, row?.revision);
      if (!sameAccount(version)) return;
      replaceRow(destination, saved);
      if (kind === 'expense' && Object.hasOwn(settings.limits, body.category)) {
        const used = totals(recordsInCategory(body.category).filter(item => isInMonth(item.date, monthOf(date)))).expense;
        const limit = cents(settings.limits[body.category]);
        if (used > limit) return `Расход сохранён. Лимит «${body.category}» превышен на ${rub(used - limit)}.`;
      }
      return 'Операция сохранена.';
    }, { initial: '[name="amount"]', extra: row ? button(`delete:${table}:${row.id}`, 'Удалить', 'trash', 'danger-light') : '' });

  const form = dialog.querySelector('form');
  form.addEventListener('entry-type', event => {
    const current = event.detail;
    form.elements.kind.value = current;
    dialog.querySelector('#operation-detail').innerHTML = detailFields(current);
    dialog.querySelectorAll('.entry-choice').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.action === 'entry-type:' + current)));
  });
}

function paymentForm(row) {
  const id = row.id ?? crypto.randomUUID();
  const paid = row.is_paid;
  const paidDate = paid ? paymentDate(row) : today();
  const end = shiftMonth(row.month, 1);
  const last = new Date(Date.parse(end + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  openForm(row.name, `<p class="muted">${isSavingsPayment(row) ? 'Перевод в накопления' : 'Обязательный расход'}</p>
    <div class="two-fields">${moneyField('Плановая сумма, ₽', 'amount', row.amount)}
    ${field('Срок оплаты', 'due_date', row.due_date, `type="date" min="${h(row.month)}" max="${h(last)}" required`)}</div>
    <label class="check-field"><input name="paid" type="checkbox" ${paid ? 'checked' : ''}> Платёж оплачен</label>
    <div class="two-fields" id="actual-fields" ${paid ? '' : 'hidden'}>
    ${moneyField('Фактическая сумма, ₽', 'actual_amount', row.actual_amount ?? row.amount, false)}
    ${field('Дата оплаты', 'paid_date', paidDate, `type="date" min="1900-01-01" max="${h(paidDate > today() ? paidDate : today())}"`)}</div>`,
    async (fields, version) => {
      const is_paid = fields.has('paid');
      const due_date = readDate(fields.get('due_date'));
      if (monthOf(due_date) !== row.month) throw new Error('Срок должен входить в плановый месяц платежа.');
      const paid_date = is_paid ? readDate(fields.get('paid_date')) : null;
      if (paid_date && paid_date > today() && paid_date !== row.paid_date) throw new Error('Укажите дату оплаты не позднее сегодняшней.');
      const body = {
        name: row.name, month: row.month, kind: isSavingsPayment(row) ? 'savings' : 'expense',
        amount: readAmount(fields.get('amount'), true), due_date, is_paid, paid_date,
        actual_amount: is_paid ? readAmount(fields.get('actual_amount')) : null
      };
      const saved = await saveRow(state.user.id, 'monthly_payments', id, body, row.revision);
      if (sameAccount(version)) replaceRow('monthly_payments', saved);
      return is_paid ? 'Оплата сохранена.' : 'Платёж сохранён.';
    }, { extra: row.id ? button(`delete:monthly_payments:${row.id}`, 'Удалить', 'trash', 'danger-light') : '' });
  const form = dialog.querySelector('form');
  form.elements.paid.addEventListener('change', () => {
    form.querySelector('#actual-fields').hidden = !form.elements.paid.checked;
  });
}

function deleteForm(table, row) {
  openForm('Удалить операцию?', `<p class="muted">${table === 'monthly_payments'
    ? 'Оплата исчезнет из истории и расчётов. Если платёж входит в расписание, в плане останется шаблон.'
    : 'Запись будет удалена из истории и расчётов на всех устройствах.'}</p>`,
  async (_, version) => {
    await removeRow(state.user.id, table, row);
    if (sameAccount(version)) setData({ ...state.data, [table]: state.data[table].filter(item => item.id !== row.id) });
    return 'Запись удалена.';
  }, { label: 'Удалить', danger: true, initial: '[data-action="close-dialog"]' });
}

function saveConfig(mutator, content, title, controls) {
  const revision = state.data.settings?.revision;
  const settings = settingsOf(state.data.settings ?? {});
  openForm(title, content, async (fields, version) => {
    mutator(settings, fields);
    const saved = await saveSettings(state.user.id, encodeSettings(settings), revision);
    if (sameAccount(version)) setData({ ...state.data, settings: saved });
    return 'Настройки сохранены.';
  }, controls);
}

function saveSchedule(form, fields, version) {
  const settings = settingsOf(state.data.settings ?? {});
  settings.salary_day = readDay(fields.get('salary_day'));
  settings.advance_day = readDay(fields.get('advance_day'));
  paymentTemplates(settings).forEach((plan, index) => {
    const amount = readAmount(fields.get('amount-' + index), Boolean(plan.field));
    const day = readDay(fields.get('day-' + index));
    if (plan.field) {
      settings[plan.field] = amount;
      settings.paymentDays[plan.name] = day;
    } else settings.extra[index - BASE_PLANS.length] = { name: plan.name, amount, day };
  });
  return saveSettings(state.user.id, encodeSettings(settings), form.dataset.revision || null).then(saved => {
    if (sameAccount(version)) setData({ ...state.data, settings: saved });
    return 'Расписание сохранено.';
  });
}

function updateHistory() {
  const target = document.querySelector('#history-results');
  if (target) target.innerHTML = historyResults(state.records, state.filters, state.historyLimit);
}

function selectChart(target, action) {
  const group = target.closest('[data-chart-group]');
  if (!group) return;
  const buttons = [...group.querySelectorAll('button[data-label]')];
  const button = buttons.find(item => item.dataset.action === action);
  if (!button) return;
  const toggle = button.classList.contains('legend-row') && button.getAttribute('aria-pressed') === 'true';
  buttons.forEach(item => item.setAttribute('aria-pressed', String(!toggle && item === button)));
  group.querySelector('[data-chart-label]').textContent = toggle ? 'Всего расходов' : button.dataset.label;
  group.querySelector('[data-chart-amount]').textContent = toggle ? group.querySelector('[data-chart-total]').dataset.chartTotal : button.dataset.amount;
}

function download(name, data, type) {
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([data], { type }));
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function importFile(file) {
  if (!file) return;
  const version = handledVersion;
  if (file.size > 8 * 1024 * 1024) {
    notify('Максимальный размер копии — 8 МБ.', 'bad');
    return;
  }
  try {
    const backup = readBackup(await file.text());
    if (!sameAccount(version)) return;
    const titles = ['Доходы', 'Расходы', 'Платежи', 'Накопления'];
    const existing = Object.fromEntries(TABLES.map(table => [table, new Set(state.data[table].map(row => row.id))]));
    const counts = TABLES.map(table => backup[table].filter(row => !existing[table].has(row.id)).length);
    const revision = state.data.settings?.revision;
    openForm('Восстановить копию?', `<p class="muted">Будут добавлены отсутствующие записи. Операции с тем же UUID сохранят текущие значения. Если регулярная запись с другим UUID уже существует за тот же месяц, импорт остановится целиком.</p>
      <dl class="backup-counts">${titles.map((title, index) => `<div><dt>${title}</dt><dd>${counts[index]}</dd></div>`).join('')}</dl>
      ${backup.settings ? '<label class="check-field"><input type="checkbox" name="settings"> Применить настройки из копии</label>' : ''}`,
    async (fields, operationVersion) => {
      const result = await restoreBackup(backup, fields.has('settings'), revision);
      if (!sameAccount(operationVersion)) return;
      const count = TABLES.reduce((sum, table) => sum + result[table], 0);
      return `Восстановление завершено. Добавлено записей: ${count}.`;
    }, { label: 'Восстановить', after: () => void refresh({ force: true }) });
  } catch (error) {
    notify(error instanceof SyntaxError ? 'Файл содержит некорректный JSON.' : errorMessage(error), 'bad');
  }
}

let signOutPending = false;
async function signOut() {
  if (signOutPending || saving) return;
  signOutPending = true;
  try {
    const { error } = await cloud.auth.signOut({ scope: 'local' });
    if (error) throw error;
    adoptSession(null);
  } catch (error) {
    notify(errorMessage(error), 'bad');
  } finally {
    signOutPending = false;
  }
}

function handleAction(target, action) {
  const separator = action.indexOf(':');
  const name = separator < 0 ? action : action.slice(0, separator);
  const arg = separator < 0 ? '' : action.slice(separator + 1);
  if (name === 'toggle-password') {
    const password = document.querySelector('#login-form [name="password"]');
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    target.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
    target.title = target.getAttribute('aria-label');
    return;
  }
  if (!state.user || saving || signOutPending) return;
  if (name === 'close-dialog') return closeDialog();
  if (name === 'nav') return changePage(arg);
  if (name === 'sign-out') return void signOut();
  if (name === 'refresh') {
    if (state.dirty) return notify('Сначала сохраните настройки или откройте другой раздел.');
    return void refresh({ force: true });
  }
  if (!state.data) return;
  if (name === 'month') {
    const month = shiftMonth(state.month, Number(arg));
    if (month >= '1900-01-01' && month <= '2199-12-01') {
      setMonth(month);
      render({ keepFocus: true });
    }
  } else if (name === 'choose-month') {
    openForm('Выберите месяц', field('Месяц', 'month', state.month.slice(0, 7), 'type="month" min="1900-01" max="2199-12" pattern="[0-9]{4}-[0-9]{2}" placeholder="ГГГГ-ММ" required'),
      fields => setMonth(fields.get('month') + '-01'), { label: 'Показать', initial: '[name="month"]', write: false });
  } else if (name === 'period') {
    state.yearly = arg === 'year';
    render({ keepFocus: true });
  } else if (name === 'add') {
    operationForm(arg);
  } else if (name === 'entry-type') {
    dialog.querySelector('form').dispatchEvent(new CustomEvent('entry-type', { detail: arg }));
  } else if (name === 'edit' || name === 'delete') {
    const [table, id] = arg.split(':');
    const row = TABLES.includes(table) ? state.data[table].find(item => item.id === id) : null;
    if (!row) return;
    if (name === 'delete') deleteForm(table, row);
    else if (table === 'monthly_payments') paymentForm(row);
    else operationForm(table === 'incomes' ? 'income' : table === 'expenses' ? 'expense' : row.type, row);
  } else if (name === 'virtual') {
    const row = projectPayments(settingsOf(state.data.settings ?? {}), state.data.monthly_payments, state.month).find(item => item.name === arg);
    if (row) paymentForm(row);
  } else if (name === 'generate') {
    const settings = settingsOf(state.data.settings ?? {});
    const month = state.month;
    const plans = projectPayments(settings, state.data.monthly_payments, month);
    openForm('Сформировать платежи?', `<p class="muted">Будут добавлены недостающие плановые платежи: ${plans.length}.</p>`, async (_, version) => {
      const rows = await generatePayments(state.user.id, plans);
      if (sameAccount(version) && plans.length) setData({
        ...state.data, monthly_payments: [...state.data.monthly_payments.filter(row => row.month !== month), ...rows]
      });
      return 'Плановые платежи сохранены.';
    }, { label: 'Сформировать' });
  } else if (name === 'donut' || name === 'trend') {
    selectChart(target, action);
  } else if (name === 'clear-filters') {
    state.filters = newFilters();
    state.historyLimit = 40;
    render({ keepFocus: true });
  } else if (name === 'more-history') {
    state.historyLimit += 40;
    updateHistory();
    document.querySelectorAll('#history-results .record-row')[state.historyLimit - 40]?.focus();
  } else if (name === 'export-csv') {
    download(`my-finance-${today()}.csv`, csv(filteredRecords(state.records, state.filters)), 'text/csv;charset=utf-8');
  } else if (name === 'export-json') {
    download(`my-finance-${today()}.json`, writeBackup(state.data), 'application/json');
  } else if (name === 'import-json') {
    document.querySelector('#backup-file').click();
  } else if (name === 'add-category' || name === 'add-template' || name === 'remove-template' || name === 'limit') {
    if (state.dirty) return notify('Сначала сохраните изменения расписания.');
    if (name === 'add-category') saveConfig((settings, fields) => {
      const category = readText(fields.get('category'), 60, true);
      if (settings.categories.some(item => item.toLowerCase() === category.toLowerCase()) ||
          category.toLowerCase() === 'обязательные платежи') throw new Error('Категория с таким названием уже есть.');
      settings.categories.push(category);
    }, field('Название', 'category', '', 'maxlength="60" required autofocus'), 'Новая категория');
    if (name === 'limit') {
      const current = settingsOf(state.data.settings ?? {}).limits;
      saveConfig((settings, fields) => {
        const amount = readAmount(fields.get('amount'), true);
        if (cents(amount)) settings.limits = { ...settings.limits, [arg]: amount };
        else delete settings.limits[arg];
      }, moneyField('Лимит на месяц, ₽', 'amount', Object.hasOwn(current, arg) ? current[arg] : '0') +
        '<p class="muted">Введите 0, чтобы убрать лимит.</p>', 'Лимит · ' + arg, { initial: '[name="amount"]' });
    }
    if (name === 'add-template') saveConfig((settings, fields) => {
      const title = readText(fields.get('name'), 60, true);
      if (paymentTemplates(settings).some(plan => plan.name.toLowerCase() === title.toLowerCase())) throw new Error('Платёж с таким названием уже есть.');
      settings.extra.push({ name: title, day: readDay(fields.get('day')), amount: readAmount(fields.get('amount')) });
    }, field('Название', 'name', '', 'maxlength="60" required autofocus') +
      moneyField('Сумма, ₽', 'amount', '') +
      field('День месяца', 'day', 1, 'type="number" min="1" max="31" required'), 'Регулярный платёж');
    if (name === 'remove-template') saveConfig(settings => {
      settings.extra.splice(Number(arg) - BASE_PLANS.length, 1);
    }, '<p class="muted">Этот платёж перестанет появляться в новых месяцах. Сформированные платежи сохранятся.</p>',
    'Убрать платёж из расписания?', { label: 'Убрать', danger: true });
  }
}

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (target) handleAction(target, target.dataset.action);
});
document.addEventListener('input', event => {
  const form = event.target.form;
  if (form?.id === 'filters') {
    state.filters = Object.fromEntries(new FormData(form));
    state.historyLimit = 40;
    updateHistory();
  }
  if (form?.id === 'schedule-form') state.dirty = true;
});
document.addEventListener('change', event => {
  if (event.target.id === 'backup-file') {
    void importFile(event.target.files[0]);
    event.target.value = '';
  }
});
document.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'login-form') {
    const submit = form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    const fields = new FormData(form);
    const loginError = form.querySelector('#login-error');
    loginError.textContent = '';
    submit.disabled = true;
    cloud.auth.signInWithPassword({ email: String(fields.get('email')).trim(), password: String(fields.get('password')) })
      .then(({ data, error }) => {
        if (error) throw error;
        adoptSession(data.session);
      }).catch(error => { loginError.textContent = errorMessage(error); }).finally(() => { submit.disabled = !state.online; });
  } else if (form.id === 'dialog-form' && activeForm) {
    const current = activeForm;
    void mutate(form, current.submit, { write: current.write, onSuccess: () => {
      dialog.close();
      render();
      current.after?.();
    } });
  } else if (form.id === 'schedule-form') {
    void mutate(form, (fields, version) => saveSchedule(form, fields, version), { onSuccess: () => {
      state.dirty = false;
      render({ keepFocus: true });
    } });
  }
});

dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
dialog.addEventListener('close', () => { if (!dialog.open) activeForm = null; });
window.addEventListener('hashchange', () => { if (state.user && location.hash !== '#main-view') changePage(location.hash.slice(1) || 'home'); });
window.addEventListener('offline', () => {
  state.online = false;
  if (dialog.open || state.dirty || saving || document.activeElement?.form?.id === 'login-form') {
    status(state.sync);
    notify('Нет интернета. Запись возобновится после подключения.', 'bad');
    const submit = document.querySelector('#login-form button[type="submit"]');
    if (submit) submit.disabled = true;
  } else if (state.user) render({ keepFocus: true });
  else render();
});
window.addEventListener('online', () => {
  state.online = true;
  if (!dialog.open && !state.dirty && !saving && document.activeElement?.form?.id !== 'login-form') render({ keepFocus: true });
  const submit = document.querySelector('#login-form button[type="submit"]');
  if (submit) submit.disabled = false;
  if (dialog.open || state.dirty) status(state.sync);
  void refresh({ force: !dialog.open && !state.dirty && !saving });
});
window.addEventListener('focus', () => { void refresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
setInterval(() => { if (!document.hidden) void refresh(); }, 45000);

cloud.auth.onAuthStateChange((event, session) => {
  if (event !== 'INITIAL_SESSION') setTimeout(() => adoptSession(session), 0);
});
try {
  const { data, error } = await cloud.auth.getSession();
  if (error) throw error;
  if (data.session) adoptSession(data.session);
  else if (!state.user) render();
} catch (error) {
  state.error = errorMessage(error);
  render();
}
registerPwa(() => !dialog.open && !state.dirty && !saving && !signOutPending &&
  ![...document.querySelectorAll('#login-form input')].some(input => input.value), notify);
