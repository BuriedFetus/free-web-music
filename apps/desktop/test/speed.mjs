// npm run speed -w apps/desktop -- vabeer [geode …]   (all instruments without a name)
// Is an instrument's face smooth on this computer (contract G11)? The real application in a hidden window, drawing with the
// computer's own graphics chip, plays a six-note chord. Counts the pictures a second of the page and of the face, in a small
// panel and at full size. Run it alone: anything else running makes it slower.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { application, sleep } from './app.mjs';

const PAGE = 50, FACE = 24;
const root = resolve(import.meta.dirname, '../../..');
const tmp = mkdtempSync(join(tmpdir(), 'fwm-speed-'));
const { rolldown } = await import(createRequire(join(root, 'package.json')).resolve('rolldown'));
const bundle = await rolldown({ input: join(import.meta.dirname, 'song.ts'), platform: 'node', logLevel: 'silent' });
await bundle.write({ file: join(tmp, 'song.mjs'), format: 'esm', codeSplitting: false });
const { ids, song } = await import(pathToFileURL(join(tmp, 'song.mjs')).href);
const names = process.argv.slice(2);
const wrong = names.filter((n) => !ids.includes(n));
if (wrong.length) {
  console.error(`No instrument called ${wrong.join(', ')}. There are: ${ids.join(', ')}`);
  process.exit(2);
}

let bad = 0;
for (const id of names.length ? names : ids) {
  const home = join(tmp, id);
  mkdirSync(join(home, 'data'), { recursive: true });
  writeFileSync(join(home, 'data/session.bin'), song(id));
  const { start, cut } = application(home, `fwm-speed-${process.pid}`, (what) => (bad++, console.log('FAIL', id, 'error in the page', what)), true);
  try {
    const a = await start();
    await a.call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
    const chip = await a.run(`(() => { const g = document.createElement('canvas').getContext('webgl'), e = g?.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'none'; })()`);
    if (/none|swiftshader|llvmpipe/i.test(chip)) console.log(`(no graphics chip here: ${chip}. These numbers say nothing about a real screen)`);
    // the face's pictures: frames in which something was drawn on a canvas of the instrument's panel
    await a.run(`(() => { window.__drew = false; for (const [P, k] of [...['drawImage', 'stroke', 'fill', 'fillRect'].map((k) => [CanvasRenderingContext2D.prototype, k]), [WebGLRenderingContext.prototype, 'drawArrays']]) { const f = P[k]; P[k] = function (...x) { if (!window.__drew && this.canvas.isConnected && this.canvas.closest('.fwm-pane .fwm-devwrap')) window.__drew = true; return f.apply(this, x); }; } })()`);
    await a.run(`(() => { const b = document.querySelector('.fwm-ib--sound'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); })()`);
    await sleep(1500);
    await a.run(`document.querySelector('.fwm-ib--play').click()`);
    for (const full of [false, true]) {
      if (full) await a.run(`void dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }))`);
      await sleep(1500);
      const measure = () => a.run(`new Promise((done) => { let t0, n = 0, face = 0; const f = (t) => { if (t0 === undefined) t0 = t; else { n++; if (window.__drew) face++; } window.__drew = false; if (t - t0 < 3000) requestAnimationFrame(f); else done({ page: Math.round(n / (t - t0) * 1000), face: Math.round(face / (t - t0) * 1000) }); }; requestAnimationFrame(f); })`);
      const good = (r) => r.page >= PAGE && (!r.face || r.face >= FACE); // no face pictures: it has no moving canvas
      let r = await measure();
      for (let again = 0; !good(r) && again < 2; again++) { // something else may have been busy: only a slow one stays slow
        await sleep(1500);
        const next = await measure();
        if (next.page > r.page) r = next;
      }
      const ok = good(r);
      if (!ok) bad++;
      console.log(ok ? 'PASS' : 'FAIL', id.padEnd(8), full ? 'full size  ' : 'small panel', `page ${r.page} a second`, r.face ? `· face ${r.face}` : '· no moving face');
    }
  } catch (e) {
    bad++;
    console.log('FAIL', id, e.message);
  }
  await cut();
}
rmSync(tmp, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
