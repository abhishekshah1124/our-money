// Loads old transactions (private/history.json) into the Sheet, a few months per request.
// Safe to run again: rows already in the Sheet are skipped.
//   node dev/import-history.mjs
import { readFile } from 'node:fs/promises';
const conn = JSON.parse(await readFile(new URL('../private/conn.json', import.meta.url), 'utf8'));
const all = JSON.parse(await readFile(new URL('../private/history.json', import.meta.url), 'utf8'));
const post = async (ops, since) => {
  const res = await fetch(conn.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k: conn.key, since, ops }), redirect: 'follow' });
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error(`HTTP ${res.status}: ${text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 200)}`); }
};
const months = [...new Set(all.map((t) => t.date.slice(0, 7)))].sort();
let since = (await post([], 1e9)).now;
const PER = 4;
for (let i = 0; i < months.length; i += PER) {
  const chunk = new Set(months.slice(i, i + PER));
  const txs = all.filter((t) => chunk.has(t.date.slice(0, 7)));
  const t0 = Date.now();
  const r = await post([{ op: 'importTx', txs }], since);
  if (!r.ok) throw new Error('import failed: ' + r.error);
  since = r.now;
  const got = Object.entries(r.tabs || {}).filter(([k]) => chunk.has(k)).reduce((a, [, v]) => a + v.length, 0);
  console.log(`${[...chunk][0]}..${[...chunk].at(-1)}: sent ${txs.length}, Sheet now has ${got} rows in those months (${Math.round((Date.now() - t0) / 1000)}s)`);
}
console.log('done');
