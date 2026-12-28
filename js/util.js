// Small helpers shared by every screen.

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => ymd(new Date());
export const monthKey = (s) => s.slice(0, 7);
export const thisMonth = () => today().slice(0, 7);

export function addMonths(key, n) {
  let y = Number(key.slice(0, 4));
  let m = Number(key.slice(5)) - 1 + n;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  return `${y}-${pad(m + 1)}`;
}
export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export const daysInMonth = (key) => new Date(Number(key.slice(0, 4)), Number(key.slice(5)), 0).getDate();
export const monthLabel = (key) => `${MON[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;
export const dowOf = (s) => parseYmd(s).getDay();
export const niceDate = (s) => `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)} (${DOW[dowOf(s)]})`;
export const shortDate = (s) => `${Number(s.slice(8))}.${Number(s.slice(5, 7))}`;

/** First day of the week that contains `s`. weekStart: 0 = Sunday, 1 = Monday. */
export function weekStartOf(s, weekStart = 0) {
  const diff = (dowOf(s) - weekStart + 7) % 7;
  return addDays(s, -diff);
}

export function uid() {
  return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---- money ---------------------------------------------------------------
export const fmtCfg = { symbol: 'AED', grouping: 'en-US' };

export function num(n) {
  return (Number(n) || 0).toLocaleString(fmtCfg.grouping, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function money(n) {
  const v = Number(n) || 0;
  const s = num(Math.abs(v));
  const sym = fmtCfg.symbol ? fmtCfg.symbol + ' ' : '';
  return (v < 0 ? '-' : '') + sym + s;
}

/** Evaluates a keypad expression such as "120+35.5×2". Returns null when it is not valid. */
export function calc(expr) {
  const s = String(expr).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[+\-*/.]+$/, '');
  if (!s) return 0;
  if (!/^[0-9+\-*/. ]+$/.test(s)) return null;
  const tokens = s.match(/(\d+\.?\d*|\.\d+|[+\-*/])/g);
  if (!tokens) return null;
  // Two passes: multiply and divide first, then add and subtract.
  const out = [];
  let i = 0;
  let sign = 1;
  const readNum = () => {
    sign = 1;
    while (tokens[i] === '-' || tokens[i] === '+') { if (tokens[i] === '-') sign = -sign; i++; }
    const v = parseFloat(tokens[i++]);
    return isFinite(v) ? sign * v : NaN;
  };
  let cur = readNum();
  while (i < tokens.length) {
    const op = tokens[i++];
    const nxt = readNum();
    if (op === '*') cur *= nxt;
    else if (op === '/') cur = nxt === 0 ? NaN : cur / nxt;
    else { out.push(cur, op); cur = nxt; }
  }
  out.push(cur);
  let total = out[0];
  for (let j = 1; j < out.length; j += 2) total = out[j] === '+' ? total + out[j + 1] : total - out[j + 1];
  if (!isFinite(total)) return null;
  return Math.round(total * 100) / 100;
}

export const sum = (list, f = (x) => x) => list.reduce((a, x) => a + (Number(f(x)) || 0), 0);

export function groupBy(list, f) {
  const m = new Map();
  for (const x of list) {
    const k = f(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

// ---- icons (simple line icons drawn for this app) -------------------------
const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.5 9.7l5.9-.8z"/>',
  filter: '<path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  edit: '<path d="M4 20h4l10.5-10.5-4-4L4 16zM13.5 6.5l4 4"/>',
  book: '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M9 3.5v17M12 8h4M12 12h4"/>',
  bars: '<path d="M4 20h16M7 20v-7M12 20V6M17 20v-10"/>',
  coins: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  dots: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.6A3.8 3.8 0 0 1 17.5 18.5z"/>',
  sheet: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M4 9h16M4 14.5h16M10 9v11.5"/>',
  back: '<path d="M14.5 5l-7 7 7 7"/>',
  swap: '<path d="M7 4v16M7 4L3.5 7.5M7 4l3.5 3.5M17 20V4M17 20l-3.5-3.5M17 20l3.5-3.5"/>',
  backspace: '<path d="M9 5h11v14H9l-6-7zM13 9.5l5 5M18 9.5l-5 5"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  tag: '<path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8.5" cy="8.5" r="1.3"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-1 1.6-2.2-.5-1.4.3-2.8 1.9-2.8H17a3.5 3.5 0 0 0 3.5-3.5c0-4.7-3.8-8.5-8.5-8.5z"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="10" r="1"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.200 1.900 7 5.500"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
};
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}
