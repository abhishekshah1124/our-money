// Pieces of screen several tabs share: the day-grouped transaction list, the
// month grid, the totals strip.

import { esc, money, DOW, dowOf, groupBy, daysInMonth, parseYmd, today } from './util.js';
import { S, catIcon, totals } from './store.js';

/** One transaction line. `forAccount` colours amounts from that account's point of view. */
export function txRow(t, forAccount) {
  let cls = t.type === 'income' ? 'inc' : t.type === 'expense' ? 'exp' : 'tr';
  let cat;
  let sub;
  if (t.type === 'transfer') {
    cat = 'Transfer';
    sub = `${esc(t.account)} → ${esc(t.toAccount)}`;
    if (forAccount) cls = t.toAccount === forAccount ? 'inc' : 'exp';
  } else {
    const ic = catIcon(t.type, t.category);
    cat = `${ic ? ic + ' ' : ''}${esc(t.category || 'Uncategorised')}${t.sub ? `<small>${esc(t.sub)}</small>` : ''}`;
    sub = esc(t.account);
  }
  const who = t.by && t.by !== S.me ? ` · ${esc(t.by)}` : '';
  return `<button class="tx" data-act="editTx" data-id="${esc(t.id)}">
    <span class="tx-cat">${cat}</span>
    <span class="tx-mid">${t.note ? `<b>${esc(t.note)}</b>` : ''}<i>${sub}${who}</i></span>
    <span class="tx-amt ${cls}">${money(t.amount)}</span>
  </button>`;
}

/** Transactions grouped under a header per day, newest day first. */
export function dayList(list, forAccount) {
  if (!list.length) return emptyState();
  const groups = groupBy(list, (t) => t.date);
  let html = '';
  for (const [date, items] of groups) {
    let inc = 0;
    let exp = 0;
    if (forAccount) {
      for (const t of items) {
        if (t.type === 'income' || (t.type === 'transfer' && t.toAccount === forAccount)) inc += t.amount;
        else exp += t.amount;
      }
    } else ({ inc, exp } = totals(items));
    const dw = dowOf(date);
    html += `<section class="day">
      <div class="day-h" data-act="addOn" data-date="${date}">
        <b class="dnum">${date.slice(8)}</b>
        <span class="dow ${dw === 0 ? 'sun' : dw === 6 ? 'sat' : ''}">${DOW[dw]}</span>
        <span class="dym">${date.slice(5, 7)}.${date.slice(0, 4)}</span>
        <span class="grow"></span>
        <span class="inc">${money(inc)}</span>
        <span class="exp">${money(exp)}</span>
      </div>
      ${items.map((t) => txRow(t, forAccount)).join('')}
    </section>`;
  }
  return html;
}

export function emptyState(msg = 'No data available.') {
  return `<div class="empty"><div class="empty-ic">🧾</div>${esc(msg)}</div>`;
}

export function totalsStrip(list) {
  const t = totals(list);
  return `<div class="totals">
    <div><span>Income</span><b class="inc">${money(t.inc)}</b></div>
    <div><span>Exp.</span><b class="exp">${money(t.exp)}</b></div>
    <div><span>Total</span><b>${money(t.total)}</b></div>
  </div>`;
}

/**
 * Month grid. `cell(date)` returns the inner HTML for a day, `act` is the
 * action fired when a day is tapped.
 */
export function monthGrid(key, { cell, act, selected }) {
  const ws = S.settings.weekStart || 0;
  const first = parseYmd(key + '-01').getDay();
  const lead = (first - ws + 7) % 7;
  const n = daysInMonth(key);
  const td = today();
  let html = `<div class="cal"><div class="cal-h">${[0, 1, 2, 3, 4, 5, 6]
    .map((i) => {
      const d = (i + ws) % 7;
      return `<span class="${d === 0 ? 'sun' : d === 6 ? 'sat' : ''}">${DOW[d]}</span>`;
    })
    .join('')}</div><div class="cal-g">`;
  for (let i = 0; i < lead; i++) html += '<span class="cal-c off"></span>';
  for (let d = 1; d <= n; d++) {
    const date = `${key}-${String(d).padStart(2, '0')}`;
    const dw = (lead + d - 1 + ws) % 7;
    html += `<button class="cal-c ${date === td ? 'today' : ''} ${date === selected ? 'sel' : ''} ${dw === 0 ? 'sun' : dw === 6 ? 'sat' : ''}" data-act="${act}" data-date="${date}"><em>${d}</em>${cell ? cell(date) : ''}</button>`;
  }
  const tail = (7 - ((lead + n) % 7)) % 7;
  for (let i = 0; i < tail; i++) html += '<span class="cal-c off"></span>';
  return html + '</div></div>';
}

export const PALETTE = ['#ff6259', '#ff9a3d', '#ffd23f', '#7bd65a', '#2ec4b6', '#4b9eff', '#8a7dff', '#d66bff', '#ff6fae', '#9aa0a6', '#c2a878', '#5fd0e8'];
