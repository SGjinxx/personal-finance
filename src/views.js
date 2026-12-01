import {
  BASE_PLANS, COLORS, TYPES, capitalize, categoryTotals, cents, dashboard, dateLabel, isInMonth, isSavingsPayment,
  monthLabel, monthOf, paymentActual, paymentTemplates, projectPayments, rub, shiftMonth, signedRub, today, trend, totals,
  weekdayLabel, yearOf
} from './model.js';
import {
  button, cardHeader, empty, field, h, icon, iconButton, moneyField, operationIcon, option
} from './ui.js';

const NAV = [
  ['home', 'Главная', 'home'], ['history', 'Операции', 'list'],
  ['add', 'Добавить', 'add'], ['analytics', 'Аналитика', 'chart'], ['settings', 'Настройки', 'settings']
];
let chartCount = 0;
const badge = (name, css = '') => `<span class="badge ${css}">${h(name)}</span>`;

export const brand = () => `<div class="brand"><img src="./icons/icon-192.png" width="39" height="39" alt=""><div>My Finance<span>Личные финансы</span></div></div>`;

export function login(state) {
  return `<main class="auth-layout">
    <section class="auth-story"><div class="auth-brand">${brand()}</div>
      <div class="auth-feature">
        <div class="auth-mark" aria-hidden="true">${icon('chart', 43)}</div>
        <h1>Финансы<br><em>под контролем.</em></h1>
        <p>Учитывайте расходы, планируйте платежи и следите за накоплениями в одном месте.</p>
        <div class="auth-benefits"><span>${icon('wallet', 17)} Баланс</span><span>${icon('calendar', 17)} Платежи</span><span>${icon('savings', 17)} Накопления</span></div>
      </div>
      <svg class="auth-decoration" viewBox="0 0 600 190" fill="none" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <path d="M-20 191Q100 114 190 149T330 115T452 105T650-40"/><path d="M-20 209Q100 132 190 167T330 133T452 123T650-22"/><path d="M-20 225Q100 148 190 183T330 149T452 139T650-6"/>
      </svg>
    </section>
    <section class="auth-content"><div class="auth-form-wrap">
      <div class="auth-mobile-brand">${brand()}</div>
      <span class="tile green">${icon('lock')}</span>
      <h2>Вход в My Finance</h2>
      <p class="muted">Введите данные своего аккаунта Supabase.</p>
      <form id="login-form" class="form-stack">
        ${field('Электронная почта', 'email', '', 'type="email" autocomplete="username" placeholder="name@example.com" maxlength="254" required')}
        <label class="field"><span>Пароль</span><div class="password-field"><input name="password" type="password" autocomplete="current-password" placeholder="Ваш пароль" required>${iconButton('toggle-password', 'Показать пароль', 'eye')}</div></label>
        <p id="login-error" class="error-text" role="alert">${h(state.error || '')}</p>
        <button type="submit" class="primary"${state.online ? '' : ' disabled'}>Войти</button>
      </form>
      <div class="auth-note">${icon(state.online ? 'lock' : 'info', 15)}${state.online ? 'Доступ к данным защищён учётной записью' : 'Нет интернета. Для входа нужно соединение.'}</div>
    </div></section>
  </main>`;
}

function nav(state, mobile = false) {
  return `<nav class="${mobile ? 'bottom-nav' : 'side-nav'}" aria-label="${mobile ? 'Меню телефона' : 'Основное меню'}">
    ${NAV.map(([route, label, glyph]) => `<button type="button" class="nav-item${state.route === route ? ' active' : ''}${route === 'add' ? ' nav-add' : ''}"
      data-action="${route === 'add' ? 'add:expense' : 'nav:' + route}"${state.route === route ? ' aria-current="page"' : ''}>
      <span class="nav-icon">${icon(glyph, route === 'add' ? 24 : 21)}</span><span>${label}</span></button>`).join('')}
  </nav>`;
}

