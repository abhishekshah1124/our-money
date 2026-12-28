/**
 * Money Manager - Google Sheet backend.
 *
 * This script lives inside the Google Sheet. It does three jobs:
 *  1. Keeps the Sheet tidy: one tab per month, plus Accounts, Categories and Overview.
 *  2. Lets the phone app read and write the Sheet (doGet / doPost).
 *  3. Notices rows typed straight into the Sheet so the phones pick them up.
 *
 * `setup` prepares the tabs and runs by itself on the first request from a phone.
 */

var NCOL = 12;
var COL = { date: 1, type: 2, cat: 3, sub: 4, acc: 5, amt: 6, note: 7, to: 8, desc: 9, by: 10, id: 11, upd: 12 };
var HEAD_ROW = 2;
var FIRST = 3;
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var GROUPS = ['Cash', 'Accounts', 'Card', 'Debit Card', 'Savings', 'Top-Up/Prepaid', 'Investments', 'Overdrafts', 'Loan', 'Insurance', 'Others'];
var T_ACC = 'Accounts';
var T_CAT = 'Categories';
var T_OVR = 'Overview';

var DEFAULT_ACCOUNTS = [
  ['Cash', 'Cash', 0],
  ['Accounts', 'Bank Account', 0],
  ['Card', 'Card', 0]
];
var DEFAULT_CATEGORIES = [
  ['Expense', 'Food', '🍜', '', ''], ['Expense', 'Social Life', '👫', '', ''], ['Expense', 'Pets', '🐶', '', ''],
  ['Expense', 'Transport', '🚖', '', ''], ['Expense', 'Culture', '🖼️', '', ''], ['Expense', 'Household', '🪑', '', ''],
  ['Expense', 'Apparel', '🧥', '', ''], ['Expense', 'Beauty', '💄', '', ''], ['Expense', 'Health', '🧘', '', ''],
  ['Expense', 'Education', '📙', '', ''], ['Expense', 'Gift', '🎁', '', ''], ['Expense', 'Other', '📦', '', ''],
  ['Income', 'Allowance', '🤑', '', ''], ['Income', 'Salary', '💰', '', ''], ['Income', 'Petty cash', '💵', '', ''],
  ['Income', 'Bonus', '🏅', '', ''], ['Income', 'Other', '💎', '', '']
];

/* ------------------------------------------------------------------ menu */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Money Manager')
    .addItem('Add next month tab', 'menuAddNextMonth')
    .addItem('Refresh balances and overview', 'menuRefresh')
    .addToUi();
}

function menuAddNextMonth() {
  var ss = SpreadsheetApp.getActive();
  var keys = monthSheets_(ss).map(function (m) { return m.key; }).sort();
  var last = keys.length ? keys[keys.length - 1] : thisMonthKey_();
  var next = addMonths_(last, 1);
  ss.setActiveSheet(ensureMonthTab_(ss, next));
}

function menuRefresh() {
  var ss = SpreadsheetApp.getActive();
  withLock_(function () {
    monthSheets_(ss).forEach(function (m) { assignIds_(m.sheet); aggTab_(m.sheet, m.key); bump_(m.key); });
    bump_('accounts'); bump_('categories');
    refreshDerived_(ss);
  });
}

/* ----------------------------------------------------------------- setup */

/** Run once from the editor. Safe to run again. */
function setup() {
  var ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(Session.getScriptTimeZone());
  ss.setSpreadsheetLocale('en_GB');

  ensureConfigTabs_(ss);
  var now = thisMonthKey_();
  ensureMonthTab_(ss, now);
  if (new Date().getDate() >= 25) ensureMonthTab_(ss, addMonths_(now, 1));

  // Remove the empty default tab a new spreadsheet starts with.
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (/^Sheet ?\d+$/.test(n) && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });

  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('onEditTrigger').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('onChangeTrigger').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('dailyTick').timeBased().everyDays(1).atHour(0).create();

  menuRefresh();
  PropertiesService.getDocumentProperties().setProperty('ready', '1');
  try { ss.setActiveSheet(ss.getSheetByName(tabName_(now))); } catch (err) { /* no window open */ }
  return 'Setup finished';
}

