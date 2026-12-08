/**
 * Dev-only visual check: drives the built game in headless Chrome over CDP and
 * writes PNGs so the render can actually be inspected. Not part of the build.
 *
 *   node scripts/shot.mjs <url> <outPrefix> [step delays...]
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/?seed=4242';
const out = process.argv[3] ?? '/tmp/bb';
const port = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  'google-chrome',
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--remote-debugging-port=${port}`,
    `--window-size=${process.env.BB_WINDOW ?? '1400,900'}`,
    ...(process.env.BB_DSF ? [`--force-device-scale-factor=${process.env.BB_DSF}`] : []),
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function targets() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      return await res.json();
    } catch {
      await sleep(200);
    }
  }
  throw new Error('chrome did not come up');
}

const list = await targets();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});

let id = 0;
const pending = new Map();
const events = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === 'Console.messageAdded') {
    events.push(msg.params.message.text);
  }
};

function send(method, params = {}) {
  const n = ++id;
  return new Promise((res) => {
    pending.set(n, res);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
}

const logs = [];
send('Runtime.enable');
send('Log.enable').catch(() => {});
ws.onmessage = ((prev) => (m) => {
  const msg = JSON.parse(m.data);
  if (msg.method === 'Runtime.consoleAPICalled') {
    logs.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    logs.push(`EXCEPTION ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  }
  prev(m);
})(ws.onmessage);

await send('Page.enable');
if (process.env.BB_MOBILE) {
  // Real touch emulation, so `pointer: coarse` and the mobile media queries
  // actually apply instead of being tested as a desktop window.
  const [w, h] = (process.env.BB_WINDOW ?? '390,844').split(',').map(Number);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', {
    width: w,
    height: h,
    deviceScaleFactor: Number(process.env.BB_DSF ?? 2),
    mobile: true,
  });
}
await send('Page.navigate', { url });
await sleep(1600);

async function shot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${out}-${name}.png`, Buffer.from(res.result.data, 'base64'));
  console.log('wrote', `${out}-${name}.png`);
}

async function evalJs(expr) {
  const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  return res.result?.result?.value;
}

await shot('1-title');
await evalJs(`document.querySelector('.dialog-btn.is-primary')?.click(); 'ok'`);
await sleep(1700);
await shot('2-aim');
await evalJs(`document.querySelector('[data-fire]')?.click(); 'ok'`);
await sleep(900);
await shot('3-flight');
await sleep(4200);
await shot('4-after');

for (let i = 0; i < 3; i++) {
  const angle = 30 + i * 12;
  const vel = 520 + i * 60;
  await evalJs(`
    (() => {
      const a = document.querySelector('[data-input="angle"]');
      const v = document.querySelector('[data-input="velocity"]');
      if (!a || a.disabled) return 'locked';
      a.value = '${angle}'; a.dispatchEvent(new Event('change'));
      v.value = '${vel}'; v.dispatchEvent(new Event('change'));
      document.querySelector('[data-fire]')?.click();
      return 'fired';
    })()
  `);
  await sleep(6500);
  await shot(`5-shot${i + 1}`);
}

console.log(logs.length ? logs.join('\n') : '(no console output)');
ws.close();
chrome.kill();
process.exit(0);
