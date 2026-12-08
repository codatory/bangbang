/**
 * Dev-only: fires one shot and captures a burst of frames across the impact
 * window, so the shell's motion can be inspected frame by frame.
 *
 *   node scripts/impact-burst.mjs [url] [angle] [velocity] [frames]
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/?seed=4242';
const angle = process.argv[3] ?? '70';
const velocity = process.argv[4] ?? '500';
const frames = Number(process.argv[5] ?? 8);
const gapMs = Number(process.argv[6] ?? 250);
const port = 9341;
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

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
await sleep(1500);
await evalJs(`document.querySelector('.dialog-btn.is-primary')?.click(); 'go'`);
await sleep(1800);

await evalJs(`(() => {
  const a = document.querySelector('[data-input="angle"]'), v = document.querySelector('[data-input="velocity"]');
  a.value = '${angle}'; a.dispatchEvent(new Event('change'));
  v.value = '${velocity}'; v.dispatchEvent(new Event('change'));
  document.querySelector('[data-fire]').click(); return 'fired';
})()`);

for (let i = 0; i < frames; i++) {
  await sleep(gapMs);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`/tmp/burst-${String(i).padStart(2, '0')}.png`, Buffer.from(r.result.data, 'base64'));
}
console.log(`captured ${frames} frames at ${gapMs}ms gaps`);
ws.close();
chrome.kill();
process.exit(0);