export function shell(state, content) {
  const status = !state.online ? 'Нет сети' : ({ loading: 'Синхронизация…', error: 'Ошибка синхронизации', ready: 'Синхронизировано' })[state.sync] || 'Подключение…';
  const initials = Array.from(state.user.email || 'MF').slice(0, 2).join('').toUpperCase();
  return `<a href="#main-view" class="skip">К содержимому</a><div class="layout">
    <aside class="sidebar">${brand()}${nav(state)}
      <div class="sidebar-footer"><button class="profile-button" data-action="nav:settings"><span class="avatar">${h(initials)}</span>
        <span><strong>Личный аккаунт</strong><small>${h(state.user.email)}</small></span></button></div>
    </aside>
    <div class="workspace">
      <header class="topbar"><div class="top-brand">${brand()}</div><span class="breadcrumb">My Finance <span>/</span> ${NAV.find(([route]) => route === state.route)?.[1] || 'Главная'}</span>
      <div class="top-actions"><span class="sync ${state.sync === 'ready' && state.online ? 'synced' : ''}" id="sync-state" role="status">${h(status)}</span>
      ${iconButton('refresh', 'Синхронизировать', 'refresh')}</div></header>
      ${state.online ? '' : '<div class="banner" role="status">Нет интернета. Доступны данные последней загрузки. Для записи требуется подключение.</div>'}
      ${state.error ? `<div class="banner error" role="alert">${icon('info', 18)}<span>${h(state.error)}</span>${button('refresh', 'Повторить', '', 'subtle')}</div>` : ''}
      <main id="main-view" tabindex="-1">${content}</main>
    </div>
  </div>${nav(state, true)}`;
}

export function monthControl(state) {
  return `<div class="month-control" aria-label="Период">
    ${iconButton('month:-1', 'Предыдущий месяц', 'left')}
    <button class="month-label" type="button" data-action="choose-month">${icon('calendar', 17)}${h(monthLabel(state.month))}</button>
    ${iconButton('month:1', 'Следующий месяц', 'right')}
  </div>`;
}

const heading = (title, subtitle, controls = '') =>
  `<div class="page-heading"><div><h1>${h(title)}</h1>${subtitle ? `<p>${h(subtitle)}</p>` : ''}</div><div class="heading-controls">${controls}</div></div>`;

function summaryCard(label, value, glyph, tone, detail = '') {
  return `<article class="card metric"><div class="metric-head"><span class="tile ${tone}">${icon(glyph, 19)}</span><span>${h(label)}</span></div>
    <strong>${value == null ? '—' : rub(value)}</strong>${detail ? `<span class="metric-note">${h(detail)}</span>` : ''}</article>`;
}

function hero(data, month) {
  const { current, balances, forecast, planned } = data;
  const dates = month === monthOf(today()) ? 'На сегодня' : month < monthOf(today()) ? 'На конец месяца' : 'На сегодня';
  return `<section class="hero" aria-label="Доступные средства">
    <div class="hero-body">
      <div class="hero-label">${icon('wallet', 20)} Доступные средства <small>${dates}</small></div>
      <div class="hero-money">${rub(balances.balance)}</div>
      <p class="hero-caption">Без средств в накоплениях</p>
    </div>
    <svg class="hero-art" viewBox="0 0 520 218" preserveAspectRatio="xMaxYMax slice" fill="none" aria-hidden="true">
      <defs><linearGradient id="ripple"><stop stop-color="#8affc9" stop-opacity="0"/><stop offset="1" stop-color="#8affc9" stop-opacity=".44"/></linearGradient></defs>
      <g stroke="url(#ripple)">
        <path d="M8 225C130 116 181 236 294 133S407 125 537-42"/><path d="M8 235C130 126 181 246 294 143S407 135 537-32"/>
        <path d="M8 245C130 136 181 256 294 153S407 145 537-22"/><path d="M8 255C130 146 181 266 294 163S407 155 537-12"/>
        <path d="M8 265C130 156 181 276 294 173S407 165 537-2"/><path d="M8 275C130 166 181 286 294 183S407 175 537 8"/>
        <path d="M8 285C130 176 181 296 294 193S407 185 537 18"/><path d="M8 295C130 186 181 306 294 203S407 195 537 28"/>
        <path d="M8 305C130 196 181 316 294 213S407 205 537 38"/>
      </g>
    </svg>
    <div class="hero-footer">
      <div><span class="hero-dot"></span><span>Доходы за месяц</span><strong>${rub(current.income)}</strong></div>
      <div><span class="hero-dot red"></span><span>Расходы за месяц</span><strong class="expense-value">${rub(current.expense)}</strong></div>
      <div><span class="hero-dot ghost"></span><span>После платежей · прогноз</span><strong>${rub(forecast)}</strong>
        <span class="sr-only">Запланировано ${rub(planned)}</span></div>
    </div>
  </section>`;
}

