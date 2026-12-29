// Runs the MIDI helper (midi/, Rust: the system's own MIDI, with MIDI 2.0) and passes its lines on. No Electron in here.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

/** `program`: the helper; `args`: its options; `out(lines)`: what it says. */
export function makeMidi({ program, args = [], out }) {
  let child = null;
  let again = null;
  let falls = 0;
  const close = () => {
    clearTimeout(again);
    const c = child;
    child = null;
    c?.stdin.end(); // it ends by itself when its input closes
  };
  /** Resolves true once it has listed the devices; false when it can't run here (the page then uses Web MIDI). */
  const open = () =>
    new Promise((done) => {
      close();
      if (!existsSync(program)) return done(false);
      const c = spawn(program, args, { stdio: ['pipe', 'pipe', 'inherit'] });
      child = c;
      let rest = '';
      let ready = false;
      const late = setTimeout(() => {
        if (ready) return;
        if (child === c) close();
        done(false);
      }, 4000);
      c.stdout.setEncoding('utf8').on('data', (d) => {
        if (child !== c) return;
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        if (!lines.length) return;
        if (!ready) {
          ready = true;
          clearTimeout(late);
          done(true);
        }
        out(lines);
      });
      c.stdin.on('error', () => {}); // it stopped a moment ago
      const ended = () => {
        clearTimeout(late);
        done(false);
        if (child !== c) return; // closed on purpose, or replaced
        child = null;
        if (!ready || ++falls > 5) return;
        out(['ports []']); // lets go of held notes
        again = setTimeout(() => void open(), 500);
      };
      c.on('error', ended).on('exit', ended);
    });
  return { open, close, write: (lines) => void (typeof lines === 'string' && child?.stdin.writable && child.stdin.write(lines)) };
}
