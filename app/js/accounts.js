// The Accounts tab, one account's history, and adding / editing accounts.

import { esc, icon, money, monthLabel, addMonths, daysInMonth, today, sum } from './util.js';
import { S, GROUPS, balances, txOfMonth, setAccounts } from './store.js';
import { ui, defTab, defPage, on, onInput, render, push, pop, choose, confirmBox, pageBar, toast } from './shell.js';
import { dayList } from './parts.js';
import { syncSoon } from './sync.js';

defTab('accounts', () => {
  const bal = balances();
  let assets = 0;
  let liab = 0;
  for (const a of S.accounts) {
    const v = bal[a.name] || 0;
    if (v >= 0) assets += v;
    else liab += -v;
  }
  const groups = GROUPS.filter((g) => S.accounts.some((a) => a.group === g));
  for (const a of S.accounts) if (!groups.includes(a.group)) groups.push(a.group);
  return `<header class="bar">
      <div class="title">Accounts</div>
      <div class="bar-r">
        <button class="ib" data-act="accSetting">${icon('edit')}</button>
        <button class="ib" data-act="accNew">${icon('plus')}</button>
      </div>
    </header>
    <div class="totals">
      <div><span>Assets</span><b class="inc">${money(assets)}</b></div>
      <div><span>Liabilities</span><b class="exp">${money(liab)}</b></div>
      <div><span>Total</span><b>${money(assets - liab)}</b></div>
    </div>
    <main class="scroll">${groups
      .map((g) => {
        const list = S.accounts.filter((a) => a.group === g);
        const gs = sum(list, (a) => bal[a.name]);
        return `<section class="agroup"><div class="agroup-h"><span>${esc(g)}</span><b class="${gs < 0 ? 'exp' : ''}">${money(gs)}</b></div>
          ${list
            .map((a) => `<button class="arow" data-act="accOpen" data-name="${esc(a.name)}"><span>${esc(a.name)}</span><b class="${(bal[a.name] || 0) < 0 ? 'exp' : 'inc'}">${money(bal[a.name])}</b></button>`)
            .join('')}</section>`;
      })
      .join('')}</main>`;
});

// ---- one account ---------------------------------------------------------------

defPage('account', (p) => {
  const list = txOfMonth(p.month).filter((t) => t.account === p.name || t.toAccount === p.name);
  let dep = 0;
  let wd = 0;
  for (const t of list) {
    if (t.type === 'income' || (t.type === 'transfer' && t.toAccount === p.name)) dep += t.amount;
    else wd += t.amount;
  }
  const end = `${p.month}-${daysInMonth(p.month)}`;
  const bal = balances(end)[p.name] || 0;
  return `${pageBar(p.name, `<button class="ib" data-act="accEdit" data-name="${esc(p.name)}">${icon('edit')}</button>`)}
    <div class="monthnav">
      <button class="ib" data-act="accMonth" data-d="-1">${icon('left')}</button>
      <span class="mlabel">${monthLabel(p.month)}</span>
      <button class="ib" data-act="accMonth" data-d="1">${icon('right')}</button>
    </div>
    <div class="totals four">
      <div><span>Deposit</span><b class="inc">${money(dep)}</b></div>
      <div><span>Withdrawal</span><b class="exp">${money(wd)}</b></div>
      <div><span>Total</span><b>${money(dep - wd)}</b></div>
      <div><span>Balance</span><b>${money(bal)}</b></div>
    </div>
    <main class="scroll">${dayList(list, p.name)}</main>
    <button class="fab" data-act="addFor" data-account="${esc(p.name)}" aria-label="Add">${icon('plus')}</button>`;
});

// ---- add / edit ------------------------------------------------------------------

