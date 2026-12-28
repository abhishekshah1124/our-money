// Small test helper: sends operations to the real Sheet backend using private/conn.json.
//   node dev/call.mjs '[{"op":"..."}]' [since]
import { readFile } from 'node:fs/promises';
const conn = JSON.parse(await readFile(new URL('../private/conn.json', import.meta.url), 'utf8'));
const ops = JSON.parse(process.argv[2] || '[]');
const since = Number(process.argv[3] || 0);
const t0 = Date.now();
const res = await fetch(conn.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k: conn.key, since, ops }), redirect: 'follow' });
const text = await res.text();
let data;
try { data = JSON.parse(text); } catch { console.log('HTTP', res.status, 'not JSON:', text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300)); process.exit(1); }
const brief = { ok: data.ok, error: data.error, now: data.now, ms: Date.now() - t0, allTabs: data.allTabs,
  tabs: data.tabs && Object.fromEntries(Object.entries(data.tabs).map(([k, v]) => [k, v])),
  accounts: data.accounts && data.accounts.length, categories: data.categories && data.categories.length, settings: data.settings };
console.log(JSON.stringify(brief, null, 1));
