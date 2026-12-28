// Add / edit a transaction. The lower half of the screen swaps between a
// calculator keypad, the category grid, the account grid and a date picker.

import { $, $$, esc, icon, money, calc, niceDate, today, addMonths, monthLabel } from './util.js';
import { S, saveTx, removeTx, cats, catObj, allTx, setSettings } from './store.js';
import { ui, defPage, on, onInput, render, push, pop, swap, closeSheet, confirmBox, toast, afterRender } from './shell.js';
import { monthGrid } from './parts.js';
import { syncSoon } from './sync.js';

const TITLES = { income: 'Income', expense: 'Expense', transfer: 'Transfer' };

function blank(over = {}) {
  return {
    id: '', type: 'expense', date: today(), expr: '', category: '', sub: '', account: '', toAccount: '', note: '', desc: '', by: '',
    active: 'amount', isNew: true, calMonth: (over.date || today()).slice(0, 7), ...over,
  };
}
const amountOf = (f) => calc(f.expr) || 0;
const flow = (f) => (f.type === 'transfer' ? ['amount', 'account', 'toAccount', 'note'] : ['amount', 'category', 'account', 'note']);

function advance(f, from) {
  if (!f.isNew) { f.active = ''; return; }
  const order = flow(f);
  const filled = { amount: amountOf(f) > 0, category: !!f.category, account: !!f.account, toAccount: !!f.toAccount, note: false };
  let i = order.indexOf(from) + 1;
  while (i < order.length - 1 && filled[order[i]]) i++;
  f.active = order[i] || '';
}

defPage(
  'form',
  (p) => {
    const f = p.f;
    const isT = f.type === 'transfer';
    const row = (key, label, value, placeholder = '') =>
      `<button class="frow ${f.active === key || (key === 'category' && f.active === 'sub') ? 'on' : ''}" data-act="fField" data-f="${key}"><label>${label}</label><span class="fval ${value ? '' : 'ph'}">${value || placeholder}</span></button>`;
    const amtText = amountText(f);
    return `<header class="bar">
        <button class="ib" data-act="back">${icon('back')}</button>
        <div class="title left">${TITLES[f.type]}</div>
        <div class="bar-r">
          <button class="ib" data-act="fStar" title="Bookmark">${icon('star')}</button>
          ${f.isNew ? '' : `<button class="ib" data-act="fCopy" title="Copy">${icon('copy')}</button><button class="ib" data-act="fDelete" title="Delete">${icon('trash')}</button>`}
        </div>
      </header>
      <div class="seg3 ${f.type}">${['income', 'expense', 'transfer']
        .map((t) => `<button class="${f.type === t ? 'on' : ''}" data-act="fType" data-t="${t}">${TITLES[t]}</button>`)
        .join('')}</div>
      <main class="scroll form">
        ${row('date', 'Date', niceDate(f.date))}
        ${row('amount', 'Amount', amtText, '')}
        ${isT ? row('account', 'From', esc(f.account)) : row('category', 'Category', esc(f.category) + (f.sub ? '/' + esc(f.sub) : ''))}
        ${isT ? row('toAccount', 'To', esc(f.toAccount)) : row('account', 'Account', esc(f.account))}
        <label class="frow ${f.active === 'note' ? 'on' : ''}"><span class="flabel">Note</span>
          <input id="fnote" data-inp="fNote" type="text" value="${esc(f.note)}" autocomplete="off" enterkeyhint="done"></label>
        <div id="sugg" class="sugg">${f.active === 'note' ? suggestions(f) : ''}</div>
        <div class="fgap"></div>
        <textarea class="fdesc" data-inp="fDesc" placeholder="Description" rows="2">${esc(f.desc)}</textarea>
        ${!f.isNew && f.by ? `<div class="fmeta">Added by ${esc(f.by)}</div>` : ''}
        <div class="fbtns ${f.type}">
          <button class="save" data-act="fSave">Save</button>
          ${f.isNew ? '<button class="cont" data-act="fContinue">Continue</button>' : ''}
        </div>
        <div class="panel-space ${panelOpen(f) ? 'open' : ''}"></div>
      </main>
      ${panelOpen(f) ? `<div class="panel ${shownPanel === f.active ? '' : 'anim'}">${panel(f)}</div>` : ''}`;
  },
  { typing: true }
);