defPage(
  'accEdit',
  (p) => {
    const d = p.d;
    return `${pageBar(p.name ? 'Edit account' : 'Add account', p.name ? `<button class="ib" data-act="accDelete">${icon('trash')}</button>` : '')}
      <main class="scroll form">
        <button class="frow" data-act="accGroup"><label>Group</label><span class="fval">${esc(d.group)}</span></button>
        <label class="frow"><span class="flabel">Name</span><input data-inp="accName" type="text" value="${esc(d.name)}" autocomplete="off"></label>
        <label class="frow"><span class="flabel">Amount</span><input data-inp="accOpening" type="text" inputmode="decimal" value="${d.opening || ''}" placeholder="0.00"></label>
        <p class="hint">Amount is the balance this account starts with. For a credit card or loan, enter what you owe as a minus number, for example -500.</p>
        <div class="fbtns"><button class="save" data-act="accSave">Save</button></div>
      </main>`;
  },
  { typing: true }
);

defPage('accSetting', () => {
  return `${pageBar('Account Setting', `<button class="ib" data-act="accNew">${icon('plus')}</button>`)}
    <main class="scroll">${S.accounts
      .map(
        (a, i) => `<div class="lrow"><button class="lmain" data-act="accEdit" data-name="${esc(a.name)}"><b>${esc(a.name)}</b><i>${esc(a.group)}</i></button>
          <button class="ib" data-act="accMove" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
          <button class="ib" data-act="accMove" data-i="${i}" data-d="1" ${i === S.accounts.length - 1 ? 'disabled' : ''}>${icon('down')}</button></div>`
      )
      .join('')}</main>`;
});

const top = () => ui.stack.at(-1);

on({
  accOpen(el) { push({ page: 'account', key: el.dataset.name, name: el.dataset.name, month: today().slice(0, 7) }); },
  accMonth(el) { const p = top(); p.month = addMonths(p.month, Number(el.dataset.d)); render(); },
  accSetting() { push({ page: 'accSetting' }); },
  accNew() { push({ page: 'accEdit', name: '', d: { group: 'Cash', name: '', opening: '' } }); },
  accEdit(el) {
    const a = S.accounts.find((x) => x.name === el.dataset.name);
    if (a) push({ page: 'accEdit', key: a.name, name: a.name, d: { group: a.group, name: a.name, opening: a.opening || '' } });
  },
  accGroup() {
    const p = top();
    choose('Group', GROUPS.map((g) => ({ label: g, value: g, on: p.d.group === g })), (v) => { p.d.group = v; render(); });
  },
  accSave() {
    const p = top();
    const name = p.d.name.trim();
    if (!name) return toast('Enter a name');
    if (S.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase() && a.name !== p.name)) return toast('There is already an account with that name');
    const acc = { group: p.d.group, name, opening: Number(String(p.d.opening).replace(/,/g, '')) || 0 };
    const list = p.name ? S.accounts.map((a) => (a.name === p.name ? acc : a)) : [...S.accounts, acc];
    setAccounts(list, p.name ? { from: p.name, to: name } : null);
    syncSoon();
    // The account page underneath is keyed by name, so rename it too.
    for (const pg of ui.stack) if (pg.page === 'account' && pg.name === p.name) { pg.name = name; pg.key = name; }
    pop();
  },
  accDelete() {
    const p = top();
    confirmBox(`Remove the account "${p.name}"? Its past transactions stay in the Sheet.`, 'Remove', () => {
      setAccounts(S.accounts.filter((a) => a.name !== p.name));
      syncSoon();
      // Step back past the account's own page as well, if it is open underneath.
      const under = ui.stack.at(-2);
      pop();
      if (under && under.page === 'account') setTimeout(pop, 60);
    });
  },
  accMove(el) {
    const i = Number(el.dataset.i);
    const j = i + Number(el.dataset.d);
    if (j < 0 || j >= S.accounts.length) return;
    const list = [...S.accounts];
    [list[i], list[j]] = [list[j], list[i]];
    setAccounts(list);
    syncSoon();
  },
});

onInput({
  accName(el) { top().d.name = el.value; },
  accOpening(el) { top().d.opening = el.value; },
});
