// node apps/desktop/test/e2e.mjs [screenshot.png]   (after npm run build -w apps/desktop)
// FWM_APP=<the packaged program>: tests that one instead.
// Starts the real application in a folder of its own, without a window or sound, and checks what a page test cannot:
// it opens isolated, sound and MIDI start by themselves, and the song survives the power being cut.
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { application, sleep } from './app.mjs';

const home = mkdtempSync(join(tmpdir(), 'fwm-app-'));
let bad = 0;
const check = (ok, what, more = '') => {
  if (!ok) bad++;
  console.log(ok ? 'PASS' : 'FAIL', what, more);
};
const { start, cut } = application(home, `fwm-e2e-${process.pid}`, (what) => check(false, 'no error in the page', what));
const guard = setTimeout(() => (console.log('FAIL timed out'), cut().then(() => process.exit(2))), 55000);

try {
  const t0 = Date.now();
  let a = await start();
  check(await a.run(`!!document.querySelector('[aria-label=Menu]')`), 'opens with the studio', `${Date.now() - t0} ms`);
  check((await a.run('self.crossOriginIsolated')) === true, 'isolated page (shared memory for the engine)');
  check((await a.run('typeof require + typeof process')) === 'undefinedundefined', 'the page has no access to the computer');
  await a.run(`document.querySelector('.fwm-ib--sound').getAttribute('aria-pressed') === 'true' || document.querySelector('.fwm-ib--sound').click()`);
  let on = false;
  for (let i = 0; i < 40 && !on; i++, await sleep(150)) on = await a.run(`document.querySelector('.fwm-ib--sound').getAttribute('aria-pressed') === 'true'`);
  check(on, 'sound starts');
  check((await a.run(`navigator.permissions.query({ name: 'midi', sysex: true }).then((p) => p.state)`)) === 'granted', 'MIDI with SysEx needs no question');
  check((await a.run(`navigator.permissions.query({ name: 'geolocation' }).then((p) => p.state)`)) !== 'granted', 'nothing else is allowed');
  const key = (k, code, mod = 0) => a.call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, modifiers: mod, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) });
  await a.run(`document.querySelector('.fwm-bpmbtn').click()`);
  await a.call('Input.insertText', { text: '137' });
  await key('Enter', 'Enter');
  const bpm = () => a.run(`document.querySelector('.fwm-bpmbtn')?.textContent`);
  await sleep(300);
  check((await bpm())?.startsWith('137'), 'a change', await bpm());
  const id = await a.run(`fwmApp.songs.save({ name: 'Test', tracks: [], rows: [] }, null)`);
  check(id === 'Test' && readdirSync(join(home, 'songs')).includes('Test.fwm'), 'a song is a file');
  check(String(await a.run(`fwmApp.songs.load('../data/user')`)).includes('Not a song'), 'the page cannot read other files');
  await sleep(1500);
  if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from((await a.call('Page.captureScreenshot')).data, 'base64'));
  await cut();
  a = await start();
  check((await a.run(`document.querySelector('.fwm-bpmbtn')?.textContent`))?.startsWith('137'), 'the song is back after the power is cut');
  await cut();
  writeFileSync(join(home, 'data/session.bin'), 'not a song');
  a = await start();
  await sleep(1500);
  check(readdirSync(join(home, 'data')).some((f) => /^session-\d+\.bin$/.test(f)), 'a damaged song is kept aside and the studio still opens');
} catch (e) {
  check(false, 'no crash', e.message);
}
await cut();
clearTimeout(guard);
rmSync(home, { recursive: true, force: true });
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
