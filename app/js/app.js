// Entry point: wires the screens together and starts syncing.

import { S, subscribe, connect, parseConn, flush } from './store.js';
import { start, softRender, toast } from './shell.js';
import { startSync, syncNow, onNet } from './sync.js';
import './trans.js';
import './form.js';
import './stats.js';
import './accounts.js';
import { askName } from './more.js';

document.documentElement.dataset.theme = S.theme === 'light' ? 'light' : 'dark';

// A setup link looks like https://…/#c=<code>. The part after # never leaves the phone.
const fromLink = parseConn(location.hash);
if (fromLink) {
  if (!S.conn || S.conn.url !== fromLink.url || S.conn.key !== fromLink.key) connect(fromLink);
  flush();
}

subscribe(() => softRender());
onNet(() => softRender());

start();
askName(false);
startSync();
if (fromLink) syncNow().then((ok) => ok && toast('Linked to the Google Sheet'));

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
