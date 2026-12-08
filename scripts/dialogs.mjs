/**
 * Dev-only check of the dialog surfaces and the round replay: help, configure,
 * round-over, and REPLAY ROUND, each screenshotted from the real UI.
 *
 *   node scripts/dialogs.mjs [url]
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/?seed=2468';
const port = 9335;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  'google-chrome',
  ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${port}`, '--window-size=1400,900', 'about:blank'],
  { stdio: 'ignore' },
);

async function targets() {
  for (let i = 0; i < 60; i++) {
    try {
      return await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    } catch {
      await sleep(200);
    }
  }
  throw new Error('chrome did not come up');
}

const page = (await targets()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});
let id = 0;
const pending = new Map();
const logs = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) return pending.get(msg.id)(msg), pending.delete(msg.id);
  if (msg.method === 'Runtime.exceptionThrown') {
    logs.push(`EXCEPTION ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  }
  if (msg.method === 'Runtime.consoleAPICalled') {
    logs.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  }
};
function send(method, params = {}) {
  const n = ++id;
  return new Promise((res) => (pending.set(n, res), ws.send(JSON.stringify({ id: n, method, params }))));
}
const evalJs = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
const key = (k) =>
  evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', {key: ${JSON.stringify(k)}, bubbles: true})); 'ok'`);
const clickBtn = (text) =>
  evalJs(`(() => { const b = [...document.querySelectorAll('.dialog-btn')].find(b => b.textContent.includes(${JSON.stringify(text)})); if (!b) return 'missing'; b.click(); return b.textContent; })()`);

async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`/tmp/dlg-${name}.png`, Buffer.from(r.result.data, 'base64'));
  console.log('wrote', name);
}

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
await sleep(1500);

await clickBtn('HELP');
await sleep(400);
await shot('help');
const restored = await (async () => { await clickBtn('CLOSE'); await sleep(300); return evalJs(`document.querySelector('.dialog-title span')?.textContent ?? '(no dialog)'`); })();
console.log('after closing help, dialog is:', restored);
await clickBtn('CONFIGURE');
await sleep(400);
await shot('configure');
const restored2 = await (async () => { await clickBtn('CANCEL'); await sleep(300); return evalJs(`document.querySelector('.dialog-title span')?.textContent ?? '(no dialog)'`); })();
console.log('after cancelling configure, dialog is:', restored2);

await evalJs(`document.querySelector('.dialog-btn.is-primary')?.click(); 'go'`);
await sleep(1600);

let guard = 0;
let roundOver = false;
while (guard++ < 40 && !roundOver) {
  const ready = await evalJs(`(() => { const d = document.querySelector('.dialog'); if (d) return 'dialog:' + d.querySelector('.dialog-title span').textContent; const f = document.querySelector('[data-fire]'); return f && !f.disabled ? 'ready' : 'busy'; })()`);
  if (String(ready).startsWith('dialog:')) {
    roundOver = true;
    break;
  }
  if (ready === 'ready') {
    const angle = 25 + ((guard * 17) % 55);
    const vel = 320 + ((guard * 113) % 560);
    await evalJs(`(() => { const a=document.querySelector('[data-input="angle"]'), v=document.querySelector('[data-input="velocity"]'); a.value='${angle}'; a.dispatchEvent(new Event('change')); v.value='${vel}'; v.dispatchEvent(new Event('change')); document.querySelector('[data-fire]').click(); return 1 })()`);
    await sleep(4200);
  } else {
    await sleep(500);
  }
}
await shot('roundover');
const replayBtn = await clickBtn('REPLAY ROUND');
console.log('replay button:', replayBtn);
await sleep(2600);
await shot('replay');
await sleep(9000);
await shot('replay-end');

console.log(logs.length ? logs.join('\n') : '(no console output)');
ws.close();
chrome.kill();
process.exit(0);
