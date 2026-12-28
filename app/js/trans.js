// The Trans. tab: Daily, Calendar, Monthly, Summary and Description views,
// plus search and the bookmarks list.

import { $, esc, icon, money, MON, monthLabel, addMonths, addDays, daysInMonth, shortDate, today, weekStartOf, groupBy, sum, niceDate } from './util.js';
import { S, allTx, txOfMonth, totals, people, setSettings, monthBudget } from './store.js';
import { ui, defTab, defPage, on, onInput, render, push, sheet, closeSheet, choose, pageBar, toast } from './shell.js';
import { dayList, totalsStrip, monthGrid, emptyState, txRow } from './parts.js';
import { net } from './sync.js';

const SUBS = [['daily', 'Daily'], ['calendar', 'Calendar'], ['monthly', 'Monthly'], ['summary', 'Summary'], ['desc', 'Description']];

const passes = (t) =>
  (!ui.filter.account || t.account === ui.filter.account || t.toAccount === ui.filter.account) && (!ui.filter.by || t.by === ui.filter.by);
const monthList = (key) => txOfMonth(key).filter(passes);

defTab('trans', () => {
  const yearly = ui.sub === 'monthly';
  const list = yearly ? allTx().filter((t) => t.date.startsWith(String(ui.year)) && passes(t)) : monthList(ui.month);
  const filtered = ui.filter.account || ui.filter.by;
  let body = '';
  if (ui.sub === 'daily') body = dayList(list);
  else if (ui.sub === 'calendar') body = calendarView(list);
  else if (ui.sub === 'monthly') body = monthlyView(list);
  else if (ui.sub === 'summary') body = summaryView(list);
  else body = descView(list);

  return `<header class="bar">
      <button class="ib" data-act="search">${icon('search')}</button>
      <div class="title">Trans.</div>
      <div class="bar-r">
        <button class="ib" data-act="bookmarks">${icon('star')}</button>
        <button class="ib ${filtered ? 'hot' : ''}" data-act="filter">${icon('filter')}</button>
      </div>
    </header>
    <div class="monthnav">
      <button class="ib" data-act="mPrev">${icon('left')}</button>
      <button class="mlabel" data-act="mPick">${yearly ? ui.year : monthLabel(ui.month)}</button>
      <button class="ib" data-act="mNext">${icon('right')}</button>
    </div>
    <nav class="subtabs">${SUBS.map(([k, l]) => `<button class="${ui.sub === k ? 'on' : ''}" data-act="sub" data-sub="${k}">${l}</button>`).join('')}</nav>
    ${totalsStrip(list)}
    ${syncBanner()}
    <main class="scroll ${ui.sub === 'calendar' ? 'flush' : ''}">${body}</main>
    <button class="fab" data-act="add" aria-label="Add">${icon('plus')}</button>`;
});

function syncBanner() {
  if (!S.conn) return '';
  const n = S.outbox.length;
  if (net.state === 'auth') return `<div class="banner warn" data-act="openConnect">Google Sheet link was refused. Tap to reconnect.</div>`;
  if (n && net.state !== 'syncing' && net.state !== 'idle') return `<div class="banner">Offline. ${n} change${n > 1 ? 's' : ''} will upload when you are back online.</div>`;
  return '';
}

// ---- Calendar ------------------------------------------------------------------

function calendarView(list) {
  const byDay = groupBy(list, (t) => t.date);
  return monthGrid(ui.month, {
    act: 'calDay',
    cell(date) {
      const items = byDay.get(date);
      if (!items) return '';
      const t = totals(items);
      return `${t.inc ? `<i class="inc">${compact(t.inc)}</i>` : ''}${t.exp ? `<i class="exp">${compact(t.exp)}</i>` : ''}<i>${compact(t.total)}</i>`;
    },
  });
}
const compact = (n) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 });

function daySheet(date) {
  const items = monthList(date.slice(0, 7)).filter((t) => t.date === date);
  const t = totals(items);
  sheet(
    `<div class="sheet-h">${niceDate(date)}<button data-act="closeSheet">${icon('close')}</button></div>
     <div class="totals in-sheet"><div><span>Income</span><b class="inc">${money(t.inc)}</b></div><div><span>Exp.</span><b class="exp">${money(t.exp)}</b></div><div><span>Total</span><b>${money(t.total)}</b></div></div>
     <div class="sheet-scroll">${items.length ? items.map((x) => txRow(x)).join('') : emptyState()}</div>
     <button class="fab in-sheet" data-act="addOn" data-date="${date}">${icon('plus')}</button>`,
    'tall'
  );
}