/** The first request from a phone prepares the Sheet if nobody ran setup by hand. */
function ensureReady_() {
  if (PropertiesService.getDocumentProperties().getProperty('ready')) return;
  withLock_(function () {
    if (!PropertiesService.getDocumentProperties().getProperty('ready')) setup();
  });
}

function dailyTick() {
  var ss = SpreadsheetApp.getActive();
  withLock_(function () {
    var now = thisMonthKey_();
    var made = !ss.getSheetByName(tabName_(now));
    ensureMonthTab_(ss, now);
    if (made) refreshDerived_(ss);
  });
}

/* --------------------------------------------------------------- web app */

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.k) return text_('Money Manager backend is running.');
  if (!keyOk_(p.k)) return json_({ ok: false, error: 'auth' });
  return json_(pull_(p.since));
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_json' }); }
  if (!keyOk_(body.k)) return json_({ ok: false, error: 'auth' });
  var ss = SpreadsheetApp.getActive();
  try {
    ensureReady_();
    withLock_(function () { applyOps_(ss, body.ops || []); });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
  return json_(pull_(body.since));
}

/** SECRET_KEY lives in Secret.gs, which is kept out of the public code. */
function keyOk_(k) {
  return typeof SECRET_KEY === 'string' && SECRET_KEY.length >= 20 && String(k) === SECRET_KEY;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function text_(s) {
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT);
}

/* ------------------------------------------------------------------ pull */

function pull_(since) {
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getDocumentProperties();
  var all = props.getProperties();
  var rev = Number(all.rev || 0);
  since = Number(since || 0);
  if (!(since >= 0) || since > rev) since = 0;

  var out = { ok: true, now: rev, tabs: {}, allTabs: [] };
  monthSheets_(ss).forEach(function (m) {
    out.allTabs.push(m.key);
    var r = all['r_' + m.key];
    if (r === undefined) { r = bump_(m.key); out.now = Math.max(out.now, r); }
    if (since === 0 || Number(r) > since) out.tabs[m.key] = readTab_(m.sheet, true);
  });
  if (since === 0 || Number(all.r_accounts || 0) > since) out.accounts = readAccounts_(ss);
  if (since === 0 || Number(all.r_categories || 0) > since) out.categories = readCategories_(ss);
  if (since === 0 || Number(all.r_settings || 0) > since) {
    try { out.settings = JSON.parse(all.settings || '{}'); } catch (err) { out.settings = {}; }
  }
  out.sheetUrl = ss.getUrl();
  return out;
}

/** Reads one month tab into transaction objects. Rows without a date or amount are skipped. */
function readTab_(sh, fixIds) {
  var last = sh.getLastRow();
  if (last < FIRST) return [];
  var vals = sh.getRange(FIRST, 1, last - FIRST + 1, NCOL).getValues();
  if (fixIds && vals.some(function (r) { return rowComplete_(r) && !r[COL.id - 1]; })) {
    withLock_(function () { assignIds_(sh); });
    vals = sh.getRange(FIRST, 1, last - FIRST + 1, NCOL).getValues();
  }
  var tz = sh.getParent().getSpreadsheetTimeZone();
  var out = [];
  vals.forEach(function (r) {
    if (!rowComplete_(r) || !r[COL.id - 1]) return;
    var date = toYmd_(r[COL.date - 1], tz);
    var amt = toNum_(r[COL.amt - 1]);
    if (!date || amt === null) return;
    var to = String(r[COL.to - 1] || '').trim();
    out.push({
      id: String(r[COL.id - 1]),
      date: date,
      type: normType_(r[COL.type - 1], to),
      category: String(r[COL.cat - 1] || '').trim(),
      sub: String(r[COL.sub - 1] || '').trim(),
      account: String(r[COL.acc - 1] || '').trim(),
      amount: amt,
      note: String(r[COL.note - 1] || ''),
      toAccount: to,
      desc: String(r[COL.desc - 1] || ''),
      by: String(r[COL.by - 1] || ''),
      updated: Number(r[COL.upd - 1] || 0)
    });
  });
  return out;
}