export function donut(sums, action = 'donut') {
  const categories = categoryTotals(sums);
  const groups = categories.length > 7 ? [...categories.slice(0, 7),
    ['Остальные категории', categories.slice(7).reduce((sum, [, amount]) => sum + amount, 0)]] : categories;
  let offset = 0;
  const segments = groups.map(([name, amount], index) => {
    const length = amount / sums.expense * 100;
    const shape = `<circle cx="80" cy="80" r="61" pathLength="100" fill="none" stroke="${COLORS[index]}" stroke-width="14"
      stroke-dasharray="${length} ${100 - length}" stroke-dashoffset="${-offset}" transform="rotate(-90 80 80)"
      data-action="${action}:${index}" class="donut-segment"><title>${h(name)} · ${rub(amount)}</title></circle>`;
    offset += length;
    return shape;
  }).join('');
  return `<div class="donut-grid" data-chart-group>
    <div class="donut-graphic"><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="61" fill="none" stroke="#303d37" stroke-width="14"/>${segments}</svg>
      <div class="donut-center"><span data-chart-label>Всего расходов</span><strong data-chart-amount>${rub(sums.expense)}</strong></div>
    </div>
    <div class="chart-legend">${groups.length ? groups.map(([name, amount], index) =>
      `<button class="legend-row" data-action="${action}:${index}" aria-pressed="false" data-label="${h(name)}" data-amount="${h(rub(amount))}">
       <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="${COLORS[index]}"/></svg><span>${h(name)}</span><strong>${Math.round(amount / sums.expense * 100)}%</strong></button>`).join('') :
    '<p class="muted">Категории появятся после добавления расходов.</p>'}</div>
    <span class="sr-only" data-chart-total="${h(rub(sums.expense))}"></span>
  </div>`;
}

export function operationRow(record) {
  const positive = record.type === 'income' || record.type === 'withdrawal';
  const tone = record.type === 'deposit' || record.type === 'withdrawal' ? 'violet' : positive ? 'green' : 'coral';
  const detail = [dateLabel(record.date), record.note].filter(Boolean).join(' · ');
  return `<button type="button" class="record-row" data-action="edit:${record.table}:${h(record.row.id)}">
    <span class="tile ${tone}">${icon(operationIcon(record), 19)}</span>
    <span class="record-text"><strong>${h(record.category)}</strong><small>${h(detail)}</small></span>
    <span class="record-amount ${tone}">${signedRub(record.amount, positive)}</span>${icon('right', 15)}
  </button>`;
}

function paymentRow(row) {
  const status = row.is_paid ? 'Оплачен' : row.due_date < today() ? 'Просрочен' : row.due_date === today() ? 'Сегодня' : row.virtual ? 'В плане' : 'Ожидает оплаты';
  const color = row.is_paid ? 'green' : status === 'Просрочен' ? 'coral' : 'dim';
  const action = row.virtual ? 'virtual:' + row.name : 'edit:monthly_payments:' + row.id;
  return `<button type="button" class="record-row payment-row" data-action="${h(action)}">
    <span class="tile ${isSavingsPayment(row) ? 'violet' : 'green'}">${icon(isSavingsPayment(row) ? 'savings' : 'calendar', 19)}</span>
    <span class="record-text"><strong>${h(row.name)}</strong><small>${dateLabel(row.due_date)} · <span class="${color}">${h(status)}</span></small></span>
    <span class="record-amount">${rub(row.is_paid ? paymentActual(row) : cents(row.amount))}</span>${icon('right', 15)}
  </button>`;
}