const amountText = (f) => {
  if (!f.expr) return '';
  if (f.active !== 'amount') return esc(money(amountOf(f)));
  if (/[÷×−+]/.test(f.expr.slice(1))) return esc(f.expr);
  return esc(S.settings.currency ? S.settings.currency + ' ' : '') + esc(prettyExpr(f.expr));
};
let shownPanel = '';
const panelOpen = (f) => ['amount', 'category', 'sub', 'account', 'toAccount', 'date'].includes(f.active);
const prettyExpr = (e) => {
  const [a, b] = e.split('.');
  const head = Number(a || 0).toLocaleString(S.settings.grouping || 'en-US');
  return b !== undefined ? `${head}.${b}` : head;
};

function panel(f) {
  const head = (t, extra = '') => `<div class="panel-h"><span>${t}</span><span class="grow"></span>${extra}<button data-act="fClose">${icon('close')}</button></div>`;
  if (f.active === 'amount') {
    const keys = ['+', '−', '×', '÷', '7', '8', '9', '=', '4', '5', '6', '.', '1', '2', '3', '⌫', '', '0', '', 'OK'];
    return `${head('Amount')}<div class="keys">${keys
      .map((k) => (k ? `<button class="${/[÷×−+=]/.test(k) ? 'op' : ''} ${k === 'OK' ? 'done' : ''}" data-act="fKey" data-k="${k}">${k === '⌫' ? icon('backspace') : k}</button>` : '<span></span>'))
      .join('')}</div>`;
  }
  if (f.active === 'category') {
    const list = cats(f.type);
    return `${head('Category', `<button data-act="fEditCats" title="Edit">${icon('edit')}</button>`)}<div class="grid">${list
      .map((c) => `<button class="${f.category === c.name ? 'on' : ''}" data-act="fPick" data-f="category" data-v="${esc(c.name)}"><span class="g-ic">${c.icon || ''}</span>${esc(c.name)}</button>`)
      .join('')}</div>`;
  }
  if (f.active === 'sub') {
    const c = catObj(f.type, f.category);
    return `${head(esc(f.category), `<button class="txt" data-act="fField" data-f="category">All categories</button>`)}<div class="grid">
      <button class="${f.sub ? '' : 'on'}" data-act="fPick" data-f="sub" data-v="">${esc(f.category)} only</button>${(c ? c.subs || [] : [])
        .map((x) => `<button class="${f.sub === x ? 'on' : ''}" data-act="fPick" data-f="sub" data-v="${esc(x)}">${esc(x)}</button>`)
        .join('')}</div>`;
  }
  if (f.active === 'account' || f.active === 'toAccount') {
    return `${head(f.type === 'transfer' ? (f.active === 'account' ? 'From' : 'To') : 'Accounts', `<button data-act="fEditAccs" title="Edit">${icon('edit')}</button>`)}<div class="grid">${S.accounts
      .map((a) => `<button class="${f[f.active] === a.name ? 'on' : ''}" data-act="fPick" data-f="${f.active}" data-v="${esc(a.name)}">${esc(a.name)}</button>`)
      .join('')}</div>`;
  }
  if (f.active === 'date') {
    return `${head(
      monthLabel(f.calMonth),
      `<button data-act="fCal" data-d="-1">${icon('left')}</button><button data-act="fCal" data-d="1">${icon('right')}</button><button class="txt" data-act="fToday">Today</button>`
    )}${monthGrid(f.calMonth, { act: 'fDate', selected: f.date })}`;
  }
  return '';
}

