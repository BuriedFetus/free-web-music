// npm run install-icon -w apps/desktop: puts free-web-music in this person's applications menu (Linux). `-- --remove` takes it out.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const here = import.meta.dirname;
const dir = join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'applications');
const file = join(dir, 'free-web-music.desktop');
if (process.argv.includes('--remove')) {
  rmSync(file, { force: true });
  console.log('Removed', file);
  process.exit(0);
}
const out = join(here, 'out');
const built = existsSync(out) ? readdirSync(out).find((d) => d.startsWith(`free-web-music-linux-${process.arch}`)) : null;
if (!built) {
  console.error('Run "npm run package -w apps/desktop" first.');
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
writeFileSync(file, `[Desktop Entry]
Type=Application
Name=free-web-music
Comment=Music studio
Exec="${join(out, built, 'free-web-music')}"
Icon=${join(here, 'app/icon.png')}
Categories=AudioVideo;Audio;Music;
StartupWMClass=free-web-music
`);
console.log('Added to the applications menu:', file);
