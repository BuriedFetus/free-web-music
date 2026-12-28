// Builds the MIDI helper (midi/, Rust) into native/. Without it (no Rust, not Linux) the application still has MIDI 1.0 through Web MIDI.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
if (process.platform !== 'linux') console.log('MIDI helper: only on Linux for now; using Web MIDI.');
else {
  let cargo = true;
  try {
    execFileSync('cargo', ['--version'], { stdio: 'ignore' });
  } catch {
    cargo = false;
    console.log('MIDI helper: Rust is not installed; using Web MIDI (MIDI 1.0).');
  }
  if (cargo) {
    execFileSync('cargo', ['build', '--release', '--quiet', '--manifest-path', join(here, 'midi/Cargo.toml')], { stdio: 'inherit' });
    mkdirSync(join(here, 'native'), { recursive: true });
    copyFileSync(join(here, 'midi/target/release/fwm-midi'), join(here, 'native/fwm-midi'));
  }
}
