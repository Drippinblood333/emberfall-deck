// Screenshot + play-test tool for Emberfall Deck.
// Usage: node shoot.mjs <baseUrl> <outDir>
// Takes the four staged shots listed in shots.json at 1280x720 via CDP,
// waiting for window.__shotReady, then play-tests the real game: starts a
// run, enters the first room, plays a card with the keyboard, ends the
// turn, and reports the status line. The play-test frame goes to /tmp.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [base, outDir] = process.argv.slice(2);
const CHROME = process.env.HOME + '/workspace/tools/pptr/chrome-headless-shell/linux-158.0.8127.88/chrome-headless-shell-linux64/chrome-headless-shell';
const PORT = 9336;

const chrome = spawn(CHROME, [
  '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wsUrl() {
  for (let i = 0; i < 50; i++) {
    try {
      let res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
      if (!res.ok) res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`);
      const j = await res.json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('chrome devtools not up');
}

let msgId = 0;
const pending = new Map();
let ws;
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

async function shot(url, file) {
  await send('Page.navigate', { url });
  for (let i = 0; i < 40; i++) {
    await sleep(150);
    try {
      if (await evalJs('window.__shotReady === true')) break;
    } catch {}
  }
  await sleep(350);
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85, captureBeyondViewport: false });
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(file);
}

async function clickAt(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(500);
}
async function key(code, keyName) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName });
  await sleep(120);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName });
  await sleep(450);
}

try {
  ws = new WebSocket(await wsUrl());
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result);
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  mkdirSync(outDir, { recursive: true });
  const shots = JSON.parse(readFileSync(new URL('./shots.json', import.meta.url), 'utf8'));
  for (const s of shots) await shot(`${base}/index.html${s.query}`, `${outDir}/${s.name}`);

  // Play-test: Enter (title -> map), click the first room (bottom centre),
  // play the first card with key 1, end the turn with E.
  await send('Page.navigate', { url: `${base}/index.html?seed=1` });
  await sleep(1200);
  await key('Enter', 'Enter');
  await clickAt(614, 618);
  const combatStatus = await evalJs('document.getElementById("status").textContent');
  await key('Digit1', '1');
  await key('KeyE', 'e');
  await sleep(600);
  const afterTurn = await evalJs('document.getElementById("status").textContent');
  console.log(JSON.stringify({ combatStatus, afterTurn }));
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  writeFileSync('/tmp/emberfall-live.jpg', Buffer.from(data, 'base64'));
  console.log('/tmp/emberfall-live.jpg (live play-test, not a submission shot)');
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill('SIGTERM');
}