function rowComplete_(r) {
  return r[COL.date - 1] !== '' && r[COL.amt - 1] !== '';
}

function assignIds_(sh) {
  var last = sh.getLastRow();
  if (last < FIRST) return;
  var rng = sh.getRange(FIRST, 1, last - FIRST + 1, NCOL);
  var vals = rng.getValues();
  var now = Date.now();
  vals.forEach(function (r, i) {
    if (rowComplete_(r) && !r[COL.id - 1]) {
      sh.getRange(FIRST + i, COL.id, 1, 2).setValues([['s' + Utilities.getUuid().replace(/-/g, '').slice(0, 14), now]]);
      if (r[COL.type - 1] === '') {
        sh.getRange(FIRST + i, COL.type).setValue(String(r[COL.to - 1] || '').trim() ? 'Transfer' : 'Expense');
      }
    }
  });
}

function normType_(v, to) {
  var s = String(v || '').trim().toLowerCase();
  if (s.charAt(0) === 'i') return 'income';
  if (s.charAt(0) === 't') return 'transfer';
  if (s.charAt(0) === 'e') return 'expense';
  return to ? 'transfer' : 'expense';
}

function toYmd_(v, tz) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  }
  var s = String(v || '').trim();
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + pad_(m[2]) + '-' + pad_(m[3]);
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (m) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + pad_(m[2]) + '-' + pad_(m[1]);
  return '';
}

function toNum_(v) {
  if (typeof v === 'number') return isFinite(v) ? Math.abs(v) : null;
  var n = parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? Math.abs(n) : null;
}

function pad_(n) { n = String(n); return n.length < 2 ? '0' + n : n; }

/* ------------------------------------------------------------------- ops */

function applyOps_(ss, ops) {
  var touched = {};
  var derived = false;
  ops.forEach(function (op) {
    switch (op.op) {
      case 'upsertTx': upsertTx_(ss, op.tx, touched); break;
      case 'deleteTx': deleteTx_(ss, op.id, touched); break;
      case 'importTx': importTx_(ss, op.txs || [], touched); break;
      case 'setAccounts': writeAccounts_(ss, op.accounts || []); bump_('accounts'); derived = true; break;
      case 'setCategories': writeCategories_(ss, op.categories || []); bump_('categories'); break;
      case 'setSettings':
        PropertiesService.getDocumentProperties().setProperty('settings', JSON.stringify(op.settings || {}));
        bump_('settings');
        break;
      case 'renameAccount': renameIn_(ss, [COL.acc, COL.to], op.from, op.to, null, touched); break;
      case 'renameCategory': renameIn_(ss, [COL.cat], op.from, op.to, op.type, touched); break;
    }
  });
  Object.keys(touched).forEach(function (key) {
    var sh = ss.getSheetByName(tabName_(key));
    if (!sh) return;
    sortTab_(sh);
    aggTab_(sh, key);
    bump_(key);
    derived = true;
  });
  if (derived) refreshDerived_(ss);
}

function upsertTx_(ss, tx, touched) {
  if (!tx || !tx.id || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date || '')) return;
  var key = tx.date.slice(0, 7);
  var sh = ensureMonthTab_(ss, key);
  var row = findRow_(sh, tx.id);
  if (!row) removeEverywhere_(ss, tx.id, touched);
  if (!row) row = Math.max(sh.getLastRow(), HEAD_ROW) + 1;
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
  sh.getRange(row, 1, 1, NCOL).setValues([rowOf_(tx, Date.now())]);
  touched[key] = true;
}

/** One Sheet row for a transaction, in column order. */
function rowOf_(tx, updated) {
  var type = tx.type === 'income' ? 'Income' : tx.type === 'transfer' ? 'Transfer' : 'Expense';
  return [
    tx.date, type, type === 'Transfer' ? '' : (tx.category || ''), type === 'Transfer' ? '' : (tx.sub || ''),
    tx.account || '', Math.abs(Number(tx.amount) || 0),
    tx.note || '', type === 'Transfer' ? (tx.toAccount || '') : '', tx.desc || '', tx.by || '', tx.id, updated
  ];
}