// ---- Monthly --------------------------------------------------------------------

function monthlyView(list) {
  const byMonth = groupBy(list, (t) => t.date.slice(0, 7));
  const nowKey = today().slice(0, 7);
  let html = '<div class="mlist">';
  for (let m = 12; m >= 1; m--) {
    const key = `${ui.year}-${String(m).padStart(2, '0')}`;
    const items = byMonth.get(key) || [];
    if (!items.length && key > nowKey) continue;
    const t = totals(items);
    const open = ui.expMonth === key;
    html += `<button class="mrow ${open ? 'open' : ''}" data-act="mExpand" data-key="${key}">
      <span class="mname">${MON[m - 1]}</span><span class="mrange">1.${m} ~ ${daysInMonth(key)}.${m}</span>
      <span class="grow"></span>
      <span class="mnums"><b class="inc">${money(t.inc)}</b><b class="exp">${money(t.exp)}</b><i>${money(t.total)}</i></span>
    </button>`;
    if (open) html += weeksOf(key, items);
  }
  return html + '</div>';
}

function weeksOf(key, items) {
  const ws = S.settings.weekStart || 0;
  const first = `${key}-01`;
  const last = `${key}-${daysInMonth(key)}`;
  let start = weekStartOf(last, ws);
  let html = '';
  while (addDays(start, 6) >= first) {
    const end = addDays(start, 6);
    const t = totals(items.filter((x) => x.date >= start && x.date <= end));
    html += `<button class="wrow" data-act="mGo" data-key="${key}">
      <span class="mrange">${shortDate(start)} ~ ${shortDate(end)}</span><span class="grow"></span>
      <span class="mnums"><b class="inc">${money(t.inc)}</b><b class="exp">${money(t.exp)}</b><i>${money(t.total)}</i></span>
    </button>`;
    start = addDays(start, -7);
  }
  return html;
}

// ---- Summary ----------------------------------------------------------------------

function summaryView(list) {
  const exp = list.filter((t) => t.type === 'expense');
  const byAcc = [...groupBy(exp, (t) => t.account || 'No account')].map(([name, items]) => [name, sum(items, (t) => t.amount)]).sort((a, b) => b[1] - a[1]);
  const spent = sum(exp, (t) => t.amount);
  const budget = monthBudget();
  const prev = totals(monthList(addMonths(ui.month, -1)));
  const diff = spent - prev.exp;
  const pct = budget ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
  const nowKey = today().slice(0, 7);
  const dayPct = ui.month === nowKey ? Math.round((Number(today().slice(8)) / daysInMonth(ui.month)) * 100) : null;

  return `<div class="cards">
    <section class="card">
      <h3>${icon('coins')} Accounts</h3>
      ${byAcc.length ? byAcc.map(([n, v]) => `<div class="kv"><span>Exp. (${esc(n)})</span><b>${money(v)}</b></div>`).join('') : '<div class="kv"><span>No expenses this month</span></div>'}
    </section>
    <section class="card" data-act="goBudget">
      <h3>${icon('target')} Budget</h3>
      ${
        budget
          ? `<div class="kv"><span>Total budget</span><b>${money(budget)}</b></div>
             <div class="bar-track">${dayPct !== null ? `<span class="today-mark" style="left:${dayPct}%"><u>Today</u></span>` : ''}<span class="bar-fill ${spent > budget ? 'over' : ''}" style="width:${pct}%"></span></div>
             <div class="kv small"><span class="exp">${money(spent)} spent (${budget ? Math.round((spent / budget) * 100) : 0}%)</span><b>${money(budget - spent)} left</b></div>`
          : '<div class="kv"><span>No budget set yet. Tap to add one.</span></div>'
      }
    </section>
    <section class="card">
      <h3>${icon('bars')} Compared with last month</h3>
      <div class="kv"><span>${monthLabel(addMonths(ui.month, -1))} expenses</span><b>${money(prev.exp)}</b></div>
      <div class="kv"><span>${monthLabel(ui.month)} expenses</span><b>${money(spent)}</b></div>
      <div class="kv"><span>Difference</span><b class="${diff > 0 ? 'exp' : 'inc'}">${diff > 0 ? '+' : ''}${money(diff)}</b></div>
    </section>
    ${S.sheetUrl ? `<a class="card link" href="${esc(S.sheetUrl)}" target="_blank" rel="noopener">${icon('sheet')} Open the Google Sheet</a>` : ''}
  </div>`;
}