function suggestions(f) {
  const q = f.note.trim().toLowerCase();
  const seen = new Set();
  const out = [];
  for (const t of allTx()) {
    const n = (t.note || '').trim();
    if (!n || t.type !== f.type || seen.has(n.toLowerCase())) continue;
    if (q && !n.toLowerCase().includes(q)) continue;
    if (n.toLowerCase() === q) continue;
    seen.add(n.toLowerCase());
    out.push(t);
    if (out.length >= 6) break;
  }
  return out.map((t) => `<button data-act="fSugg" data-id="${esc(t.id)}">${esc(t.note)}</button>`).join('');
}

const cur = () => ui.stack.at(-1)?.f;

function validate(f) {
  const amt = amountOf(f);
  const need = (field, msg) => { f.active = field; render(); toast(msg); return false; };
  if (!(amt > 0)) return need('amount', 'Enter an amount');
  if (f.type === 'transfer') {
    if (!f.account) return need('account', 'Choose the account to move money from');
    if (!f.toAccount) return need('toAccount', 'Choose the account to move money to');
    if (f.account === f.toAccount) return need('toAccount', 'Choose two different accounts');
  } else {
    if (!f.category) return need('category', 'Choose a category');
    if (!f.account) return need('account', 'Choose an account');
  }
  return true;
}

function commit(f) {
  saveTx({ ...f, amount: amountOf(f) });
  syncSoon();
  ui.month = f.date.slice(0, 7);
}

