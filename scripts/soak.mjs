/**
 * Dev-only soak: plays a whole match in headless Chrome by driving the real UI,
 * so turn handoffs, round endings and dialogs get exercised end to end.
 *
 *   node scripts/soak.mjs [url] [maxShots]
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/?seed=777';
const maxShots = Number(process.argv[3] ?? 40);
const port = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  'google-chrome',
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--remote-debugging-port=${port}`,
    '--window-size=1400,900',
    'about:blank',
  ],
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
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled') {
    logs.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    logs.push(`EXCEPTION ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  }
};

function send(method, params = {}) {
  const n = ++id;
  return new Promise((res) => {
    pending.set(n, res);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
}
const evalJs = async (expr) =>
  (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
await sleep(1500);
await evalJs(`document.querySelector('.dialog-btn.is-primary')?.click(); 'go'`);
await sleep(1600);

let shots = 0;
let dialogsSeen = 0;
const hud = [];
while (shots < maxShots) {
  const state = await evalJs(`
    (() => {
      const dlg = document.querySelector('.dialog');
      if (dlg) return JSON.stringify({ kind: 'dialog', title: dlg.querySelector('.dialog-title span')?.textContent ?? '', buttons: [...dlg.querySelectorAll('.dialog-btn')].map(b => b.textContent) });
      const fire = document.querySelector('[data-fire]');
      const hud = document.querySelector('#field');
      return JSON.stringify({ kind: fire && !fire.disabled ? 'ready' : 'busy' });
    })()
  `);
  const s = JSON.parse(state);
  if (s.kind === 'dialog') {
    dialogsSeen++;
    hud.push(`DIALOG "${s.title}" [${s.buttons.join(' | ')}]`);
    if (/MATCH/i.test(s.title)) break;
    await evalJs(`document.querySelector('.dialog-btn.is-primary')?.click(); 'ok'`);
    await sleep(1600);
    continue;
  }
  if (s.kind === 'busy') {
    await sleep(400);
    continue;
  }
  shots++;
  const angle = 20 + ((shots * 13) % 60);
  const vel = 300 + ((shots * 97) % 580);
  await evalJs(`
    (() => {
      const a = document.querySelector('[data-input="angle"]');
      const v = document.querySelector('[data-input="velocity"]');
      a.value = '${angle}'; a.dispatchEvent(new Event('change'));
      v.value = '${vel}'; v.dispatchEvent(new Event('change'));
      document.querySelector('[data-fire]').click();
      return 'fired';
    })()
  `);
  await sleep(300);
  if (shots % 6 === 0) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`/tmp/soak-${shots}.png`, Buffer.from(r.result.data, 'base64'));
  }
  await sleep(4200);
}

const final = await evalJs(`
  (() => {
    const d = document.querySelector('.dialog');
    return d ? d.innerText.replace(/\\s+/g, ' ').slice(0, 200) : '(no dialog)';
  })()
`);
const r = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync('/tmp/soak-final.png', Buffer.from(r.result.data, 'base64'));

console.log(`shots=${shots} dialogs=${dialogsSeen}`);
console.log(hud.join('\n'));
console.log('final:', final);
console.log(logs.length ? logs.join('\n') : '(no console output)');
ws.close();
chrome.kill();
process.exit(0);
