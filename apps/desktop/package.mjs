// npm run package -w apps/desktop: one folder with everything in it (apps/desktop/out/), for this kind of computer.
// Copy the folder anywhere and start "free-web-music"; nothing needs installing.
import { packager } from '@electron/packager';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const here = import.meta.dirname;
const pkg = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'));
const stage = mkdtempSync(join(tmpdir(), 'fwm-package-')); // only what runs: no sources, no node_modules
for (const d of ['app', 'dist']) cpSync(join(here, d), join(stage, d), { recursive: true });
const { name, productName, version, description, license, type, main } = pkg;
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: 'free-web-music', productName, version, description, license, type, main, workspace: name }));
const [out] = await packager({
  dir: stage, out: join(here, 'out'), overwrite: true, name: 'free-web-music', asar: true,
  extraResource: [join(here, 'native/fwm-midi')].filter((f) => existsSync(f)), // a program can't start from inside the asar
  electronVersion: createRequire(import.meta.url)('electron/package.json').version,
});
rmSync(stage, { recursive: true, force: true });
console.log(out);