/** Adds many transactions at once (used to bring in history). Rows whose ID is already there are skipped. */
function importTx_(ss, txs, touched) {
  var byMonth = {};
  txs.forEach(function (tx) {
    if (!tx || !tx.id || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date || '')) return;
    var k = tx.date.slice(0, 7);
    (byMonth[k] = byMonth[k] || []).push(tx);
  });
  Object.keys(byMonth).sort().forEach(function (key) {
    var sh = ensureMonthTab_(ss, key);
    var last = sh.getLastRow();
    var have = {};
    if (last >= FIRST) {
      sh.getRange(FIRST, COL.id, last - FIRST + 1, 1).getValues().forEach(function (r) { if (r[0]) have[r[0]] = true; });
    }
    var rows = byMonth[key]
      .filter(function (tx) { return !have[tx.id]; })
      .map(function (tx) { return rowOf_(tx, Number(tx.updated) || Date.now()); });
    if (!rows.length) return;
    var start = Math.max(last, HEAD_ROW) + 1;
    var short = start + rows.length - 1 - sh.getMaxRows();
    if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short + 20);
    sh.getRange(start, 1, rows.length, NCOL).setValues(rows);
    touched[key] = true;
  });
}

function deleteTx_(ss, id, touched) {
  if (id) removeEverywhere_(ss, id, touched);
}

function removeEverywhere_(ss, id, touched) {
  monthSheets_(ss).forEach(function (m) {
    var row = findRow_(m.sheet, id);
    while (row) {
      m.sheet.deleteRow(row);
      touched[m.key] = true;
      row = findRow_(m.sheet, id);
    }
  });
}

function findRow_(sh, id) {
  var last = sh.getLastRow();
  if (last < FIRST) return 0;
  var cell = sh.getRange(FIRST, COL.id, last - FIRST + 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  return cell ? cell.getRow() : 0;
}

function sortTab_(sh) {
  var last = sh.getLastRow();
  if (last <= FIRST) return;
  sh.getRange(FIRST, 1, last - FIRST + 1, NCOL).sort([{ column: COL.date, ascending: true }, { column: COL.upd, ascending: true }]);
}

function renameIn_(ss, cols, from, to, type, touched) {
  if (!from || !to || from === to) return;
  monthSheets_(ss).forEach(function (m) {
    var last = m.sheet.getLastRow();
    if (last < FIRST) return;
    var rng = m.sheet.getRange(FIRST, 1, last - FIRST + 1, NCOL);
    var vals = rng.getValues();
    var changed = false;
    vals.forEach(function (r, i) {
      if (type && normType_(r[COL.type - 1], r[COL.to - 1]) !== type) return;
      cols.forEach(function (c) {
        if (String(r[c - 1]).trim() === from) {
          m.sheet.getRange(FIRST + i, c).setValue(to);
          changed = true;
        }
      });
    });
    if (changed) touched[m.key] = true;
  });
}

/* --------------------------------------------------- accounts / categories */

function readAccounts_(ss) {
  var sh = ss.getSheetByName(T_ACC);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues()
    .filter(function (r) { return String(r[1]).trim(); })
    .map(function (r) {
      return { group: String(r[0]).trim() || 'Others', name: String(r[1]).trim(), opening: Number(r[2]) || 0 };
    });
}

function writeAccounts_(ss, list) {
  var sh = ss.getSheetByName(T_ACC);
  var rows = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, 1, rows, 4).clearContent();
  if (!list.length) return;
  if (list.length > rows) sh.insertRowsAfter(sh.getMaxRows(), list.length - rows);
  sh.getRange(2, 1, list.length, 3).setValues(list.map(function (a) {
    return [a.group || 'Others', a.name, Number(a.opening) || 0];
  }));
}