export function overview(state, records, settings) {
  const virtual = projectPayments(settings, state.data.monthly_payments, state.month).map(row => ({ ...row, virtual: true }));
  const d = dashboard({ ...state.data, monthly_payments: [...state.data.monthly_payments, ...virtual] }, records, state.month, settings);
  const monthPayments = [...state.data.monthly_payments.filter(row => row.month === state.month), ...virtual]
    .sort((a, b) => Number(a.is_paid) - Number(b.is_paid) || a.due_date.localeCompare(b.due_date));
  const recent = records.filter(item => item.date <= today() && isInMonth(item.date, state.month)).slice(0, 5);
  const over = Object.entries(settings.limits).filter(([name, amount]) => (d.current.categories.get(name) || 0) > cents(amount));
  return `${heading('Главная', 'Баланс, платежи и расходы за выбранный период.', monthControl(state))}
  ${over.length ? `<div class="budget-banner" role="status"><span>${icon('info', 17)} Превышен бюджет: ${h(over.map(([name]) => name).join(', '))}</span>${button('nav:analytics', 'К лимитам', '', 'subtle')}</div>` : ''}
  <div class="dashboard-grid">
    <div class="dashboard-main">
      ${hero(d, state.month)}
      <div class="metric-grid">
        ${summaryCard('Накопления', d.balances.savings, 'savings', 'violet', 'Общий остаток к концу периода')}
        ${summaryCard('Дневной бюджет', d.dailyBudget, 'wallet', 'green', d.dailyBudget === null ? 'Доход ожидается сегодня или дата неизвестна' : 'По текущему остатку до поступления')}
      </div>
      <article class="card panel">
        ${cardHeader('Структура расходов', 'Фактические траты за выбранный месяц')}
        ${donut(d.current)}
      </article>
      <article class="card panel">
        ${cardHeader('Последние операции', '', button('nav:history', 'Вся история', '', 'subtle'))}
        ${recent.length ? `<div class="rows">${recent.map(operationRow).join('')}</div>` : empty('За этот месяц операций пока нет', 'Они появятся здесь после добавления.', 'list')}
      </article>
    </div>
    <div class="dashboard-side">
      <div class="quick-actions">
        ${button('add:expense', 'Новый расход', 'add', 'primary')}
        ${button('add:income', 'Доход', 'down')}
      </div>
      <article class="card panel payday">
        <div class="payday-top"><span class="tile green">${icon('calendar', 21)}</span><span class="payday-tag">ПРОГНОЗ</span></div>
        <h2>Ближайшее поступление</h2>
        ${d.upcomingPayday ? `<strong>${capitalize(dateLabel(d.upcomingPayday.date))}</strong><p>${h(d.upcomingPayday.type === 'salary' ? 'Зарплата' : 'Аванс')} · ${weekdayLabel(d.upcomingPayday.date)}</p>
          <span class="badge green">${d.untilPayday ? `До поступления: ${d.untilPayday} дн.` : 'Сегодня'}</span>` : '<p>В расписании пока нет даты.</p>'}
      </article>
      <article class="card panel">
        ${cardHeader('Обязательные платежи', 'К оплате: ' + rub(d.planned))}
        ${monthPayments.length ? `<div class="rows">${monthPayments.map(paymentRow).join('')}</div>` : empty('Нет платежей за этот месяц', 'Настройте суммы и даты в разделе «Настройки».', 'calendar')}
        <div class="panel-actions">${virtual.length ? button('generate', 'Сформировать платежи', 'add') : button('nav:settings', 'Настроить платежи', 'settings', 'subtle')}</div>
      </article>
    </div>
  </div>`;
}

