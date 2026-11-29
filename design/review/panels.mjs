// usage: node shot3.mjs <port> <url> <outprefix> <w> <h>
import { writeFileSync } from 'node:fs';
const [port, url, out, W, H] = process.argv.slice(2);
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
const realClick = async (s, button = 'left') => {
  const p = await ev(`(() => { const e = ${$(s)}; if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  if (!p) { console.log('missing', s); return; }
  const [x, y] = p;
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: 1 });
};
const key = async (k, code, vk) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
};
const tabOver = async (sel) => {
  const r = await ev(`(() => { const b = ${$(sel)}.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r[0], y: r[1] });
  await key('Tab', 'Tab', 9);
  await sleep(1200);
};
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
await sleep(3500);
const maxed = () => ev(`document.querySelector('.fwm-pane.is-maxed')?.dataset.i ?? null`);
const setMax = async (want) => { // want: panel index or null (four panels)
  for (let n = 0; n < 3; n++) {
    const m = await maxed();
    if (String(m) === String(want)) return;
    await tabOver(`.fwm-pane[data-i="${m ?? want}"] .fwm-pb`);
  }
};
await realClick('[aria-label="Device"] .fwm-instbtn'); await sleep(400);
await realClick('.fwm-insts .fwm-addinst'); await sleep(400);
await realClick('[role=menuitem][aria-label="Add Geode"]'); await sleep(4500);
console.log('after add, maxed =', await maxed());
await setMax(null);
await shot('studio');
await realClick('[aria-label="Device"] .fwm-instbtn'); await sleep(400);
await shot('insts');
await realClick('.fwm-insts__tiles > button[aria-label="Show Basalt"]', 'right'); await sleep(400);
await shot('confirm');
await key('Escape', 'Escape', 27); await sleep(400);
await setMax(1);
await shot('geode');
await realClick('.fwm-geode__snd button[data-id=preset]'); await sleep(400);
await shot('geode-sound');
await realClick('.fwm-geode__snd button[data-id=preset]'); await sleep(300);
await setMax(null);
await realClick('[aria-label="Piano roll"] .fwm-instbtn'); await sleep(500);
await realClick('.fwm-insts__tiles > button[aria-label="Show Basalt"]'); await sleep(600);
await shot('studio-basalt');
await setMax(2);
await shot('roll');
await realClick('.fwm-patmenu'); await sleep(400);
await shot('roll-pattern');
await realClick('.fwm-patmenu'); await sleep(300);
await setMax(null);
await realClick('[aria-label^="Panel 4 view"]'); await sleep(400);
await realClick('[role=dialog][aria-label="Panel 4: show"] button[aria-label="Mixer"]'); await sleep(800);
await shot('studio-mixer');
await realClick('[aria-label=Menu]'); await sleep(400);
await shot('menu');
console.log(await ev(`JSON.stringify({fit: [...document.querySelectorAll('.fwm-fit__in')].map(e => e.style.transform)})`));
ws.close();
process.exit(0);