function readCategories_(ss) {
  var sh = ss.getSheetByName(T_CAT);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues()
    .filter(function (r) { return String(r[1]).trim(); })
    .map(function (r) {
      return {
        type: String(r[0]).trim().toLowerCase().charAt(0) === 'i' ? 'income' : 'expense',
        name: String(r[1]).trim(),
        icon: String(r[2] || '').trim(),
        budget: Number(r[3]) || 0,
        subs: splitSubs_(r[4])
      };
    });
}

function writeCategories_(ss, list) {
  var sh = ss.getSheetByName(T_CAT);
  var rows = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, 1, rows, 5).clearContent();
  if (list.length) {
    if (list.length > rows) sh.insertRowsAfter(sh.getMaxRows(), list.length - rows);
    sh.getRange(2, 1, list.length, 5).setValues(list.map(function (c) {
      return [c.type === 'income' ? 'Income' : 'Expense', c.name, c.icon || '', Number(c.budget) ? Number(c.budget) : '', (c.subs || []).join(', ')];
    }));
  }
  refreshSubList_(ss);
}

function splitSubs_(v) {
  return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; });
}

/** Column G of Categories lists every subcategory once; the month tabs use it for their dropdown. */
function refreshSubList_(ss) {
  var sh = ss.getSheetByName(T_CAT);
  if (!sh) return;
  var seen = {};
  var out = [];
  readCategories_(ss).forEach(function (c) {
    c.subs.forEach(function (x) { if (!seen[x]) { seen[x] = true; out.push([x]); } });
  });
  var rows = sh.getMaxRows() - 1;
  sh.getRange(2, 7, rows, 1).clearContent();
  if (out.length > rows) sh.insertRowsAfter(sh.getMaxRows(), out.length - rows);
  if (out.length) sh.getRange(2, 7, out.length, 1).setValues(out);
}

/* ------------------------------------------------- balances and overview */

/** Stores this tab's income, expense and per-account movement so totals stay fast. */
function aggTab_(sh, key) {
  var a = { i: 0, e: 0, n: {} };
  readTab_(sh, false).forEach(function (t) {
    var add = function (name, v) { if (name) a.n[name] = (a.n[name] || 0) + v; };
    if (t.type === 'income') { a.i += t.amount; add(t.account, t.amount); }
    else if (t.type === 'expense') { a.e += t.amount; add(t.account, -t.amount); }
    else { add(t.account, -t.amount); add(t.toAccount, t.amount); }
  });
  PropertiesService.getDocumentProperties().setProperty('a_' + key, JSON.stringify(a));
  return a;
}

function refreshDerived_(ss) {
  var props = PropertiesService.getDocumentProperties();
  var all = props.getProperties();
  var months = monthSheets_(ss).sort(function (x, y) { return x.key < y.key ? 1 : -1; });
  var net = {};
  var rows = [];
  var ti = 0, te = 0;
  months.forEach(function (m) {
    var a;
    try { a = all['a_' + m.key] ? JSON.parse(all['a_' + m.key]) : aggTab_(m.sheet, m.key); } catch (err) { a = aggTab_(m.sheet, m.key); }
    Object.keys(a.n).forEach(function (k) { net[k] = (net[k] || 0) + a.n[k]; });
    rows.push([MON_LONG[Number(m.key.slice(5)) - 1] + ' ' + m.key.slice(0, 4), a.i, a.e, a.i - a.e]);
    ti += a.i; te += a.e;
  });
  // Drop cached numbers for tabs that no longer exist.
  var live = {};
  months.forEach(function (m) { live[m.key] = true; });
  Object.keys(all).forEach(function (k) {
    if ((k.indexOf('a_') === 0 || (k.indexOf('r_') === 0 && /^r_\d{4}-\d{2}$/.test(k))) && !live[k.slice(2)]) props.deleteProperty(k);
  });

  var acc = ss.getSheetByName(T_ACC);
  if (acc && acc.getLastRow() >= 2) {
    var n = acc.getLastRow() - 1;
    var vals = acc.getRange(2, 1, n, 3).getValues();
    acc.getRange(2, 4, n, 1).setValues(vals.map(function (r) {
      var name = String(r[1]).trim();
      return [name ? (Number(r[2]) || 0) + (net[name] || 0) : ''];
    }));
  }

  var ov = ss.getSheetByName(T_OVR);
  if (ov) {
    var maxR = ov.getMaxRows();
    if (maxR > 3) ov.getRange(4, 1, maxR - 3, 4).clearContent().setFontWeight('normal');
    if (rows.length + 5 > maxR) ov.insertRowsAfter(maxR, rows.length + 5 - maxR);
    if (rows.length) ov.getRange(4, 1, rows.length, 4).setValues(rows);
    ov.getRange(4 + rows.length, 1, 1, 4).setValues([['All months', ti, te, ti - te]]).setFontWeight('bold');
  }
}