export function filteredRecords(records, filters) {
  const query = (filters.query ?? '').trim().toLocaleLowerCase('ru');
  const filtered = records.filter(row => (!filters.from || row.date >= filters.from) && (!filters.to || row.date <= filters.to)
    && (!filters.type || row.type === filters.type) && (!filters.category || row.category === filters.category)
    && (!query || [row.category, row.note, row.date, TYPES[row.type], rub(row.amount)].some(value => String(value ?? '').toLocaleLowerCase('ru').includes(query))));
  if (filters.sort === 'oldest') return filtered.reverse();
  if (filters.sort === 'amount') return filtered.sort((a, b) => b.amount - a.amount);
  return filtered;
}

export function historyResults(records, filters, limit) {
  const rows = filteredRecords(records, filters);
  return rows.length ? `<div class="results-caption">Операций: ${rows.length}</div><div class="rows">${rows.slice(0, limit).map(operationRow).join('')}</div>
    ${rows.length > limit ? `<div class="panel-actions">${button('more-history', 'Показать ещё', 'list')}</div>` : ''}` :
    empty('Операции не найдены', 'Добавьте операцию или измените фильтры.', 'search');
}

export function history(state, records) {
  const f = state.filters;
  const categories = [...new Set(records.map(row => row.category))].sort((a, b) => a.localeCompare(b, 'ru'));
  const selector = (name, label, choices) => `<label class="field"><span>${label}</span><select name="${name}">${choices.map(([value, display]) => option(value, display, f[name])).join('')}</select></label>`;
  return `${heading('Операции', 'Все движения средств в одном месте.', button('export-csv', 'Скачать CSV', 'download') + button('add:expense', 'Добавить', 'add', 'primary'))}
  <section class="card panel"><form id="filters" class="filters">
    ${field('Поиск', 'query', f.query, 'type="search" placeholder="Название, комментарий или сумма"')}
    ${selector('type', 'Тип', [['', 'Все операции'], ...Object.entries(TYPES)])}
    ${selector('category', 'Категория', [['', 'Все категории'], ...categories.map(name => [name, name])])}
    ${field('С даты', 'from', f.from, 'type="date"')}${field('По дату', 'to', f.to, 'type="date"')}
    ${selector('sort', 'Порядок', [['newest', 'Сначала новые'], ['oldest', 'Сначала старые'], ['amount', 'По сумме']])}
    ${button('clear-filters', 'Сбросить', 'close', 'subtle')}
  </form><hr><div id="history-results">${historyResults(records, f, state.historyLimit)}</div></section>`;
}

function trendChart(points, metric) {
  const chartId = 'chart-' + ++chartCount;
  const getValues = point => metric === 'flow' ? [point.income, point.expense] : [point[metric]];
  const values = points.flatMap(getValues);
  const upper = Math.max(...values, 0);
  const lower = Math.min(...values, 0);
  const scale = value => 14 + (upper - value) * 138 / Math.max(upper - lower, 1);
  const base = scale(0);
  return `<div class="trend" data-chart-group>
    <div class="trend-bars">${points.map((point, index) => {
      const group = getValues(point);
      const formatted = metric === 'flow' ? `Доходы ${rub(group[0])} · расходы ${rub(group[1])}` : rub(group[0]);
      const date = monthLabel(point.date);
      return `<button type="button" class="trend-month" data-action="trend:${chartId}:${index}" data-label="${h(date)}" data-amount="${h(formatted)}" aria-pressed="${index === points.length - 1}" aria-label="${h(date + '. ' + formatted)}">
        <svg viewBox="0 0 30 160" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" x2="30" y1="${base}" y2="${base}" stroke="#33443d"/>
          ${group.map((value, bar) => `<rect x="${group.length === 1 ? 7 : 3 + bar * 13}" y="${Math.min(scale(value), base)}"
          width="${group.length === 1 ? 16 : 11}" height="${Math.max(2, Math.abs(scale(value) - base))}" rx="3"
          fill="${bar ? COLORS[2] : COLORS[0]}" opacity="${value ? '1' : '.27'}"/>`).join('')}
        </svg><span>${dateLabel(point.date).replace(/^1\s/, '').replace('.', '')}</span></button>`;
    }).join('')}</div>
    <div class="trend-detail"><span data-chart-label></span><strong data-chart-amount></strong></div>
  </div>`;
}

