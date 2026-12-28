// All data lives here. Every change is applied on this phone straight away and
// queued in `outbox`; sync.js sends the queue to the Google Sheet when it can.

import { uid, fmtCfg, monthKey } from './util.js';

const LS_KEY = 'mm.v1';

export const GROUPS = ['Cash', 'Accounts', 'Card', 'Debit Card', 'Savings', 'Top-Up/Prepaid', 'Investments', 'Overdrafts', 'Loan', 'Insurance', 'Others'];

const DEFAULT_ACCOUNTS = [
  { group: 'Cash', name: 'Cash', opening: 0 },
  { group: 'Accounts', name: 'Bank Account', opening: 0 },
  { group: 'Card', name: 'Card', opening: 0 },
];
const DEFAULT_CATEGORIES = [
  ['expense', 'Food', '🍜'], ['expense', 'Social Life', '👫'], ['expense', 'Pets', '🐶'], ['expense', 'Transport', '🚖'],
  ['expense', 'Culture', '🖼️'], ['expense', 'Household', '🪑'], ['expense', 'Apparel', '🧥'], ['expense', 'Beauty', '💄'],
  ['expense', 'Health', '🧘'], ['expense', 'Education', '📙'], ['expense', 'Gift', '🎁'], ['expense', 'Other', '📦'],
  ['income', 'Allowance', '🤑'], ['income', 'Salary', '💰'], ['income', 'Petty cash', '💵'], ['income', 'Bonus', '🏅'], ['income', 'Other', '💎'],
].map(([type, name, icon]) => ({ type, name, icon, budget: 0, subs: [] }));

const DEFAULT_SETTINGS = { currency: 'AED', grouping: 'en-US', weekStart: 0, totalBudget: 0, bookmarks: [] };

function fresh() {
  return {
    conn: null, // { url, key } once linked to the Google Sheet
    me: '', // who uses this phone, written to "Added by"
    theme: 'dark',
    tx: {},
    accounts: DEFAULT_ACCOUNTS.map((a) => ({ ...a })),
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    settings: { ...DEFAULT_SETTINGS },
    since: 0,
    outbox: [],
    lastSync: 0,
    sheetUrl: '',
  };
}

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const s = { ...fresh(), ...JSON.parse(raw) };
      s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
      return s;
    }
  } catch (e) { /* start clean */ }
  return fresh();
}

export const S = load();

let version = 0; // bumped on every change so cached lists know to rebuild
const listeners = new Set();
export const subscribe = (fn) => listeners.add(fn);

let saveTimer = 0;
export function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 150);
}
export function flush() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ }
}
addEventListener('pagehide', flush);

function changed(source = 'local') {
  version++;
  fmtCfg.symbol = S.settings.currency ?? '';
  fmtCfg.grouping = S.settings.grouping || 'en-US';
  persist();
  listeners.forEach((fn) => fn(source));
}
fmtCfg.symbol = S.settings.currency ?? '';
fmtCfg.grouping = S.settings.grouping || 'en-US';

// ---- applying operations ---------------------------------------------------

function applyLocal(op) {
  switch (op.op) {
    case 'upsertTx': S.tx[op.tx.id] = { ...op.tx, tab: monthKey(op.tx.date) }; break;
    case 'deleteTx': delete S.tx[op.id]; break;
    case 'setAccounts': S.accounts = op.accounts.map((a) => ({ ...a })); break;
    case 'setCategories': S.categories = op.categories.map((c) => ({ ...c })); break;
    case 'setSettings': S.settings = { ...DEFAULT_SETTINGS, ...op.settings }; break;
    case 'renameAccount':
      for (const t of Object.values(S.tx)) {
        if (t.account === op.from) t.account = op.to;
        if (t.toAccount === op.from) t.toAccount = op.to;
      }
      break;
    case 'renameCategory':
      for (const t of Object.values(S.tx)) if (t.type === op.type && t.category === op.from) t.category = op.to;
      break;
  }
}

function run(...ops) {
  for (const op of ops) { applyLocal(op); S.outbox.push(op); }
  changed('local');
}

/** Takes what the Sheet sent back and makes it the truth, then re-applies anything still waiting to upload. */
export function applyPull(res) {
  if (res.tabs) {
    for (const [key, list] of Object.entries(res.tabs)) {
      for (const id of Object.keys(S.tx)) if (S.tx[id].tab === key) delete S.tx[id];
      for (const t of list) S.tx[t.id] = { ...t, tab: key };
    }
  }
  if (res.allTabs) {
    const live = new Set(res.allTabs);
    for (const id of Object.keys(S.tx)) if (!live.has(S.tx[id].tab)) delete S.tx[id];
  }
  if (res.accounts && res.accounts.length) S.accounts = res.accounts;
  if (res.categories && res.categories.length) S.categories = res.categories;
  if (res.settings && Object.keys(res.settings).length) S.settings = { ...DEFAULT_SETTINGS, ...res.settings };
  if (res.sheetUrl) S.sheetUrl = res.sheetUrl;
  S.since = res.now || 0;
  S.lastSync = Date.now();
  for (const op of S.outbox) applyLocal(op);
  changed('sync');
}