/* -------------------------------------------------------------- triggers */

function onEditTrigger(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet();
  var name = sh.getName();
  var key = tabKey_(name);
  var ss = sh.getParent();
  if (!key && name !== T_ACC && name !== T_CAT) return;
  withLock_(function () {
    if (key) {
      assignIds_(sh);
      aggTab_(sh, key);
      bump_(key);
      refreshDerived_(ss);
    } else if (name === T_ACC) {
      bump_('accounts');
      refreshDerived_(ss);
    } else {
      refreshSubList_(ss);
      bump_('categories');
    }
  });
}

function onChangeTrigger(e) {
  if (!e || e.changeType === 'EDIT' || e.changeType === 'FORMAT') return;
  var ss = SpreadsheetApp.getActive();
  withLock_(function () {
    if (e.changeType === 'INSERT_GRID' || e.changeType === 'REMOVE_GRID' || e.changeType === 'OTHER') {
      monthSheets_(ss).forEach(function (m) { aggTab_(m.sheet, m.key); bump_(m.key); });
      bump_('accounts'); bump_('categories');
    } else {
      var sh = ss.getActiveSheet();
      var key = tabKey_(sh.getName());
      if (key) { aggTab_(sh, key); bump_(key); }
      else if (sh.getName() === T_ACC) bump_('accounts');
      else if (sh.getName() === T_CAT) bump_('categories');
    }
    refreshDerived_(ss);
  });
}

/* --------------------------------------------------------- tabs and looks */

function monthSheets_(ss) {
  var out = [];
  ss.getSheets().forEach(function (sh) {
    var key = tabKey_(sh.getName());
    if (key) out.push({ sheet: sh, key: key });
  });
  return out;
}

function tabKey_(name) {
  var m = String(name).match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})$/);
  return m ? m[2] + '-' + pad_(MON.indexOf(m[1]) + 1) : '';
}
function tabName_(key) { return MON[Number(key.slice(5)) - 1] + ' ' + key.slice(0, 4); }
function thisMonthKey_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM'); }
function addMonths_(key, n) {
  var y = Number(key.slice(0, 4)), m = Number(key.slice(5)) - 1 + n;
  y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
  return y + '-' + pad_(m + 1);
}

/** Month tabs sit first, newest on the left, so the current month opens by default. */
function ensureMonthTab_(ss, key) {
  var name = tabName_(key);
  var sh = ss.getSheetByName(name);
  if (sh) return sh;
  var index = 0;
  monthSheets_(ss).forEach(function (m) { if (m.key > key) index = Math.max(index, m.sheet.getIndex()); });
  sh = ss.insertSheet(name, index);
  formatMonthTab_(ss, sh, key);
  bump_(key);
  return sh;
}