function limitsView(sums, settings, monthlyCount) {
  const rows = Object.entries(settings.limits);
  if (!rows.length) return empty('Лимиты ещё не настроены', 'Установите сумму для любой категории в разделе «Настройки».', 'filter');
  return `<div class="limit-list">${rows.map(([name, amount]) => {
    const total = sums.categories.get(name) || 0;
    const limit = cents(amount) * monthlyCount;
    return `<div class="limit-item ${total > limit ? 'over' : ''}"><div><strong>${h(name)}</strong><span>${rub(total)} из ${rub(limit)}</span></div>
    <progress value="${Math.min(total, limit)}" max="${limit}" aria-label="${h(name)}"></progress>${total > limit ? `<small>Превышение на ${rub(total - limit)}</small>` : ''}</div>`;
  }).join('')}</div>`;
}

export function analytics(state, records, settings) {
  const actual = records.filter(row => row.date <= today());
  const y = yearOf(state.month);
  const yearly = state.yearly;
  const selected = actual.filter(row => yearly ? yearOf(row.date) === y : isInMonth(row.date, state.month));
  const t = totals(selected);
  const previous = totals(actual.filter(row => isInMonth(row.date, shiftMonth(state.month, -1))));
  const monthly = totals(actual.filter(row => isInMonth(row.date, state.month)));
  const points = trend(actual, state.month, yearly);
  const monthCount = y < yearOf(today()) ? 12 : y === yearOf(today()) ? Number(today().slice(5, 7)) : 0;
  const ytd = totals(actual.filter(row => yearOf(row.date) === y));
  const average = monthCount ? Math.round(ytd.expense / monthCount) : 0;
  const diff = monthly.expense - previous.expense;
  const tabs = `<div class="segmented" aria-label="Тип периода"><button data-action="period:month" aria-pressed="${!yearly}">Месяц</button><button data-action="period:year" aria-pressed="${yearly}">Год</button></div>`;
  return `${heading('Аналитика', 'Доходы, расходы и накопления в динамике.', monthControl(state) + tabs)}
    <div class="analytics-metrics">
      ${summaryCard('Доходы', t.income, 'down', 'green')}
      ${summaryCard('Расходы', t.expense, 'up', 'coral')}
      ${summaryCard('Изменение накоплений', t.savings, 'savings', 'violet')}
      ${summaryCard('Средние расходы в месяц', average, 'chart', 'green', y + ' год · с начала года')}
    </div>
    <div class="analytics-grid">
      <article class="card panel">${cardHeader('Доходы и расходы', yearly ? y + ' год' : 'Последние шесть месяцев')}${trendChart(points, 'flow')}<div class="chart-key"><span>Доходы</span><span>Расходы</span></div></article>
      <article class="card panel">${cardHeader('Расходы по категориям')}${donut(t)}</article>
      <article class="card panel">${cardHeader('Накопления', `Пополнения ${rub(t.deposit)} · снятия ${rub(t.withdrawal)}`)}${trendChart(points, 'savingsBalance')}
        <div class="panel-actions">${button('add:deposit', 'Пополнить', 'add')}${button('add:withdrawal', 'Снять', 'up', 'subtle')}</div>
        ${selected.some(row => ['deposit', 'withdrawal'].includes(row.type)) ? `<details class="savings-details"><summary>История накоплений за период</summary><div class="rows">${selected.filter(row => ['deposit', 'withdrawal'].includes(row.type)).map(operationRow).join('')}</div></details>` : ''}
      </article>
      <article class="card panel">${cardHeader('Траты на автомобиль', 'Топливо, обслуживание и автокредит')}${trendChart(points, 'car')}</article>
      <article class="card panel">${cardHeader('Репетиторство', `За месяц ${rub(monthly.tutoring)} · за год ${rub(ytd.tutoring)}`)}${trendChart(points, 'tutoring')}</article>
      <article class="card panel">${cardHeader('Расходы по месяцам', monthLabel(shiftMonth(state.month, -1)) + ' и ' + monthLabel(state.month))}
        <div class="comparison"><div><span>Месяцем ранее</span><strong>${rub(previous.expense)}</strong></div><div><span>Выбранный месяц</span><strong>${rub(monthly.expense)}</strong></div>
        <div><span>Изменение</span><strong class="${diff > 0 ? 'coral' : diff < 0 ? 'green' : ''}">${diff ? signedRub(Math.abs(diff), diff > 0) : rub(0)}</strong></div>
        <div><span>Доля обязательных платежей в доходах за период</span><strong>${t.income ? Math.round(t.mandatory / t.income * 100) + '%' : '—'}</strong></div></div>
      </article>
      <article class="card panel">${cardHeader('Лимиты расходов', yearly ? 'Лимиты за прошедшие месяцы года' : 'Месячный бюджет', button('nav:settings', 'Настроить', 'settings', 'subtle'))}
        ${yearly && !monthCount ? empty('Год ещё не начался', '', 'calendar') : limitsView(t, settings, yearly ? monthCount : 1)}
      </article>
    </div>`;
}