// ---- Description (grouped by note) ---------------------------------------------------

export function noteTable(list, extra = '') {
  const rows = [...groupBy(list.filter((t) => t.type !== 'transfer'), (t) => (t.note || '').trim() || '(no note)')]
    .map(([note, items]) => ({ note, n: items.length, amt: sum(items, (t) => (t.type === 'income' ? t.amount : -t.amount)) }))
    .sort((a, b) => Math.abs(b.amt) - Math.abs(a.amt));
  if (!rows.length) return emptyState();
  return `<div class="ntable"><div class="nhead"><span>Note</span><span>Count</span><span>Amount</span></div>
    ${rows
      .map((r) => `<button class="nrow" data-act="noteOpen" data-note="${esc(r.note)}" ${extra}><span>${esc(r.note)}</span><span>${r.n}</span><b class="${r.amt >= 0 ? 'inc' : 'exp'}">${money(Math.abs(r.amt))}</b></button>`)
      .join('')}</div>`;
}
const descView = (list) => noteTable(list);

// ---- pages: list by note, search, bookmarks --------------------------------------------

defPage('txlist', (p) => {
  const list = allTx().filter((t) => {
    if (p.from && (t.date < p.from || t.date > p.to)) return false;
    if (p.note !== undefined && ((t.note || '').trim() || '(no note)') !== p.note) return false;
    if (p.type && t.type !== p.type) return false;
    return t.type !== 'transfer';
  });
  return `${pageBar(p.title)}${totalsStrip(list)}<main class="scroll">${dayList(list)}</main>`;
});

const search = { q: '', type: '' };
function searchResults() {
  const q = search.q.trim().toLowerCase();
  if (!q && !search.type) return emptyState('Type to search notes, categories and accounts.');
  const list = allTx().filter((t) => {
    if (search.type && t.type !== search.type) return false;
    if (!q) return true;
    return [t.note, t.desc, t.category, t.sub, t.account, t.toAccount, t.by, String(t.amount)].some((v) => String(v || '').toLowerCase().includes(q));
  });
  return totalsStrip(list) + dayList(list.slice(0, 300));
}
defPage(
  'search',
  () => `<header class="bar"><button class="ib" data-act="back">${icon('back')}</button>
      <input class="searchbox" data-inp="searchQ" type="search" placeholder="Search" value="${esc(search.q)}" autocomplete="off" autocapitalize="off">
    </header>
    <div class="chips">${[['', 'All'], ['income', 'Income'], ['expense', 'Expense'], ['transfer', 'Transfer']]
      .map(([v, l]) => `<button class="${search.type === v ? 'on' : ''}" data-act="searchType" data-v="${v}">${l}</button>`)
      .join('')}</div>
    <main class="scroll" id="results">${searchResults()}</main>`,
  { typing: true }
);

defPage('bookmarks', () => {
  const list = S.settings.bookmarks || [];
  return `${pageBar('Bookmarks')}<main class="scroll">
    ${
      list.length
        ? list
            .map(
              (b, i) => `<div class="tx bm"><button class="bm-main" data-act="bmUse" data-i="${i}">
                <span class="tx-cat">${esc(b.type === 'transfer' ? 'Transfer' : b.category)}</span>
                <span class="tx-mid">${b.note ? `<b>${esc(b.note)}</b>` : ''}<i>${esc(b.account)}${b.type === 'transfer' ? ' → ' + esc(b.toAccount) : ''}</i></span>
                <span class="tx-amt ${b.type === 'income' ? 'inc' : b.type === 'expense' ? 'exp' : 'tr'}">${money(b.amount)}</span>
              </button><button class="ib" data-act="bmDel" data-i="${i}">${icon('trash')}</button></div>`
            )
            .join('')
        : emptyState('No bookmarks yet. Open a transaction and tap the star to save it for quick entry.')
    }</main>`;
});

// ---- actions ---------------------------------------------------------------------------