afterRender((top) => {
  shownPanel = top?.page === 'form' && panelOpen(top.f) ? top.f.active : '';
  if (top?.page === 'form' && top.f.active === 'note') {
    const el = $('#fnote');
    if (el && document.activeElement !== el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }
});

on({
  add() { push({ page: 'form', f: blank({ date: ui.tab === 'trans' && ui.month !== today().slice(0, 7) ? ui.month + '-01' : today() }) }); },
  addOn(el) { closeSheet(); push({ page: 'form', f: blank({ date: el.dataset.date }) }); },
  addFor(el) { push({ page: 'form', f: blank({ account: el.dataset.account }) }); },
  editTx(el) {
    const t = S.tx[el.dataset.id];
    if (!t) return;
    closeSheet();
    push({ page: 'form', key: t.id, f: blank({ ...t, expr: String(t.amount), isNew: false, active: '', calMonth: t.date.slice(0, 7) }) });
  },
  bmUse(el) {
    const b = (S.settings.bookmarks || [])[Number(el.dataset.i)];
    if (b) swap({ page: 'form', f: blank({ ...b, expr: String(b.amount || ''), active: b.amount ? '' : 'amount' }) });
  },
  fType(el) {
    const f = cur();
    if (f.type === el.dataset.t) return;
    f.type = el.dataset.t;
    f.category = '';
    f.sub = '';
    if (f.isNew && amountOf(f) > 0) f.active = flow(f)[1];
    render();
  },
  fField(el) { const f = cur(); f.active = f.active === el.dataset.f ? '' : el.dataset.f; if (f.active === 'date') f.calMonth = f.date.slice(0, 7); render(); },
  fClose() { cur().active = ''; render(); },
  fKey(el) {
    const f = cur();
    const k = el.dataset.k;
    let e = f.expr;
    if (k === 'OK') { const v = calc(e); f.expr = v ? String(v) : ''; advance(f, 'amount'); return render(); }
    if (k === '=') { const v = calc(e); e = v ? String(v) : ''; }
    else if (k === '⌫') e = e.slice(0, -1);
    else if (/[÷×−+]/.test(k)) { if (e && !/[÷×−+]$/.test(e)) e += k; else if (e) e = e.slice(0, -1) + k; }
    else if (k === '.') { const last = e.split(/[÷×−+]/).pop(); if (!last.includes('.')) e += last ? '.' : '0.'; }
    else {
      const last = e.split(/[÷×−+]/).pop();
      const dec = last.split('.')[1];
      if (dec !== undefined && dec.length + k.length > 2) return;
      if (last.replace('.', '').length + k.length > 12) return;
      if (last === '0') e = e.slice(0, -1);
      e += k;
    }
    f.expr = e;
    const out = $('[data-f="amount"] .fval');
    if (!out) return render();
    out.innerHTML = amountText(f);
    out.classList.toggle('ph', !f.expr);
  },
  fPick(el) {
    const f = cur();
    const field = el.dataset.f;
    f[field] = el.dataset.v;
    if (field === 'category') {
      f.sub = '';
      const c = catObj(f.type, f.category);
      if (c && c.subs && c.subs.length) { f.active = 'sub'; return render(); }
    }
    advance(f, field === 'sub' ? 'category' : field);
    render();
  },
  fCal(el) { const f = cur(); f.calMonth = addMonths(f.calMonth, Number(el.dataset.d)); render(); },
  fToday() { const f = cur(); f.date = today(); f.calMonth = f.date.slice(0, 7); f.active = ''; render(); },
  fDate(el) { const f = cur(); f.date = el.dataset.date; f.active = f.isNew && !amountOf(f) ? 'amount' : ''; render(); },
  fSugg(el) {
    const f = cur();
    const t = S.tx[el.dataset.id];
    if (!t) return;
    f.note = t.note;
    if (!f.category) { f.category = t.category; f.sub = t.sub || ''; }
    if (!f.account) f.account = t.account;
    if (!f.toAccount) f.toAccount = t.toAccount;
    if (!amountOf(f)) f.expr = String(t.amount);
    f.active = '';
    render();
  },
  fSave() { const f = cur(); if (!validate(f)) return; commit(f); pop(); },
  fContinue() {
    const f = cur();
    if (!validate(f)) return;
    commit(f);
    toast('Saved');
    swap({ page: 'form', f: blank({ type: f.type, date: f.date, account: f.account }) });
  },
  fDelete() {
    const f = cur();
    confirmBox('Delete this transaction?', 'Delete', () => { removeTx(f.id); syncSoon(); pop(); });
  },
  fCopy() {
    const f = cur();
    swap({ page: 'form', f: blank({ ...f, id: '', by: '', date: today(), isNew: true, active: '' }) });
    toast('Copied. Change what you need, then save.');
  },
  fStar() {
    const f = cur();
    const b = { type: f.type, category: f.category, sub: f.sub, account: f.account, toAccount: f.toAccount, amount: amountOf(f), note: f.note };
    if (!b.account && !b.category && !b.note) return toast('Fill in the details first');
    setSettings({ bookmarks: [...(S.settings.bookmarks || []), b] });
    syncSoon();
    toast('Added to bookmarks');
  },
  fEditCats() { push({ page: 'catList', type: cur().type === 'income' ? 'income' : 'expense' }); },
  fEditAccs() { push({ page: 'accSetting' }); },
});

onInput({
  fNote(el) { const f = cur(); f.note = el.value; f.active = 'note'; const s = $('#sugg'); if (s) s.innerHTML = suggestions(f); },
  fDesc(el) { cur().desc = el.value; },
});

// Tapping into the note or description field closes the keypad panel. This is
// done without a full redraw so the iPhone keyboard stays up.
document.addEventListener('focusin', (e) => {
  const f = cur();
  if (!f || ui.stack.at(-1)?.page !== 'form') return;
  const isNote = e.target.id === 'fnote';
  const isDesc = e.target.classList?.contains('fdesc');
  if (!isNote && !isDesc) return;
  f.active = isNote ? 'note' : '';
  $('.panel')?.remove();
  $('.panel-space')?.classList.remove('open');
  $$('.frow.on').forEach((el) => el.classList.remove('on'));
  if (isNote) {
    e.target.closest('.frow').classList.add('on');
    $('#sugg').innerHTML = suggestions(f);
  }
});