export function settingsPage(state, settings) {
  const dayInput = 'type="number" min="1" max="31" step="1" inputmode="numeric" required';
  return `${heading('Настройки', 'Расписание, категории и управление данными.')}
    <div class="settings-grid">
      <article class="card panel">${cardHeader('Расписание и платежи', 'Суммы и даты применяются к новым плановым платежам.')}
        <form id="schedule-form" class="form-stack" data-revision="${h(state.data.settings?.revision ?? '')}">
          <div class="two-fields">${field('День зарплаты', 'salary_day', settings.salary_day, dayInput)}${field('День аванса', 'advance_day', settings.advance_day, dayInput)}</div>
          ${paymentTemplates(settings).map((plan, index) => `<fieldset class="plan-fields"><legend>${h(plan.name)}
            ${plan.field ? '' : iconButton('remove-template:' + index, 'Убрать из расписания', 'trash')}</legend><div class="two-fields">
            ${moneyField('Сумма, ₽', 'amount-' + index, plan.amount ?? 0)}${field('День месяца', 'day-' + index, plan.day, dayInput)}</div></fieldset>`).join('')}
          <div class="form-actions"><button type="submit" class="primary">Сохранить</button>${button('add-template', 'Новый платёж', 'add')}</div>
          <p class="error-text inline-error" role="alert"></p>
        </form>
      </article>
      <div class="settings-side">
        <article class="card panel">${cardHeader('Категории и лимиты', 'Суммы лимитов рассчитываются на месяц.')}
          <div class="settings-categories">${settings.categories.map(name => `<button type="button" class="category-setting" data-action="limit:${h(name)}">
            <span>${h(name)}</span><strong>${Object.hasOwn(settings.limits, name) ? rub(cents(settings.limits[name])) : 'Без лимита'}</strong>${icon('edit', 16)}</button>`).join('')}</div>
          <div class="panel-actions">${button('add-category', 'Новая категория', 'add')}</div>
        </article>
        <article class="card panel">${cardHeader('Резервная копия', 'Сохраните операции, платежи и настройки в JSON.')}
          <div class="panel-actions">${button('export-json', 'Скачать JSON', 'download')}${button('import-json', 'Восстановить', 'upload')}</div>
          <input type="file" id="backup-file" accept="application/json,.json" hidden>
        </article>
        <article class="card panel">${cardHeader('Аккаунт', state.user.email)}
          <div class="panel-actions">${button('sign-out', 'Выйти из аккаунта', 'logout')}</div>
        </article>
      </div>
    </div>`;
}

export function hydrateCharts(root) {
  for (const selected of root.querySelectorAll('.trend-month[aria-pressed="true"]')) {
    const group = selected.closest('[data-chart-group]');
    group.querySelector('[data-chart-label]').textContent = selected.dataset.label;
    group.querySelector('[data-chart-amount]').textContent = selected.dataset.amount;
  }
}
