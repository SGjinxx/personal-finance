const paths = {
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-6h6v6"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  chart: '<path d="M4 3v17h17M8 15l4-5 4 2 4-6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.65 1.65 0 0 0-2.8 1.2v.3a2 2 0 1 1-4 0v-.2A1.65 1.65 0 0 0 7 17.8l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.65 1.65 0 0 0 3 12.2h-.3a2 2 0 1 1 0-4h.2A1.65 1.65 0 0 0 4.2 5.4l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.65 1.65 0 0 0 9.8 1.4v-.3a2 2 0 1 1 4 0v.2a1.65 1.65 0 0 0 2.8 1.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.65 1.65 0 0 0 1.2 2.8h.3a2 2 0 1 1 0 4h-.2a1.65 1.65 0 0 0-1.3 2.8z" transform="translate(1.5 2.3) scale(.89)"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  down: '<path d="M6 6l12 12M7 18h11V7"/>',
  up: '<path d="M6 18 18 6M7 6h11v11"/>',
  wallet: '<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M21 10h-5a2.5 2.5 0 0 0 0 5h5M16 12.5h.01M5 5l11-2"/>',
  savings: '<path d="M5 6h14v3a7 7 0 0 1-14 0zM9 18h6M12 16v5M8 6V3m8 3V3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4L3 10m0-6v6h6m-5 3a8 8 0 0 0 14 4l3-3m0 6v-6h-6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
  edit: '<path d="m15 5 4 4M4 20l4-.8L20 7a2.8 2.8 0 0 0-4-4L4 15z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  logout: '<path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5m4-14 5 5-5 5m5-5H9"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  bag: '<path d="M5 8h14l1 13H4L5 8Zm4 2V6a3 3 0 0 1 6 0v4"/>',
  coffee: '<path d="M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm13 1h2a2 2 0 0 1 0 4h-2M3 21h17M8 3v2m5-2v2"/>',
  car: '<path d="m4 11 2-6h12l2 6m-17 0h18v7H3zm2 7v3m14-3v3M7 14h.01M17 14h.01"/>',
  bolt: '<path d="m13 2-8 12h6l-1 8 9-12h-6z"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10 18.5h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
  menu: '<path d="M5 12h.01m7 0h.01m7 0h.01" stroke-width="3.5"/>'
};
export const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.wallet}</svg>`;

export const h = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

export const option = (value, label, selected) =>
  `<option value="${h(value)}"${value === selected ? ' selected' : ''}>${h(label)}</option>`;

export const button = (action, label, image, css = 'secondary') =>
  `<button type="button" class="${css}" data-action="${h(action)}">${image ? icon(image, 18) : ''}<span>${h(label)}</span></button>`;

export const iconButton = (action, label, image) =>
  `<button type="button" class="icon-button" data-action="${h(action)}" aria-label="${h(label)}" title="${h(label)}">${icon(image, 18)}</button>`;

export const field = (label, name, value, attributes = '') =>
  `<label class="field"><span>${h(label)}</span><input name="${h(name)}" value="${h(value)}" ${attributes}></label>`;
export const moneyField = (label, name, value, required = true) =>
  field(label, name, value, `inputmode="decimal" placeholder="0,00" maxlength="18" ${required ? 'required' : ''}`);
export const dateField = (label, name, value, max = '') =>
  field(label, name, value, `type="date" min="1900-01-01" ${max ? `max="${h(max)}"` : ''} required`);
export const selectField = (label, name, options) =>
  `<label class="field"><span>${h(label)}</span><select name="${h(name)}">${options}</select></label>`;

export const cardHeader = (title, detail = '', side = '') =>
  `<header class="card-heading"><div><h2>${h(title)}</h2>${detail ? `<p>${h(detail)}</p>` : ''}</div>${side}</header>`;

export const empty = (title, detail, glyph = 'wallet') =>
  `<div class="empty"><span class="tile">${icon(glyph)}</span><strong>${h(title)}</strong>${detail ? `<p>${h(detail)}</p>` : ''}</div>`;

export const operationIcon = record => ({
  income: 'up', payment: 'calendar', deposit: 'savings', withdrawal: 'savings'
})[record.type] || ({
  'Продукты': 'bag', 'Кафе и доставка': 'coffee', 'Топливо': 'car', 'Обслуживание автомобиля': 'car',
  'Связь и интернет': 'phone', 'Подписки': 'bolt'
})[record.category] || 'down';