// ---- actions the screens call ---------------------------------------------

export function saveTx(tx) {
  const t = {
    id: tx.id || uid(),
    date: tx.date,
    type: tx.type,
    category: tx.type === 'transfer' ? '' : tx.category || '',
    sub: tx.type === 'transfer' ? '' : tx.sub || '',
    account: tx.account || '',
    toAccount: tx.type === 'transfer' ? tx.toAccount || '' : '',
    amount: Math.abs(Number(tx.amount) || 0),
    note: tx.note || '',
    desc: tx.desc || '',
    by: tx.by || S.me || '',
    updated: Date.now(),
  };
  run({ op: 'upsertTx', tx: t });
  return t;
}
export const removeTx = (id) => run({ op: 'deleteTx', id });

export function setAccounts(list, rename) {
  const ops = [];
  if (rename && rename.from !== rename.to) ops.push({ op: 'renameAccount', from: rename.from, to: rename.to });
  ops.push({ op: 'setAccounts', accounts: list });
  run(...ops);
}
export function setCategories(list, rename) {
  const ops = [];
  if (rename && rename.from !== rename.to) ops.push({ op: 'renameCategory', type: rename.type, from: rename.from, to: rename.to });
  ops.push({ op: 'setCategories', categories: list });
  run(...ops);
}
export const setSettings = (patch) => run({ op: 'setSettings', settings: { ...S.settings, ...patch } });

/** Things kept only on this phone (name, theme, connection). */
export function setLocal(patch) {
  Object.assign(S, patch);
  changed('local');
}

/** A brand new Sheet link: forget the cached copy and pull everything again. */
export function connect(conn) {
  S.conn = conn;
  S.since = 0;
  S.lastSync = 0;
  changed('local');
}
export function disconnect() {
  S.conn = null;
  S.since = 0;
  changed('local');
}

/** Accepts the setup link, the bare code, or "<script url>?k=<key>". */
export function parseConn(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  const m = s.match(/[#&?]c=([A-Za-z0-9_\-=]+)/);
  if (m) s = m[1];
  if (/^https:\/\/script\.google\.com\//.test(s)) {
    const k = s.match(/[?&]k=([^&#]+)/);
    const url = s.split(/[?#]/)[0];
    return k ? { url, key: decodeURIComponent(k[1]) } : null;
  }
  try {
    const txt = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const i = txt.lastIndexOf('|');
    if (i > 0 && /^https?:\/\//.test(txt)) return { url: txt.slice(0, i), key: txt.slice(i + 1) };
  } catch (e) { /* not a code */ }
  return null;
}

// ---- read helpers -----------------------------------------------------------

let cacheV = -1;
let cacheList = [];
/** Every transaction, newest first. */
export function allTx() {
  if (cacheV !== version) {
    cacheList = Object.values(S.tx).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.updated || 0) - (a.updated || 0)));
    cacheV = version;
  }
  return cacheList;
}
export const txBetween = (from, to) => allTx().filter((t) => t.date >= from && t.date <= to);
export const txOfMonth = (key) => allTx().filter((t) => t.date.startsWith(key));

export function totals(list) {
  let inc = 0, exp = 0;
  for (const t of list) {
    if (t.type === 'income') inc += t.amount;
    else if (t.type === 'expense') exp += t.amount;
  }
  return { inc, exp, total: inc - exp };
}

/** Balance per account, optionally only counting transactions up to a date. */
export function balances(upTo) {
  const b = {};
  for (const a of S.accounts) b[a.name] = Number(a.opening) || 0;
  for (const t of Object.values(S.tx)) {
    if (upTo && t.date > upTo) continue;
    if (t.type === 'income') b[t.account] = (b[t.account] || 0) + t.amount;
    else if (t.type === 'expense') b[t.account] = (b[t.account] || 0) - t.amount;
    else {
      b[t.account] = (b[t.account] || 0) - t.amount;
      if (t.toAccount) b[t.toAccount] = (b[t.toAccount] || 0) + t.amount;
    }
  }
  return b;
}

export const cats = (type) => S.categories.filter((c) => c.type === type);
export const catObj = (type, name) => S.categories.find((x) => x.type === type && x.name === name);
/** The monthly budget to measure against: the total you set, or the sum of the category budgets. */
export function monthBudget() {
  const sum = S.categories.reduce((a, c) => a + (c.type === 'expense' ? Number(c.budget) || 0 : 0), 0);
  return Number(S.settings.totalBudget) || sum;
}
export function catIcon(type, name) {
  const c = S.categories.find((x) => x.type === type && x.name === name);
  return c ? c.icon || '' : '';
}
export const people = () => {
  const set = new Set(['Abhishek', 'Nirja']);
  if (S.me) set.add(S.me);
  for (const t of Object.values(S.tx)) if (t.by) set.add(t.by);
  return [...set];
};
