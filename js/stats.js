// The Stats tab: pie chart by category, budget progress, and totals by note.

import { esc, icon, money, MON, monthLabel, addMonths, addDays, daysInMonth, shortDate, today, weekStartOf, groupBy, sum } from './util.js';
import { S, txBetween, txOfMonth, catIcon, monthBudget } from './store.js';
import { ui, defTab, defPage, on, render, push, choose, pageBar } from './shell.js';
import { dayList, emptyState, PALETTE, totalsStrip } from './parts.js';
import { noteTable } from './trans.js';

const PERIODS = { weekly: 'Weekly', monthly: 'Monthly', annually: 'Annually' };

function range() {
  const { period, anchor } = ui.stats;
  if (period === 'weekly') {
    const from = weekStartOf(anchor, S.settings.weekStart || 0);
    const to = addDays(from, 6);
    return { from, to, label: `${shortDate(from)} ~ ${shortDate(to)}.${to.slice(0, 4)}` };
  }
  if (period === 'annually') {
    const y = anchor.slice(0, 4);
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: y };
  }
  const key = anchor.slice(0, 7);
  return { from: `${key}-01`, to: `${key}-${daysInMonth(key)}`, label: monthLabel(key) };
}

function byCategory(list, type) {
  const items = list.filter((t) => t.type === type);
  const total = sum(items, (t) => t.amount);
  const rows = [...groupBy(items, (t) => t.category || 'Uncategorised')]
    .map(([name, xs]) => ({ name, amt: sum(xs, (t) => t.amount) }))
    .sort((a, b) => b.amt - a.amt)
    .map((r, i) => ({ ...r, pct: total ? (r.amt / total) * 100 : 0, color: PALETTE[i % PALETTE.length] }));
  return { rows, total };
}

defTab('stats', () => {
  const st = ui.stats;
  if (st.view === 'budget' && st.period !== 'monthly') st.period = 'monthly';
  const r = range();
  const list = txBetween(r.from, r.to);
  const inc = sum(list.filter((t) => t.type === 'income'), (t) => t.amount);
  const exp = sum(list.filter((t) => t.type === 'expense'), (t) => t.amount);

  let body;
  if (st.view === 'stats') body = statsView(list, r);
  else if (st.view === 'budget') body = budgetView(list, r);
  else body = noteTable(list.filter((t) => t.type === st.type), `data-from="${r.from}" data-to="${r.to}" data-type="${st.type}"`);

  return `<header class="bar">
      <div class="headtabs">${[['stats', 'Stats'], ['budget', 'Budget'], ['note', 'Note']]
        .map(([k, l]) => `<button class="${st.view === k ? 'on' : ''}" data-act="sView" data-v="${k}">${l}</button>`)
        .join('')}</div>
      <div class="bar-r">${st.view === 'budget' ? '' : `<button class="pill" data-act="sPeriod">${PERIODS[st.period]} ${icon('down')}</button>`}</div>
    </header>
    <div class="monthnav">
      <button class="ib" data-act="sPrev">${icon('left')}</button>
      <button class="mlabel" data-act="sNow">${r.label}</button>
      <button class="ib" data-act="sNext">${icon('right')}</button>
    </div>
    ${
      st.view === 'budget'
        ? ''
        : `<div class="seg2">
            <button class="${st.type === 'income' ? 'on inc' : ''}" data-act="sType" data-t="income">Income <b>${money(inc)}</b></button>
            <button class="${st.type === 'expense' ? 'on exp' : ''}" data-act="sType" data-t="expense">Exp. <b>${money(exp)}</b></button>
          </div>`
    }
    <main class="scroll">${body}</main>`;
});

// ---- pie ---------------------------------------------------------------------------

function statsView(list, r) {
  const { rows, total } = byCategory(list, ui.stats.type);
  if (!rows.length) return emptyState();
  return `${pie(rows)}<div class="slist">${rows
    .map(
      (x) => `<button class="srow" data-act="catOpen" data-c="${esc(x.name)}">
        <span class="pct" style="background:${x.color}">${Math.round(x.pct)}%</span>
        <span class="sname">${catIcon(ui.stats.type, x.name)} ${esc(x.name)}</span>
        <b>${money(x.amt)}</b></button>`
    )
    .join('')}</div>`;
}

