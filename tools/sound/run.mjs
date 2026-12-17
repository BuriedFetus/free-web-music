// npm run sound: bundle tools/sound/render.ts (TypeScript, the studio's preset files, the manifests) with rolldown,
// then run it with Node. Output: tools/sound/out/ (FLAC clips, report.json, report.txt; git-ignored).
import { rolldown } from 'rolldown';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const bundle = await rolldown({
  input: join(here, 'render.ts'),
  platform: 'node',
  resolve: { alias: { '@fwm/engine': join(root, 'packages/engine') } },
  external: [/^node:/],
  logLevel: 'warn',
});
const file = join(here, 'out/.render.mjs');
await bundle.write({ file, format: 'esm' });
execFileSync(process.execPath, [file, root, ...process.argv.slice(2)], { stdio: 'inherit' });
