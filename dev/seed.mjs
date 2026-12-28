// Loads your own accounts, categories, budgets and currency into the Sheet in one go.
// The details live in private/seed.json, which is never published.
//
//   node dev/seed.mjs <backend url> <key>

import { readFile } from 'node:fs/promises';

const [url, key] = process.argv.slice(2);
if (!url || !key) { console.error('usage: node dev/seed.mjs <backend url> <key>'); process.exit(1); }

const seed = JSON.parse(await readFile(new URL('../private/seed.json', import.meta.url), 'utf8'));
const categories = [
  ...seed.expense.map(([name, budget, subs]) => ({ type: 'expense', name, icon: '', budget, subs })),
  ...seed.income.map((name) => ({ type: 'income', name, icon: '', budget: 0, subs: [] })),
];
const ops = [
  { op: 'setAccounts', accounts: seed.accounts },
  { op: 'setCategories', categories },
  { op: 'setSettings', settings: seed.settings },
];
const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k: key, since: 0, ops }), redirect: 'follow' });
const data = await res.json();
if (!data.ok) { console.error('Failed:', data.error); process.exit(1); }
console.log(`Loaded ${data.accounts.length} accounts and ${data.categories.length} categories. Currency: ${data.settings.currency}`);