function formatMonthTab_(ss, sh, key) {
  var DARK = '#25262b', MID = '#3a3b40';
  if (sh.getMaxColumns() > NCOL) sh.deleteColumns(NCOL + 1, sh.getMaxColumns() - NCOL);
  if (sh.getMaxColumns() < NCOL) sh.insertColumnsAfter(sh.getMaxColumns(), NCOL - sh.getMaxColumns());
  sh.setTabColor('#f25c54');

  sh.getRange(1, 1, 1, NCOL).setBackground(DARK).setFontColor('#ffffff').setFontWeight('bold').setVerticalAlignment('middle');
  sh.setRowHeight(1, 46);
  sh.getRange('A1:B1').merge().setValue(MON_LONG[Number(key.slice(5)) - 1] + ' ' + key.slice(0, 4)).setFontSize(15);
  sh.getRange('C1:D1').merge().setFormula('="Income  "&TEXT(SUMIFS($F$3:$F,$B$3:$B,"Income"),"#,##0.00")').setFontColor('#6fb1ff');
  sh.getRange('E1:F1').merge().setFormula('="Expense  "&TEXT(SUMIFS($F$3:$F,$B$3:$B,"Expense"),"#,##0.00")').setFontColor('#ff8a80');
  sh.getRange('G1').setFormula('="Balance  "&TEXT(SUMIFS($F$3:$F,$B$3:$B,"Income")-SUMIFS($F$3:$F,$B$3:$B,"Expense"),"#,##0.00")');
  sh.getRange('H1:J1').merge().setValue('Type a new row below. Both phones update by themselves.')
    .setFontWeight('normal').setFontStyle('italic').setFontColor('#b5b6bb').setFontSize(9);

  sh.getRange(HEAD_ROW, 1, 1, NCOL)
    .setValues([['Date', 'Type', 'Category', 'Subcategory', 'Account', 'Amount', 'Note', 'To account (transfers)', 'Description', 'Added by', 'ID', 'Updated']])
    .setBackground(MID).setFontColor('#ffffff').setFontWeight('bold');
  sh.setFrozenRows(HEAD_ROW);

  var widths = [140, 100, 150, 150, 150, 110, 260, 170, 220, 100, 120, 120];
  widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });

  var rows = sh.getMaxRows() - HEAD_ROW;
  sh.getRange(FIRST, COL.date, rows, 1).setNumberFormat('ddd, d mmm yyyy').setHorizontalAlignment('left');
  sh.getRange(FIRST, COL.amt, rows, 1).setNumberFormat('#,##0.00');
  sh.getRange(FIRST, COL.upd, rows, 1).setNumberFormat('0');

  var dv = SpreadsheetApp.newDataValidation;
  sh.getRange(FIRST, COL.date, rows, 1).setDataValidation(dv().requireDate().setAllowInvalid(true).setHelpText('Enter a date, for example 28/12/2026').build());
  sh.getRange(FIRST, COL.type, rows, 1).setDataValidation(dv().requireValueInList(['Expense', 'Income', 'Transfer'], true).setAllowInvalid(false).build());
  var cats = ss.getSheetByName(T_CAT).getRange('B2:B');
  var accs = ss.getSheetByName(T_ACC).getRange('B2:B');
  var subs = ss.getSheetByName(T_CAT).getRange('G2:G');
  sh.getRange(FIRST, COL.cat, rows, 1).setDataValidation(dv().requireValueInRange(cats, true).setAllowInvalid(true).build());
  sh.getRange(FIRST, COL.sub, rows, 1).setDataValidation(dv().requireValueInRange(subs, true).setAllowInvalid(true).build());
  sh.getRange(FIRST, COL.acc, rows, 1).setDataValidation(dv().requireValueInRange(accs, true).setAllowInvalid(true).build());
  sh.getRange(FIRST, COL.to, rows, 1).setDataValidation(dv().requireValueInRange(accs, true).setAllowInvalid(true).build());

  var amt = sh.getRange(FIRST, COL.amt, rows, 1);
  var cf = SpreadsheetApp.newConditionalFormatRule;
  sh.setConditionalFormatRules([
    cf().whenFormulaSatisfied('=$B3="Income"').setFontColor('#1a73e8').setRanges([amt]).build(),
    cf().whenFormulaSatisfied('=$B3="Expense"').setFontColor('#d93025').setRanges([amt]).build(),
    cf().whenFormulaSatisfied('=$B3="Transfer"').setFontColor('#5f6368').setRanges([amt]).build()
  ]);
  sh.hideColumns(COL.id, 2);
}