function pie(rows) {
  const cx = 180, cy = 118, rad = 76;
  let a = -Math.PI / 2;
  let slices = '';
  let labels = '';
  const lastY = { l: -99, r: -99 };
  const pt = (ang, d) => [cx + Math.cos(ang) * d, cy + Math.sin(ang) * d];
  rows.forEach((x) => {
    const sweep = (x.pct / 100) * Math.PI * 2;
    if (sweep <= 0) return;
    const a1 = a + sweep;
    if (x.pct >= 99.99) slices += `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${x.color}"/>`;
    else {
      const [x0, y0] = pt(a, rad);
      const [x1, y1] = pt(a1, rad);
      slices += `<path d="M${cx} ${cy}L${x0.toFixed(2)} ${y0.toFixed(2)}A${rad} ${rad} 0 ${sweep > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z" fill="${x.color}"/>`;
    }
    if (x.pct >= 3) {
      const mid = a + sweep / 2;
      const [px, py] = pt(mid, rad + 3);
      let [qx, qy] = pt(mid, rad + 16);
      const side = Math.cos(mid) >= 0 ? 'r' : 'l';
      if (Math.abs(qy - lastY[side]) < 13) qy = lastY[side] + (side === 'r' ? 13 : -13);
      lastY[side] = qy;
      const ex = qx + (side === 'r' ? 10 : -10);
      const name = x.name.length > 13 ? x.name.slice(0, 12) + '…' : x.name;
      labels += `<polyline points="${px.toFixed(1)},${py.toFixed(1)} ${qx.toFixed(1)},${qy.toFixed(1)} ${ex.toFixed(1)},${qy.toFixed(1)}" fill="none" stroke="${x.color}" stroke-width="1"/>
        <text x="${(ex + (side === 'r' ? 3 : -3)).toFixed(1)}" y="${(qy + 3.5).toFixed(1)}" text-anchor="${side === 'r' ? 'start' : 'end'}">${esc(name)} ${x.pct.toFixed(1)}%</text>`;
    }
    a = a1;
  });
  return `<svg class="pie" viewBox="0 0 360 236" role="img" aria-label="Share by category">${slices}${labels}</svg>`;
}

// ---- budget -------------------------------------------------------------------------

function budgetView(list, r) {
  const key = r.from.slice(0, 7);
  const spentBy = Object.fromEntries(byCategory(list, 'expense').rows.map((x) => [x.name, x.amt]));
  const catsE = S.categories.filter((c) => c.type === 'expense');
  const total = monthBudget();
  const spent = sum(Object.values(spentBy));
  const dayPct = key === today().slice(0, 7) ? Math.round((Number(today().slice(8)) / daysInMonth(key)) * 100) : null;
  const bar = (budget, used) => {
    const pct = budget ? Math.min(100, Math.round((used / budget) * 100)) : used ? 100 : 0;
    return `<div class="bar-track">${dayPct !== null ? `<span class="today-mark" style="left:${dayPct}%"></span>` : ''}<span class="bar-fill ${used > budget ? 'over' : ''}" style="width:${pct}%"></span></div>`;
  };
  const rows = catsE.filter((c) => c.budget > 0);
  return `<div class="cards">
    <section class="card">
      <div class="kv"><span>Monthly budget</span><b>${money(total)}</b></div>
      ${bar(total, spent)}
      <div class="kv small"><span class="exp">${money(spent)} spent</span><b class="${total - spent < 0 ? 'exp' : ''}">${money(total - spent)} left</b></div>
    </section>
    ${rows
      .map((c) => {
        const used = spentBy[c.name] || 0;
        return `<section class="card">
          <div class="kv"><span>${c.icon || ''} ${esc(c.name)}</span><b>${money(c.budget)}</b></div>
          ${bar(c.budget, used)}
          <div class="kv small"><span class="exp">${money(used)}</span><b class="${c.budget - used < 0 ? 'exp' : ''}">${money(c.budget - used)}</b></div>
        </section>`;
      })
      .join('')}
    ${rows.length ? '' : '<p class="hint">Set a monthly amount for each category to see how much is left.</p>'}
    <button class="wide" data-act="openBudget">Budget Setting</button>
  </div>`;
}

