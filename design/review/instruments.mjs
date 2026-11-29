// usage: node instruments.mjs <port> <url> <outprefix> <mode: new|old> [Basalt,Garnet…] [stay]
// The optional list limits the instruments (Basalt is always there); `stay` leaves the last one at full size, to measure it.
// For each instrument: add it (or pick it), screenshot the four panels and the Device panel at full size.
import { writeFileSync } from 'node:fs';
const [port, url, out, mode, only, stay] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tabs;
for (let i = 0; i < 40; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(250); } }
const t = tabs.find((x) => x.type === 'page');
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('ERR', expr.slice(0, 80), r.result.exceptionDetails.exception?.description?.slice(0, 200)); return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}-${name}.png`, Buffer.from(r.result.data, 'base64')); };
const $ = (s) => `document.querySelector(${JSON.stringify(s)})`;
const realClick = async (s) => {
  const p = await ev(`(() => { const e = ${$(s)}; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  if (!p) { console.log('missing', s); return false; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p[0], y: p[1], button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p[0], y: p[1], button: 'left', clickCount: 1 });
  return true;
};
const key = async (k, code, vk) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
};
const maxed = () => ev(`document.querySelector('.fwm-pane.is-maxed')?.dataset.i ?? null`);
const setMax = async (want) => { // want: a panel index or null (four panels)
  for (let n = 0; n < 3; n++) {
    const m = await maxed();
    if (String(m) === String(want)) return;
    await tabOver(m ?? want);
  }
};
const tabOver = async (i) => {
  const r = await ev(`(() => { const b = document.querySelector('.fwm-pane[data-i="${i}"]').getBoundingClientRect(); return [b.x + b.width - 20, b.y + 8]; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r[0], y: r[1] });
  await key('Tab', 'Tab', 9);
  await sleep(1300);
};
await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'about:blank' });
await send('Page.navigate', { url });
await sleep(2500);
await ev(`localStorage.clear()`);
await send('Page.reload'); await sleep(3500);
const NAMES = only ? only.split(',') : ['Basalt', 'Garnet', 'Opal', 'Quartz', 'Flint', 'Geode'];
for (const name of NAMES) {
  if (name !== 'Basalt') {
    if (mode === 'new') {
      await realClick('[aria-label="Device"] .fwm-instbtn'); await sleep(400);
      await realClick('.fwm-insts .fwm-addinst'); await sleep(400);
    } else {
      await realClick('.fwm-addinst'); await sleep(400);
    }
    await realClick(`[role=menuitem][aria-label="Add ${name}"]`); await sleep(3500);
  }
  await setMax(null);
  await ev(`document.getElementById('nt') || document.head.insertAdjacentHTML('beforeend', '<style id=nt>.fwm-toast{display:none!important}</style>')`);
  await shot(`${name.toLowerCase()}-panels`);
  await setMax(1);
  await shot(`${name.toLowerCase()}-full`);
  if (stay && name === NAMES.at(-1)) break;
  await setMax(null);
}
ws.close();
process.exit(0);