function ensureConfigTabs_(ss) {
  var DARK = '#25262b';
  var acc = ss.getSheetByName(T_ACC);
  if (!acc) {
    acc = ss.insertSheet(T_ACC, ss.getSheets().length);
    acc.getRange(1, 1, 1, 4).setValues([['Group', 'Account', 'Opening balance', 'Balance now (automatic)']])
      .setBackground(DARK).setFontColor('#ffffff').setFontWeight('bold');
    acc.setFrozenRows(1);
    acc.getRange(2, 1, DEFAULT_ACCOUNTS.length, 3).setValues(DEFAULT_ACCOUNTS);
    [150, 200, 150, 190].forEach(function (w, i) { acc.setColumnWidth(i + 1, w); });
    if (acc.getMaxColumns() > 4) acc.deleteColumns(5, acc.getMaxColumns() - 4);
    acc.getRange('C2:D').setNumberFormat('#,##0.00');
    acc.getRange('D2:D').setFontColor('#5f6368').setFontStyle('italic');
    acc.getRange('A2:A').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(GROUPS, true).setAllowInvalid(true).build());
    acc.setTabColor('#4b9eff');
  }
  var cat = ss.getSheetByName(T_CAT);
  if (!cat) {
    cat = ss.insertSheet(T_CAT, ss.getSheets().length);
    cat.getRange(1, 1, 1, 7).setValues([['Type', 'Category', 'Icon', 'Monthly budget', 'Subcategories (separate with commas)', '', 'All subcategories (automatic)']])
      .setBackground(DARK).setFontColor('#ffffff').setFontWeight('bold');
    cat.setFrozenRows(1);
    cat.getRange(2, 1, DEFAULT_CATEGORIES.length, 5).setValues(DEFAULT_CATEGORIES);
    [110, 200, 70, 150, 420, 30, 230].forEach(function (w, i) { cat.setColumnWidth(i + 1, w); });
    if (cat.getMaxColumns() > 7) cat.deleteColumns(8, cat.getMaxColumns() - 7);
    cat.getRange('G2:G').setFontColor('#5f6368').setFontStyle('italic');
    cat.getRange('E2:E').setWrap(true);
    cat.getRange('D2:D').setNumberFormat('#,##0.00');
    cat.getRange('C2:C').setHorizontalAlignment('center');
    cat.getRange('A2:A').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Expense', 'Income'], true).setAllowInvalid(false).build());
    cat.setTabColor('#4b9eff');
  }
  var ov = ss.getSheetByName(T_OVR);
  if (!ov) {
    ov = ss.insertSheet(T_OVR, ss.getSheets().length);
    if (ov.getMaxColumns() > 4) ov.deleteColumns(5, ov.getMaxColumns() - 4);
    ov.getRange('A1:D1').merge().setValue('Overview (filled in automatically)').setBackground(DARK).setFontColor('#ffffff').setFontWeight('bold').setFontSize(13);
    ov.setRowHeight(1, 40);
    ov.getRange(3, 1, 1, 4).setValues([['Month', 'Income', 'Expense', 'Balance']]).setBackground('#3a3b40').setFontColor('#ffffff').setFontWeight('bold');
    ov.setFrozenRows(3);
    [180, 140, 140, 140].forEach(function (w, i) { ov.setColumnWidth(i + 1, w); });
    ov.getRange('B4:D').setNumberFormat('#,##0.00');
    ov.getRange('B4:B').setFontColor('#1a73e8');
    ov.getRange('C4:C').setFontColor('#d93025');
    ov.setTabColor('#9aa0a6');
  }
}

/* ----------------------------------------------------------------- utils */

/** Every change gets the next revision number; phones ask for "what changed since N". */
function bump_(what) {
  var props = PropertiesService.getDocumentProperties();
  var rev = Number(props.getProperty('rev') || 0) + 1;
  var set = { rev: String(rev) };
  set['r_' + what] = String(rev);
  props.setProperties(set);
  return rev;
}

var lockDepth_ = 0;
function withLock_(fn) {
  if (lockDepth_ > 0) return fn();
  var lock = LockService.getDocumentLock();
  lock.waitLock(25000);
  lockDepth_++;
  try { return fn(); } finally { lockDepth_--; lock.releaseLock(); }
}
