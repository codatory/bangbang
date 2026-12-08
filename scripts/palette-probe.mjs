/**
 * Dev-only: reads real rendered pixels straight out of the game canvas so the
 * palette can be measured instead of eyeballed.
 *
 *   node scripts/palette-probe.mjs [url]
 */
import { spawn } from 'node:child_process';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/?seed=4242';
const port = 9340;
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
  const c = document.getElementById('field');
  const ctx = c.getContext('2d');
  const dpr = c.width / parseFloat(c.style.width);
  const fieldH = Math.round((244 / 270) * c.height);
  function avg(x0, y0, x1, y1) {
    const d = ctx.getImageData(Math.round(x0 * dpr), Math.round(y0), Math.round((x1 - x0) * dpr), y1 - y0).data;
    let r = 0, g = 0, b = 0, n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  }
  return JSON.stringify({
    canvas: [c.width, c.height],
    skyHigh: avg(c.width * 0.3, fieldH * 0.06, c.width * 0.7, fieldH * 0.16),
    skyLow:  avg(c.width * 0.3, fieldH * 0.45, c.width * 0.7, fieldH * 0.55),
    hud:     avg(c.width * 0.3, c.height - 20 * dpr, c.width * 0.7, c.height - 6 * dpr),
  });
})()`;

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
await sleep(1500);
console.log('TITLE   ', await evalJs(PROBE));
await evalJs(`document.querySelector('.dialog-btn.is-primary')?.click(); 'go'`);
await sleep(2000);
console.log('IN-GAME ', await evalJs(PROBE));
console.log('page bg ', await evalJs(`(() => { const s = getComputedStyle(document.body); const st = getComputedStyle(document.getElementById('stage')); return JSON.stringify({body: s.backgroundColor, stage: st.backgroundImage.slice(0,60)}); })()`));

ws.close();
chrome.kill();
process.exit(0);