// ---- one category over time -----------------------------------------------------------

defPage('catDetail', (p) => {
  const endKey = p.to.slice(0, 7);
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(addMonths(endKey, -i));
  const vals = months.map((k) => sum(txOfMonth(k).filter((t) => t.type === p.type && (t.category || 'Uncategorised') === p.category), (t) => t.amount));
  const max = Math.max(...vals, 1);
  const W = 360, H = 150, bw = 30, gap = (W - 40 - bw * 6) / 5;
  const bars = vals
    .map((v, i) => {
      const h = Math.round((v / max) * 86);
      const x = 20 + i * (bw + gap);
      const on = months[i] === endKey;
      return `<rect x="${x}" y="${118 - h}" width="${bw}" height="${Math.max(h, 1)}" rx="3" class="${on ? 'b-on' : 'b-off'} ${p.type}"/>
        <text x="${x + bw / 2}" y="${112 - h}" text-anchor="middle" class="b-val">${v ? Math.round(v).toLocaleString('en-US') : ''}</text>
        <text x="${x + bw / 2}" y="136" text-anchor="middle">${MON[Number(months[i].slice(5)) - 1]}</text>`;
    })
    .join('');
  const list = txBetween(p.from, p.to).filter((t) => t.type === p.type && (t.category || 'Uncategorised') === p.category);
  return `${pageBar(`${catIcon(p.type, p.category)} ${p.category}`)}
    <div class="monthnav static"><span class="mlabel">${esc(p.label)}</span></div>
    ${totalsStrip(list)}
    <main class="scroll"><svg class="bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Last six months">${bars}</svg>${subBreakdown(list)}${dayList(list)}</main>`;
});

function subBreakdown(list) {
  if (!list.some((t) => t.sub)) return '';
  const total = sum(list, (t) => t.amount);
  const rows = [...groupBy(list, (t) => t.sub || '(none)')].map(([name, xs]) => ({ name, amt: sum(xs, (t) => t.amount) })).sort((a, b) => b.amt - a.amt);
  return `<div class="slist sub">${rows
    .map((x, i) => `<div class="srow"><span class="pct" style="background:${PALETTE[i % PALETTE.length]}">${total ? Math.round((x.amt / total) * 100) : 0}%</span><span class="sname">${esc(x.name)}</span><b>${money(x.amt)}</b></div>`)
    .join('')}</div>`;
}

// ---- actions ------------------------------------------------------------------------------

function shift(d) {
  const st = ui.stats;
  if (st.period === 'weekly') st.anchor = addDays(st.anchor, 7 * d);
  else if (st.period === 'annually') st.anchor = `${Number(st.anchor.slice(0, 4)) + d}${st.anchor.slice(4)}`;
  else st.anchor = addMonths(st.anchor.slice(0, 7), d) + '-01';
}

on({
  sView(el) { ui.stats.view = el.dataset.v; render(); },
  sType(el) { ui.stats.type = el.dataset.t; render(); },
  sPrev() { shift(-1); render(); },
  sNext() { shift(1); render(); },
  sNow() { ui.stats.anchor = today(); render(); },
  sPeriod() {
    choose('Period', Object.entries(PERIODS).map(([value, label]) => ({ value, label, on: ui.stats.period === value })), (v) => { ui.stats.period = v; render(); });
  },
  catOpen(el) {
    const r = range();
    push({ page: 'catDetail', key: el.dataset.c, type: ui.stats.type, category: el.dataset.c, from: r.from, to: r.to, label: r.label });
  },
  openBudget() { push({ page: 'budget' }); },
});