on({
  sub(el) { ui.sub = el.dataset.sub; if (ui.sub === 'monthly') ui.year = Number(ui.month.slice(0, 4)); render(); },
  mPrev() { if (ui.sub === 'monthly') ui.year--; else ui.month = addMonths(ui.month, -1); render(); },
  mNext() { if (ui.sub === 'monthly') ui.year++; else ui.month = addMonths(ui.month, 1); render(); },
  mPick() {
    const y = ui.sub === 'monthly' ? ui.year : Number(ui.month.slice(0, 4));
    const cur = ui.month;
    sheet(
      `<div class="sheet-h"><button data-act="pickYear" data-d="-1">${icon('left')}</button><span id="py">${y}</span><button data-act="pickYear" data-d="1">${icon('right')}</button></div>
       <div class="mgrid">${MON.map((m, i) => `<button class="${cur === `${y}-${String(i + 1).padStart(2, '0')}` ? 'on' : ''}" data-act="pickMonth" data-m="${i + 1}">${m}</button>`).join('')}</div>
       <button class="wide ghost" data-act="pickToday">This month</button>`
    );
  },
  pickYear(el) { const s = $('#py'); s.textContent = Number(s.textContent) + Number(el.dataset.d); },
  pickMonth(el) {
    ui.month = `${$('#py').textContent}-${String(el.dataset.m).padStart(2, '0')}`;
    ui.year = Number($('#py').textContent);
    if (ui.sub === 'monthly') ui.expMonth = ui.month;
    closeSheet();
    render();
  },
  pickToday() { ui.month = today().slice(0, 7); ui.year = Number(ui.month.slice(0, 4)); closeSheet(); render(); },
  mExpand(el) { ui.expMonth = ui.expMonth === el.dataset.key ? '' : el.dataset.key; render(); },
  mGo(el) { ui.month = el.dataset.key; ui.sub = 'daily'; render(); },
  calDay(el) { daySheet(el.dataset.date); },
  goBudget() { ui.tab = 'stats'; ui.stats.view = 'budget'; ui.stats.period = 'monthly'; ui.stats.anchor = ui.month + '-01'; render(); },
  filter() {
    const acc = [{ label: 'All accounts', value: 'a:', on: !ui.filter.account }, ...S.accounts.map((a) => ({ label: a.name, value: 'a:' + a.name, on: ui.filter.account === a.name }))];
    const by = [{ label: 'Added by anyone', value: 'b:', on: !ui.filter.by }, ...people().map((p) => ({ label: 'Added by ' + p, value: 'b:' + p, on: ui.filter.by === p }))];
    choose('Filter', [...acc, ...by], (v) => {
      if (v.startsWith('a:')) ui.filter.account = v.slice(2);
      else ui.filter.by = v.slice(2);
      render();
    });
  },
  search() { search.q = ''; search.type = ''; push({ page: 'search' }); setTimeout(() => $('.searchbox')?.focus(), 50); },
  searchType(el) { search.type = el.dataset.v; render(); },
  bookmarks() { push({ page: 'bookmarks' }); },
  bmDel(el) {
    const list = [...(S.settings.bookmarks || [])];
    list.splice(Number(el.dataset.i), 1);
    setSettings({ bookmarks: list });
    toast('Bookmark removed');
  },
  noteOpen(el) {
    const p = { page: 'txlist', title: el.dataset.note, note: el.dataset.note, key: el.dataset.note };
    if (el.dataset.from) { p.from = el.dataset.from; p.to = el.dataset.to; p.type = el.dataset.type; }
    else { p.from = ui.month + '-01'; p.to = `${ui.month}-${daysInMonth(ui.month)}`; }
    push(p);
  },
});

onInput({
  searchQ(el) { search.q = el.value; $('#results').innerHTML = searchResults(); },
});

// Swipe left or right on the Trans. tab to change month (or year on the Monthly view).
let sx = 0;
let sy = 0;
document.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
document.addEventListener('touchend', (e) => {
  if (ui.tab !== 'trans' || ui.stack.length || $('#overlay').childElementCount) return;
  if (!e.target.closest || !e.target.closest('.scroll')) return;
  const dx = e.changedTouches[0].clientX - sx;
  const dy = e.changedTouches[0].clientY - sy;
  if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 2.5) return;
  const d = dx < 0 ? 1 : -1;
  if (ui.sub === 'monthly') ui.year += d;
  else ui.month = addMonths(ui.month, d);
  render();
}, { passive: true });
