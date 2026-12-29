// Starts the real application for a test: in a folder of its own, without a window or sound, and only with the test's own
// MIDI devices (never the ones plugged in). FWM_APP=<the packaged program>: that one instead.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const electron = createRequire(import.meta.url)('electron');
const root = resolve(import.meta.dirname, '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** `gpu`: draw with the computer's own graphics chip (to measure speed). */
export function application(home, midi, problem, gpu = false) {
  let child = null;
  async function start() {
    child = spawn(process.env.FWM_APP || electron, [...(process.env.FWM_APP ? [] : [root]), `--home=${home}`, `--midi-test=${midi}`, '--ozone-platform=headless', ...(gpu ? ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gles-egl', '--enable-gpu-rasterization'] : ['--disable-gpu']), '--mute-audio', '--remote-debugging-port=0'], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } });
    let log = '';
    const port = await new Promise((done, fail) => {
      child.stderr.on('data', (d) => {
        log += d;
        const m = log.match(/ws:\/\/127\.0\.0\.1:(\d+)/);
        if (m) done(m[1]);
      });
      child.on('exit', (c) => fail(new Error(`the application ended (${c})\n${log}`)));
    });
    let page;
    for (let i = 0; i < 60 && !page; i++, await sleep(200)) page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.url.startsWith('app://'));
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let n = 0;
    const wait = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) wait.get(m.id)(m.result);
      else if (m.method === 'Runtime.exceptionThrown') problem(m.params.exceptionDetails.exception?.description);
    };
    const call = (method, params = {}) => new Promise((r) => (wait.set(++n, r), ws.send(JSON.stringify({ id: n, method, params }))));
    await call('Runtime.enable');
    const run = async (expression) => {
      const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      return r.exceptionDetails ? r.exceptionDetails.exception?.description : r.result.value;
    };
    for (let i = 0; i < 80 && !(await run(`!!document.querySelector('[aria-label=Menu]')`)); i++) await sleep(150);
    return { run, call };
  }
  /** Pull the plug. */
  const cut = () => new Promise((r) => {
    if (!child || child.exitCode != null || child.signalCode) return r();
    child.removeAllListeners('exit');
    child.on('exit', r);
    child.kill('SIGKILL');
  });
  return { start, cut };
}
