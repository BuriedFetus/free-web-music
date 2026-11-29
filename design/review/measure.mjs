// node measure.mjs <port>: rects of the maxed Device panel's pieces (the page is already open)
const [port] = process.argv.slice(2);
const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const ws = new WebSocket(tabs.find((x) => x.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const r = await send('Runtime.evaluate', { returnByValue: true, expression: `(() => {
  const p = document.querySelector('.fwm-pane[data-i="1"]');
  const q = (s) => { const e = p.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [s, Math.round(b.top), Math.round(b.bottom), Math.round(b.height), getComputedStyle(e).paddingBottom]; };
  return [q('.fwm-pb'), q('.fwm-devwrap'), q('.fwm-fit'), q('.fwm-fit__in'), q('.fwm-dev'), [ 'pane', Math.round(p.getBoundingClientRect().bottom) ], ['maxed', p.className]];
})()` });
console.log(JSON.stringify(r.result.result.value));
ws.close(); process.exit(0);
