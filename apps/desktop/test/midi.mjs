// node apps/desktop/test/midi.mjs   (after npm run build -w apps/desktop; Linux)
// The real application, and two pretend controllers on the system's own MIDI: one MIDI 1.0, one MIDI 2.0 (each is the
// helper itself, playing the other side). Checks what arrives, how fine it is, and how long it takes.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { application, sleep } from './app.mjs';

const home = mkdtempSync(join(tmpdir(), 'fwm-midi-'));
const TAG = `fwm-t${process.pid}`;
let bad = 0;
const check = (ok, what, more = '') => {
  if (!ok) bad++;
  console.log(ok ? 'PASS' : 'FAIL', what, more);
};
const helper = resolve(import.meta.dirname, '../native/fwm-midi');
function controller(name, ...more) {
  const c = spawn(helper, [`--name=${TAG}-${name}`, `--only=${TAG}-app`, ...more], { stdio: ['pipe', 'pipe', 'inherit'] });
  const it = { got: [], app: null, end: () => c.stdin.end() };
  let rest = '';
  c.stdout.setEncoding('utf8').on('data', (d) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    for (const l of lines) {
      if (l.startsWith('ports')) {
        const id = JSON.parse(l.slice(6)).filter((p) => p.in && p.out).at(more.length ? -1 : 0)?.id ?? null;
        if (id && id !== it.app) c.stdin.write(`listen ${id} 1\n`);
        it.app = id;
      } else it.got.push(l.replace(/ \d+:\d+ /, ' '));
    }
  });
  it.say = (kind, hex) => c.stdin.write(`${kind} ${it.app} ${hex}\n`);
  return it;
}
const until = async (fn, ms = 4000) => {
  for (const t = Date.now(); Date.now() - t < ms; await sleep(15)) if (await fn()) return true;
  return false;
};
const old = controller('old', '--legacy');
const fine = controller('new');
const { start, cut } = application(home, TAG, (what) => check(false, 'no error in the page', what));
const end = async (code) => {
  old.end();
  fine.end();
  await cut();
  rmSync(home, { recursive: true, force: true });
  process.exit(code);
};
const guard = setTimeout(() => (console.log('FAIL timed out'), void end(2)), 50000);
const ASK = 'f07d46574d017ff7', DONE = 'b f07d46574d037ff7';
const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');

