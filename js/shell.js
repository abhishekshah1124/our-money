// The frame every screen sits in: tab bar, page stack, bottom sheets, toasts.

import { $, esc, icon, thisMonth, today } from './util.js';

export const ui = {
  tab: 'trans',
  stack: [], // pages pushed on top of the tabs, e.g. the add form
  month: thisMonth(), // month shown on the Trans tab
  year: Number(thisMonth().slice(0, 4)),
  sub: 'daily',
  filter: { account: '', by: '' },
  expMonth: thisMonth(),
  stats: { view: 'stats', type: 'expense', period: 'monthly', anchor: today() },
};

const tabs = {};
const pages = {};
const acts = {};
const inputs = {};
const softBlock = new Set(); // pages that must not be redrawn while the user is typing
const after = [];

export const defTab = (name, fn) => { tabs[name] = fn; };
export const defPage = (name, fn, opts = {}) => { pages[name] = fn; if (opts.typing) softBlock.add(name); };
export const on = (map) => Object.assign(acts, map);
export const onInput = (map) => Object.assign(inputs, map);
export const afterRender = (fn) => after.push(fn);

const scrollPos = {};
let viewKey = '';
let dirty = false;

const keyOf = () => {
  const top = ui.stack.at(-1);
  if (top) return `p:${top.page}:${top.key || ''}:${ui.stack.length}`;
  return `t:${ui.tab}:${ui.tab === 'trans' ? ui.sub : ui.tab === 'stats' ? ui.stats.view : ''}`;
};

export function render() {
  const root = $('#app');
  const sc = $('.scroll', root);
  if (sc && viewKey) scrollPos[viewKey] = sc.scrollTop;
  const top = ui.stack.at(-1);
  root.innerHTML = top ? pages[top.page](top) : tabs[ui.tab]() + tabbar();
  viewKey = keyOf();
  const sc2 = $('.scroll', root);
  if (sc2 && scrollPos[viewKey]) sc2.scrollTop = scrollPos[viewKey];
  dirty = false;
  after.forEach((fn) => fn(top));
}

/** Redraw because data arrived from the Sheet; waits if the user is in the middle of typing. */
export function softRender() {
  const top = ui.stack.at(-1);
  if ((top && softBlock.has(top.page)) || $('#overlay').childElementCount) { dirty = true; return; }
  render();
}

function tabbar() {
  const d = new Date();
  const items = [
    ['trans', 'book', `${d.getDate()}/${d.getMonth() + 1}`],
    ['stats', 'bars', 'Stats'],
    ['accounts', 'coins', 'Accounts'],
    ['more', 'dots', 'More'],
  ];
  return `<nav class="tabbar">${items
    .map(([t, ic, label]) => `<button class="${ui.tab === t ? 'on' : ''}" data-act="tab" data-tab="${t}">${icon(ic)}<span>${label}</span></button>`)
    .join('')}</nav>`;
}

// ---- page stack (works with the iPhone back swipe) ---------------------------

export function push(page) {
  ui.stack.push(page);
  history.pushState({ depth: ui.stack.length }, '');
  render();
}
export function pop() {
  if (ui.stack.length) history.back();
}
/** Replace the page on top without adding a history step. */
export function swap(page) {
  ui.stack[ui.stack.length - 1] = page;
  render();
}
addEventListener('popstate', () => {
  closeSheet();
  if (ui.stack.length) {
    const gone = ui.stack.pop();
    delete scrollPos[`p:${gone.page}:${gone.key || ''}:${ui.stack.length + 1}`];
    render();
  }
});

// ---- overlay: bottom sheets, dialogs, toasts -----------------------------------

export function sheet(html, cls = '') {
  $('#overlay').innerHTML = `<div class="scrim" data-act="closeSheet"></div><div class="sheet ${cls}">${html}</div>`;
}
export function closeSheet() {
  const o = $('#overlay');
  if (!o.childElementCount) return;
  o.innerHTML = '';
  if (dirty) render();
}

/** A list of choices sliding up from the bottom. `items`: [{label, value, on}] */
export function choose(title, items, cb) {
  chooseCb = cb;
  sheet(
    `<div class="sheet-h">${esc(title)}<button data-act="closeSheet">${icon('close')}</button></div>
     <div class="sheet-list">${items
       .map((it, i) => `<button class="${it.on ? 'on' : ''}" data-act="chosen" data-i="${i}">${esc(it.label)}${it.on ? icon('check') : ''}</button>`)
       .join('')}</div>`
  );
  chooseItems = items;
}
let chooseCb = null;
let chooseItems = [];

export function confirmBox(msg, okLabel, cb) {
  confirmCb = cb;
  $('#overlay').innerHTML = `<div class="scrim" data-act="closeSheet"></div>
    <div class="dialog"><p>${esc(msg)}</p><div class="dialog-b">
    <button data-act="closeSheet">Cancel</button><button class="danger" data-act="confirmed">${esc(okLabel)}</button></div></div>`;
}
let confirmCb = null;

let toastTimer = 0;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

on({
  tab(el) {
    if (ui.tab === el.dataset.tab) { const sc = $('.scroll'); if (sc) sc.scrollTop = 0; return; }
    ui.tab = el.dataset.tab;
    render();
  },
  back: () => pop(),
  closeSheet: () => closeSheet(),
  chosen(el) {
    const it = chooseItems[Number(el.dataset.i)];
    const cb = chooseCb;
    closeSheet();
    if (cb) cb(it.value);
  },
  confirmed() {
    const cb = confirmCb;
    closeSheet();
    if (cb) cb();
  },
});

// ---- one listener for every button and field ------------------------------------

export function start() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = acts[el.dataset.act];
    if (fn) fn(el, e);
  });
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-inp]');
    if (!el) return;
    const fn = inputs[el.dataset.inp];
    if (fn) fn(el, e);
  });
  history.replaceState({ depth: 0 }, '');
  render();
}

/** Standard top bar for pushed pages. */
export function pageBar(title, right = '') {
  return `<header class="bar"><button class="ib" data-act="back">${icon('back')}</button><div class="title left">${esc(title)}</div><div class="bar-r">${right}</div></header>`;
}
