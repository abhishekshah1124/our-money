// The More tab: Google Sheet link, categories, budget, currency, style.

import { $, esc, icon, money } from './util.js';
import { S, cats, setCategories, setSettings, setLocal, connect, disconnect, parseConn, flush } from './store.js';
import { ui, defTab, defPage, on, onInput, render, push, pop, sheet, closeSheet, choose, confirmBox, pageBar, toast } from './shell.js';
import { net, syncNow, syncSoon } from './sync.js';

const top = () => ui.stack.at(-1);

function syncLine() {
  if (!S.conn) return 'Not linked yet. Data stays on this phone only.';
  if (net.state === 'syncing') return 'Syncing…';
  if (net.state === 'auth') return 'The link was refused. Connect again.';
  const n = S.outbox.length;
  const when = S.lastSync ? new Date(S.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'never';
  if (net.state === 'offline' || net.state === 'error') return `Offline. ${n} change${n === 1 ? '' : 's'} waiting. Last synced ${when}.`;
  return `Up to date. Last synced ${when}.`;
}

defTab('more', () => {
  const row = (act, ic, label, value = '') =>
    `<button class="srow2" data-act="${act}">${icon(ic)}<span>${label}</span><i>${esc(value)}</i>${icon('right', 'chev')}</button>`;
  return `<header class="bar"><div class="title">More</div></header>
    <main class="scroll">
      <h4 class="sec">Google Sheet</h4>
      <div class="syncbox ${S.conn ? net.state : 'off'}">${icon('cloud')}<span>${esc(syncLine())}</span></div>
      ${S.conn ? row('syncNow', 'swap', 'Sync now') : ''}
      ${S.sheetUrl ? `<a class="srow2" href="${esc(S.sheetUrl)}" target="_blank" rel="noopener">${icon('sheet')}<span>Open the Google Sheet</span><i></i>${icon('right', 'chev')}</a>` : ''}
      ${row('openConnect', 'cloud', S.conn ? 'Sheet link' : 'Link to Google Sheet', S.conn ? 'Linked' : '')}
      ${row('whoAmI', 'user', 'This phone belongs to', S.me || 'Not set')}

      <h4 class="sec">Category / Accounts</h4>
      ${row('catIncome', 'tag', 'Income Category Setting')}
      ${row('catExpense', 'tag', 'Expenses Category Setting')}
      ${row('accSetting', 'coins', 'Account Setting')}
      ${row('openBudget', 'target', 'Budget Setting')}

      <h4 class="sec">Settings</h4>
      ${row('openCurrency', 'coins', 'Main Currency Setting', S.settings.currency || 'None')}
      ${row('weekStart', 'cal', 'Start of the week', S.settings.weekStart === 1 ? 'Monday' : 'Sunday')}
      ${row('style', 'palette', 'Style', S.theme === 'light' ? 'Light' : 'Dark')}
    </main>`;
});

// ---- categories -----------------------------------------------------------------

const EMOJI = ['🍜', '🛒', '☕', '🍕', '🚖', '⛽', '🚌', '✈️', '🏠', '💡', '📱', '🛋️', '🧥', '👟', '💄', '🧘', '💊', '📙', '🎁', '🎬', '🎮', '👫', '🐶', '👶', '🧾', '🏦', '📦', '💰', '💵', '🤑', '🏅', '📈', '💎', '🧧'];

defPage('catList', (p) => {
  const list = cats(p.type);
  return `${pageBar(p.type === 'income' ? 'Income Category Setting' : 'Expenses Category Setting', `<button class="ib" data-act="catNew">${icon('plus')}</button>`)}
    <main class="scroll">${list
      .map(
        (c, i) => `<div class="lrow"><button class="lmain" data-act="catEdit" data-name="${esc(c.name)}"><b>${c.icon || ''} ${esc(c.name)}${c.subs && c.subs.length ? `(${c.subs.length})` : ''}</b>${c.subs && c.subs.length ? `<i>${esc(c.subs.join(', '))}</i>` : ''}</button>
          <button class="ib" data-act="catMove" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
          <button class="ib" data-act="catMove" data-i="${i}" data-d="1" ${i === list.length - 1 ? 'disabled' : ''}>${icon('down')}</button></div>`
      )
      .join('')}</main>`;
});

defPage(
  'catEdit',
  (p) => `${pageBar(p.name ? 'Edit category' : 'Add category', p.name ? `<button class="ib" data-act="catDelete">${icon('trash')}</button>` : '')}
    <main class="scroll form">
      <label class="frow"><span class="flabel">Name</span><input data-inp="catName" type="text" value="${esc(p.d.name)}" autocomplete="off"></label>
      <label class="frow"><span class="flabel">Icon</span><input data-inp="catIcon" id="caticon" type="text" value="${esc(p.d.icon)}" placeholder="Pick below or type an emoji" autocomplete="off"></label>
      <div class="emoji">${EMOJI.map((e) => `<button data-act="catEmoji" data-e="${e}">${e}</button>`).join('')}</div>
      <div class="fgap"></div>
      <p class="hint">Subcategories, one per line (optional).</p>
      <textarea class="fdesc tall" data-inp="catSubs" rows="6" placeholder="For example:&#10;Eating out&#10;Snacks" autocomplete="off">${esc(p.d.subs)}</textarea>
      <div class="fbtns"><button class="save" data-act="catSave">Save</button></div>
    </main>`,
  { typing: true }
);

/** Rebuilds the full list with one type's categories replaced, keeping the other type untouched. */
function withType(type, list) {
  return type === 'income' ? [...cats('expense'), ...list] : [...list, ...cats('income')];
}

// ---- budget ------------------------------------------------------------------------

defPage(
  'budget',
  (p) => {
    if (!p.d) { p.d = Object.fromEntries(cats('expense').map((c) => [c.name, c.budget || ''])); p.total = S.settings.totalBudget || ''; }
    return `${pageBar('Budget Setting')}
      <main class="scroll form">
        <label class="frow"><span class="flabel wide"><b>Total for the month</b></span><input data-inp="budgetTotal" type="text" inputmode="decimal" value="${p.total ?? ''}" placeholder="Sum of categories"></label>
        <p class="hint">Monthly budget for each expense category. Leave a box empty for no budget.</p>
        ${cats('expense')
          .map((c) => `<label class="frow"><span class="flabel wide">${c.icon || ''} ${esc(c.name)}</span><input data-inp="budgetAmt" data-name="${esc(c.name)}" type="text" inputmode="decimal" value="${p.d[c.name] ?? ''}" placeholder="0.00"></label>`)
          .join('')}
        <div class="fbtns"><button class="save" data-act="budgetSave">Save</button></div>
      </main>`;
  },
  { typing: true }
);

// ---- currency ----------------------------------------------------------------------

defPage(
  'currency',
  (p) => `${pageBar('Main Currency Setting')}
    <main class="scroll form">
      <label class="frow"><span class="flabel">Symbol</span><input data-inp="curSym" id="cursym" type="text" value="${esc(p.d.currency)}" maxlength="6" autocomplete="off" autocapitalize="characters"></label>
      <div class="chips pad">${['AED', '₹', '$', '€', '£', 'SAR', ''].map((c) => `<button data-act="curPick" data-c="${c}">${c || 'None'}</button>`).join('')}</div>
      <button class="frow" data-act="curGroup"><label>Number style</label><span class="fval">${p.d.grouping === 'en-IN' ? '12,34,567.00' : '1,234,567.00'}</span></button>
      <div class="fbtns"><button class="save" data-act="curSave">Save</button></div>
    </main>`,
  { typing: true }
);

// ---- Google Sheet link ------------------------------------------------------------------

defPage(
  'connect',
  (p) => `${pageBar('Google Sheet link')}
    <main class="scroll form">
      <div class="syncbox ${S.conn ? net.state : 'off'}">${icon('cloud')}<span>${esc(syncLine())}</span></div>
      <p class="hint">Paste the setup link for your Google Sheet. Both phones use the same link, so everything you and Nirja add shows up for each other.</p>
      <textarea class="fdesc" data-inp="connCode" rows="3" placeholder="Paste the link here" autocomplete="off" autocapitalize="off" spellcheck="false">${esc(p.code || '')}</textarea>
      <div class="fbtns"><button class="save" data-act="connSave">${S.conn ? 'Use this link instead' : 'Connect'}</button></div>
      ${S.conn ? '<button class="wide ghost" data-act="connCopy">Copy the setup link</button><p class="hint">Paste it on the other phone, or here after adding the app to the Home Screen.</p><button class="wide ghost danger" data-act="connOff">Unlink this phone</button>' : ''}
    </main>`,
  { typing: true }
);

export function askName(force) {
  if (S.me && !force) return;
  sheet(
    `<div class="sheet-h">Who uses this phone?</div>
     <p class="hint pad">Your name is saved next to each entry you add, so you can both see who logged it.</p>
     <div class="mgrid two"><button data-act="nameIs" data-n="Abhishek">Abhishek</button><button data-act="nameIs" data-n="Nirja">Nirja</button></div>
     <div class="inline"><input id="othername" type="text" placeholder="Another name" autocomplete="off"><button data-act="nameOther">OK</button></div>`
  );
}

// ---- actions ----------------------------------------------------------------------------

on({
  syncNow() { syncNow().then((ok) => toast(ok ? 'Synced' : 'Could not reach the Sheet')); },
  openConnect() { push({ page: 'connect', code: '' }); },
  whoAmI() { askName(true); },
  nameIs(el) { setLocal({ me: el.dataset.n }); closeSheet(); render(); },
  nameOther() { const v = $('#othername').value.trim(); if (!v) return; setLocal({ me: v }); closeSheet(); render(); },

  catIncome() { push({ page: 'catList', type: 'income', key: 'income' }); },
  catExpense() { push({ page: 'catList', type: 'expense', key: 'expense' }); },
  catNew() { push({ page: 'catEdit', type: top().type, name: '', d: { name: '', icon: '', subs: '' } }); },
  catEdit(el) {
    const c = cats(top().type).find((x) => x.name === el.dataset.name);
    if (c) push({ page: 'catEdit', type: c.type, key: c.name, name: c.name, d: { name: c.name, icon: c.icon || '', subs: (c.subs || []).join('\n') } });
  },
  catEmoji(el) { top().d.icon = el.dataset.e; $('#caticon').value = el.dataset.e; },
  catSave() {
    const p = top();
    const name = p.d.name.trim();
    if (!name) return toast('Enter a name');
    const list = cats(p.type);
    if (list.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.name !== p.name)) return toast('That category already exists');
    const old = list.find((c) => c.name === p.name);
    const subs = [...new Set(p.d.subs.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))];
    const item = { type: p.type, name, icon: p.d.icon.trim(), budget: old ? old.budget : 0, subs };
    const next = p.name ? list.map((c) => (c.name === p.name ? item : c)) : [...list, item];
    setCategories(withType(p.type, next), p.name ? { type: p.type, from: p.name, to: name } : null);
    syncSoon();
    pop();
  },
  catDelete() {
    const p = top();
    confirmBox(`Remove the category "${p.name}"? Past transactions keep it.`, 'Remove', () => {
      setCategories(withType(p.type, cats(p.type).filter((c) => c.name !== p.name)));
      syncSoon();
      pop();
    });
  },
  catMove(el) {
    const type = top().type;
    const list = [...cats(type)];
    const i = Number(el.dataset.i);
    const j = i + Number(el.dataset.d);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setCategories(withType(type, list));
    syncSoon();
  },

  budgetSave() {
    const p = top();
    const next = S.categories.map((c) => (c.type === 'expense' ? { ...c, budget: Number(String(p.d[c.name] ?? '').replace(/,/g, '')) || 0 } : c));
    setCategories(next);
    const total = Number(String(p.total ?? '').replace(/,/g, '')) || 0;
    if (total !== (Number(S.settings.totalBudget) || 0)) setSettings({ totalBudget: total });
    syncSoon();
    pop();
  },

  openCurrency() { push({ page: 'currency', d: { currency: S.settings.currency || '', grouping: S.settings.grouping || 'en-US' } }); },
  curPick(el) { top().d.currency = el.dataset.c; $('#cursym').value = el.dataset.c; },
  curGroup() { const d = top().d; d.grouping = d.grouping === 'en-IN' ? 'en-US' : 'en-IN'; render(); },
  curSave() { const d = top().d; setSettings({ currency: d.currency.trim(), grouping: d.grouping }); syncSoon(); pop(); },

  weekStart() {
    choose('Start of the week', [{ label: 'Sunday', value: 0, on: !S.settings.weekStart }, { label: 'Monday', value: 1, on: S.settings.weekStart === 1 }], (v) => { setSettings({ weekStart: v }); syncSoon(); });
  },
  style() {
    choose('Style', [{ label: 'Dark', value: 'dark', on: S.theme !== 'light' }, { label: 'Light', value: 'light', on: S.theme === 'light' }], (v) => {
      setLocal({ theme: v });
      document.documentElement.dataset.theme = v;
    });
  },

  connSave() {
    const conn = parseConn(top().code);
    if (!conn) return toast('That does not look like a setup link');
    connect(conn);
    flush();
    toast('Connecting…');
    syncNow().then((ok) => { toast(ok ? 'Linked to the Google Sheet' : 'Could not reach the Sheet. Check the link.'); render(); });
  },
  connCopy() {
    const code = btoa(`${S.conn.url}|${S.conn.key}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const link = `${location.origin}${location.pathname}#c=${code}`;
    navigator.clipboard.writeText(link).then(() => toast('Setup link copied'), () => toast('Could not copy'));
  },
  connOff() {
    confirmBox('Unlink this phone from the Google Sheet? Nothing is deleted from the Sheet.', 'Unlink', () => { disconnect(); render(); });
  },
});

onInput({
  catName(el) { top().d.name = el.value; },
  catIcon(el) { top().d.icon = el.value; },
  catSubs(el) { top().d.subs = el.value; },
  budgetTotal(el) { top().total = el.value; },
  budgetAmt(el) { top().d[el.dataset.name] = el.value; },
  curSym(el) { top().d.currency = el.value; },
  connCode(el) { top().code = el.value; },
});
