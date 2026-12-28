// Local test server. Serves the app and pretends to be the Google Sheet backend
// (same request and response shape as backend/Code.gs) so sync can be tried on
// the Mac. Nothing here is used on the phones.
//
//   node dev/server.mjs            -> http://localhost:4173
//   POST /api                      -> what the app talks to (key: "devkey")
//   POST /sheet  {date,type,...}   -> pretend someone typed a row into the Sheet
//   GET  /sheet                    -> dump the pretend Sheet

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'app');
const PORT = Number(process.env.PORT || 4173);
const KEY = 'devkey';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

const db = {
  rev: 1,
  tabs: {}, // key -> { rev, rows: [tx] }
  accounts: [
    { group: 'Cash', name: 'Cash', opening: 0 },
    { group: 'Accounts', name: 'Bank Account', opening: 0 },
    { group: 'Card', name: 'Card', opening: 0 },
  ],
  categories: null, // null = let the app keep its defaults until someone saves
  settings: {},
  r: { accounts: 1, categories: 1, settings: 1 },
};
const bump = () => ++db.rev;
const tab = (key) => (db.tabs[key] ||= { rev: bump(), rows: [] });

function apply(ops) {
  for (const op of ops) {
    if (op.op === 'upsertTx') {
      for (const t of Object.values(db.tabs)) {
        const before = t.rows.length;
        t.rows = t.rows.filter((r) => r.id !== op.tx.id);
        if (t.rows.length !== before) t.rev = bump();
      }
      const t = tab(op.tx.date.slice(0, 7));
      t.rows.push({ ...op.tx, updated: Date.now() });
      t.rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.updated - b.updated));
      t.rev = bump();
    } else if (op.op === 'deleteTx') {
      for (const t of Object.values(db.tabs)) {
        const before = t.rows.length;
        t.rows = t.rows.filter((r) => r.id !== op.id);
        if (t.rows.length !== before) t.rev = bump();
      }
    } else if (op.op === 'setAccounts') { db.accounts = op.accounts; db.r.accounts = bump(); }
    else if (op.op === 'setCategories') { db.categories = op.categories; db.r.categories = bump(); }
    else if (op.op === 'setSettings') { db.settings = op.settings; db.r.settings = bump(); }
    else if (op.op === 'renameAccount') {
      for (const t of Object.values(db.tabs)) {
        for (const r of t.rows) { if (r.account === op.from) r.account = op.to; if (r.toAccount === op.from) r.toAccount = op.to; }
        t.rev = bump();
      }
    } else if (op.op === 'renameCategory') {
      for (const t of Object.values(db.tabs)) {
        for (const r of t.rows) if (r.type === op.type && r.category === op.from) r.category = op.to;
        t.rev = bump();
      }
    }
  }
}

function pull(since) {
  since = Number(since) || 0;
  if (since > db.rev) since = 0;
  const out = { ok: true, now: db.rev, tabs: {}, allTabs: Object.keys(db.tabs), sheetUrl: `http://localhost:${PORT}/sheet` };
  for (const [key, t] of Object.entries(db.tabs)) if (since === 0 || t.rev > since) out.tabs[key] = t.rows;
  if (since === 0 || db.r.accounts > since) out.accounts = db.accounts;
  if ((since === 0 || db.r.categories > since) && db.categories) out.categories = db.categories;
  if (since === 0 || db.r.settings > since) out.settings = db.settings;
  return out;
}

const body = (req) => new Promise((res) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => res(s)); });
const send = (res, code, data, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/api' && req.method === 'POST') {
        const b = JSON.parse((await body(req)) || '{}');
        if (b.k !== KEY) return send(res, 200, { ok: false, error: 'auth' });
        apply(b.ops || []);
        return send(res, 200, pull(b.since));
      }
      if (url.pathname === '/sheet' && req.method === 'POST') {
        const row = JSON.parse(await body(req));
        const t = tab(row.date.slice(0, 7));
        t.rows.push({ id: 's' + Math.random().toString(36).slice(2, 12), type: 'expense', category: '', account: '', toAccount: '', note: '', desc: '', by: '', ...row, updated: Date.now() });
        t.rev = bump();
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/sheet') return send(res, 200, JSON.stringify(db, null, 2));
      if (url.pathname === '/go') {
        // Opens the real app with the private setup link, without the link being typed anywhere.
        const link = (await readFile(join(ROOT, '..', 'private', 'setup-link.txt'), 'utf8')).trim();
        res.writeHead(302, { Location: link });
        return res.end();
      }
      let p = normalize(decodeURIComponent(url.pathname));
      if (p.endsWith('/')) p += 'index.html';
      const file = join(ROOT, p);
      if (!file.startsWith(ROOT)) return send(res, 403, 'no', 'text/plain');
      return send(res, 200, await readFile(file), TYPES[extname(file)] || 'application/octet-stream');
    } catch (e) {
      return send(res, e.code === 'ENOENT' ? 404 : 500, String(e.message), 'text/plain');
    }
  })
  .listen(PORT, () => console.log(`Our Money dev server on http://localhost:${PORT}`));
