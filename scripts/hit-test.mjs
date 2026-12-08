/**
 * Dev-only: checks what actually sits under the pointer when no dialog is open,
 * which is how a stray full-viewport overlay gets caught.
 *
 *   node scripts/hit-test.mjs [url]
 */
import { spawn } from 'node:child_process';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/?seed=4242';
const port = 9342;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  'google-chrome',
  ['--headless=new', '--disable-gpu', '--no-sandbox', `--remote-debugging-port=${port}`, '--window-size=1400,900', 'about:blank'],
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
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg), pending.delete(msg.id);
};
const send = (method, params = {}) =>
  new Promise((res) => (pending.set(++id, res), ws.send(JSON.stringify({ id, method, params }))));
const evalJs = async (e) =>
  (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;

const PROBE = `(() => {
  const layer = document.querySelector('.dialog-layer');
  const what = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return sel + ' MISSING';
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const own = top === el || el.contains(top);
    return sel + ' -> ' + (top ? top.tagName.toLowerCase() + (top.className ? '.' + String(top.className).split(' ')[0] : '') : 'null') + (own ? '  OK' : '  BLOCKED');
  };
  return JSON.stringify({
    dialogOpen: !!document.querySelector('.dialog'),
    layerHiddenAttr: layer?.hidden,
    layerDisplay: layer ? getComputedStyle(layer).display : 'n/a',
    layerPointerEvents: layer ? getComputedStyle(layer).pointerEvents : 'n/a',
    hits: [
      what('[data-fire]'),
      what('[data-input="angle"]'),
      what('button.step[data-k="angle"][data-s="10"]'),
      what('#field'),
      what('#topbar [data-cmd="help"]'),
    ],
  }, null, 1);
})()`;

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
await sleep(1600);
console.log('--- title screen (dialog open) ---');
console.log(await evalJs(PROBE));
await evalJs(`document.querySelector('.dialog-btn.is-primary')?.click(); 'go'`);
await sleep(2000);
console.log('--- in play (no dialog) ---');
console.log(await evalJs(PROBE));

// Real pointer input, not el.click(): proves the event actually reaches the
// widget instead of being swallowed by an overlay.
async function realClick(sel) {
  const pt = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]); })()`);
  const [x, y] = JSON.parse(pt);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}

const before = await evalJs(`document.querySelector('[data-input="angle"]').value`);
await realClick('button.step[data-k="angle"][data-s="10"]');
await sleep(200);
const after = await evalJs(`document.querySelector('[data-input="angle"]').value`);
console.log(`mouse click on +10 angle: ${before} -> ${after}  ${before !== after ? 'OK' : 'NO EFFECT'}`);

await realClick('[data-fire]');
await sleep(600);
const hud = await evalJs(`(() => { const c = document.getElementById('field'); return 'fired'; })()`);
const flying = await evalJs(`document.querySelector('[data-fire]').disabled ? 'locked (in flight)' : 'still ready'`);
console.log(`mouse click on FIRE: ${hud} / panel ${flying}`);

// Dialog buttons must take real clicks too.
await sleep(4000);
await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', {key: 'h', bubbles: true})); 'ok'`);
await sleep(400);
const opened = await evalJs(`document.querySelector('.dialog-title span')?.textContent ?? '(no dialog)'`);
await realClick('.dialog-btn.is-primary');
await sleep(400);
const closed = await evalJs(`document.querySelector('.dialog') ? 'still open' : 'closed'`);
console.log(`mouse click on dialog CLOSE: opened "${opened}" -> ${closed}`);

// Drag-to-aim on the canvas is the headline pointer control. Wait until it is
// actually the player's turn, or a locked panel would look like a broken drag.
let ready = false;
for (let i = 0; i < 60; i++) {
  ready = await evalJs(`!document.querySelector('[data-fire]').disabled`);
  if (ready) break;
  await sleep(500);
}
const aimBefore = await evalJs(`document.querySelector('[data-input="angle"]').value`);
const field = await evalJs(`(() => { const r = document.getElementById('field').getBoundingClientRect(); return JSON.stringify([r.left, r.top, r.width, r.height]); })()`);
const [fx, fy, fw, fh] = JSON.parse(field);
const px = fx + fw * 0.62;
const py = fy + fh * 0.25;
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px - 40, y: py + 30, button: 'left' });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px - 40, y: py + 30, button: 'left' });
await sleep(300);
const aimAfter = await evalJs(`document.querySelector('[data-input="angle"]').value`);
console.log(`canvas drag-to-aim (panel ready: ${ready}): ${aimBefore} -> ${aimAfter}  ${aimBefore !== aimAfter ? 'OK' : 'NO EFFECT'}`);

ws.close();
chrome.kill();
process.exit(0);