try {
  const a = await start();
  check(await until(() => old.app && fine.app), 'both controllers see the application');
  await a.run(`(async () => { document.querySelector('[aria-label=Menu]').click(); await new Promise((r) => setTimeout(r, 200)); document.querySelector('[role=menuitem][aria-label=MIDI]').click(); })()`);
  const rows = () => a.run(`[...document.querySelectorAll('.fwm-midi__row b')].map((b) => b.textContent + ' ' + b.dataset.tipMore).sort().join()`);
  await until(async () => (await rows())?.split(',').length === 2);
  check((await rows()) === `${TAG}-new MIDI 2.0,${TAG}-old MIDI 1.0`, 'the menu shows only these two, and what they speak', await rows());
  await sleep(300);
  check(!old.got.length && !fine.got.length, 'nothing is sent before a device asks', [...old.got, ...fine.got].slice(0, 3).join());

  old.say('b', ASK);
  check(await until(() => old.got.includes(DONE)), 'MIDI 1.0: gets all values when it asks', `${old.got.length} messages`);
  check(old.got.every((l) => l[0] === 'b') && old.got.some((l) => /^b b04a..$/.test(l)), 'MIDI 1.0: plain bytes');
  fine.say('b', ASK);
  check(await until(() => fine.got.includes(DONE)), 'MIDI 2.0: gets all values when it asks', `${fine.got.length} messages`);
  check(fine.got.some((l) => /^u 40b04a00.{8}$/.test(l)) && fine.got.every((l) => l[0] === 'u' || l.startsWith('b f0')), 'MIDI 2.0: 32-bit packets');

  old.got.length = fine.got.length = 0;
  fine.say('u', '40b04a00' + '40000001');
  check(await until(() => old.got.includes('b b04a20')), 'a 32-bit turn reaches the other controller, in its own 7 bits');
  await sleep(100);
  check(!fine.got.length, 'and is not echoed', fine.got.join());
  old.got.length = 0;
  fine.say('b', ASK);
  await until(() => fine.got.includes(DONE));
  check(fine.got.includes('u 40b04a0040000001'), 'the studio kept every bit of it', fine.got.find((l) => l.startsWith('u 40b04a')));
  fine.got.length = 0;
  fine.say('u', '40500000' + hex8(2 ** 30)); // a turn of parameter 0 is a list on Basalt: ignored
  old.say('b', 'b04a60');
  check(await until(() => fine.got.some((l) => l.startsWith('u 40b04a00c1'))), 'a 7-bit turn reaches the MIDI 2.0 controller', fine.got.join());

  // a long SysEx both ways: MIDI-CI Discovery, then the list of every knob
  const le = (v, n) => Array.from({ length: n }, (_, i) => (v >> (7 * i)) & 127);
  const h = (b) => Buffer.from(b).toString('hex');
  for (const [c, name, bits] of [[old, 'MIDI 1.0', 7], [fine, 'MIDI 2.0', 32]]) {
    c.got.length = 0;
    const me = le(0x123456 + bits, 4);
    c.say('b', h([0xf0, 0x7e, 0x7f, 0x0d, 0x70, 2, ...me, ...le(0x0fffffff, 4), 0x7d, 0, 0, 0, 0, 2, 0, 1, 0, 0, 0, 0x08, ...le(4096, 4), 0, 0xf7]));
    await until(() => c.got.some((l) => l.startsWith('b f07e7f0d71')));
    const reply = c.got.find((l) => l.startsWith('b f07e7f0d71'));
    if (!reply) { check(false, `${name}: MIDI-CI answers`); continue; }
    const studio = [...Buffer.from(reply.slice(2), 'hex')].slice(6, 10);
    const ask = [...Buffer.from(JSON.stringify({ resource: 'ChCtrlList', resId: 'ch1' }))];
    c.say('b', h([0xf0, 0x7e, 0x7f, 0x0d, 0x34, 2, ...me, ...studio, 9, ...le(ask.length, 2), ...ask, 1, 0, 1, 0, 0, 0, 0xf7]));
    const parts = () => c.got.filter((l) => l.startsWith('b f07e7f0d35')).map((l) => [...Buffer.from(l.slice(2), 'hex')]);
    const two = (m, at) => m[at] | (m[at + 1] << 7);
    const body = (m) => { const at = 17 + two(m, 15); return { of: two(m, at), text: String.fromCharCode(...m.slice(at + 6, at + 6 + two(m, at + 4))) }; };
    await until(() => parts().length && parts().length === body(parts()[0]).of);
    let list = [];
    try { list = JSON.parse(parts().map((m) => body(m).text).join('')); } catch { /* shown below */ }
    const cut = list.find((x) => x['x-id'] === 'cut');
    check(cut?.numSigBits === bits, `${name}: MIDI-CI lists every knob with its value now`, `${list.length} knobs, cutoff ${cut?.['x-value']}`);
  }

  // how long from the controller, through the studio, to the other controller (its 16 ms gathering of changes included)
  const times = [];
  for (let i = 0; i < 40; i++) {
    old.got.length = 0;
    const n = 10 + i * 2, t = performance.now();
    fine.say('u', '40b04a00' + hex8(n * 2 ** 25));
    if (!(await until(() => old.got.includes(`b b04a${n.toString(16).padStart(2, '0')}`), 1000))) break;
    times.push(performance.now() - t);
  }
  times.sort((x, y) => x - y);
  check(times.length === 40, 'forty turns in a row all arrive', `middle ${times[20]?.toFixed(0)} ms, slowest ${times.at(-1)?.toFixed(0)} ms (there and back, 15 ms steps)`);

  // a fast sweep loses nothing: the last value is the one that stays
  old.got.length = 0;
  for (let i = 0; i < 1500; i++) fine.say('u', '40b04a00' + hex8(Math.floor((i / 1499) * (2 ** 32 - 1))));
  check(await until(() => old.got.at(-1) === 'b b04a7f'), 'a very fast sweep ends on its last value', `${old.got.length} updates`);

  fine.say('u', '40903c00' + '80000000');
  await sleep(100);
  fine.end();
  check(await until(async () => (await rows()) === `${TAG}-old MIDI 1.0`), 'unplugging a controller removes it');
  old.got.length = 0;
  old.say('b', ASK);
  check(await until(() => old.got.includes(DONE)), 'the other one goes on');
} catch (e) {
  check(false, 'no crash', e.stack);
}
clearTimeout(guard);
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
await end(bad ? 1 : 0);
