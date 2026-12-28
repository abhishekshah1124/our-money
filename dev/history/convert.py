# Turns the old app's Excel export into the new app's transaction format.
import sys, json, datetime, collections
sys.path.insert(0, sys.argv[3])
from readxlsx import load
_, data = load(sys.argv[1]); rows = data['Sheet1'][1:]
base = datetime.datetime(1899, 12, 30)
ADJ = 'Modified Bal.'
out = []; skipped = 0
for i, r in enumerate(rows):
    dt = base + datetime.timedelta(days=float(r['A']))
    dt = dt.replace(microsecond=0) + datetime.timedelta(seconds=round(dt.microsecond / 1e6))
    amt = round(float(r.get('L') or r.get('F') or 0), 2)
    kind = r.get('G', '')
    acc = (r.get('B') or '').strip(); cat = (r.get('C') or '').strip(); sub = (r.get('D') or '').strip()
    tx = {'id': 'h%05d' % (len(rows) - i), 'date': dt.strftime('%Y-%m-%d'), 'amount': amt, 'note': (r.get('E') or '').strip(),
          'desc': (r.get('I') or '').strip(), 'by': '', 'updated': int(dt.replace(tzinfo=datetime.timezone.utc).timestamp() * 1000),
          'category': '', 'sub': '', 'toAccount': ''}
    if kind == 'Exp.': tx.update(type='expense', account=acc, category=cat, sub=sub)
    elif kind == 'Income': tx.update(type='income', account=acc, category=cat, sub=sub)
    elif kind == 'Transfer-Out': tx.update(type='transfer', account=acc, toAccount=cat)
    elif kind == 'Transfer-In': skipped += 1; continue          # the matching Transfer-Out row carries it
    elif kind == 'Income Balance': tx.update(type='transfer', account=ADJ, toAccount=acc)
    elif kind == 'Expense Balance': tx.update(type='transfer', account=acc, toAccount=ADJ)
    else: raise SystemExit('unknown type ' + kind)
    out.append(tx)
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False)
c = collections.Counter(t['type'] for t in out)
print('converted', len(out), dict(c), 'transfer-in rows folded:', skipped, 'months:', len({t['date'][:7] for t in out}))
net = collections.defaultdict(float)
for t in out:
    if t['type'] == 'income': net[t['account']] += t['amount']
    elif t['type'] == 'expense': net[t['account']] -= t['amount']
    else: net[t['account']] -= t['amount']; net[t['toAccount']] += t['amount']
print({k: round(v, 2) for k, v in sorted(net.items())})
