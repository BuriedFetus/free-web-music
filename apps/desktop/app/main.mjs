// free-web-music as an application (Electron): one window with the studio in it, offline, songs as files.
//   --fullscreen        start full screen (F11 switches)
//   --home=<folder>     keep everything in this folder (a USB stick, a test)
//   --midi-test=<name>  only sees MIDI devices whose name starts with <name>, and is called <name>-app itself (tests: never the real devices)
import { app, BrowserWindow, ipcMain, Menu, net, protocol, session, shell } from 'electron';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve, sep } from 'node:path';
import { makeFiles } from './files.mjs';
import { makeMidi } from './midi.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '../dist');
const ORIGIN = 'app://studio';
const flag = (name) => app.commandLine.getSwitchValue(name);

if (flag('home')) app.setPath('userData', resolve(flag('home'), 'data'));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // sound needs no first click here
app.commandLine.appendSwitch('disable-renderer-backgrounding'); // music goes on behind another window
// A real origin (not file://): the engine's worklet and shared memory need a secure, isolated page.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win = null;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(open);
  app.on('window-all-closed', () => app.quit());
}

function open() {
  const files = makeFiles({
    songsDir: flag('home') ? resolve(flag('home'), 'songs') : join(app.getPath('music'), 'free-web-music'),
    dataDir: app.getPath('userData'),
    remove: (f) => shell.trashItem(f),
  });
  const ours = (e) => e.senderFrame?.url.startsWith(ORIGIN + '/');
  const sync = (name, fn, failed = null) =>
    ipcMain.on('fwm:' + name, (e, ...a) => {
      try {
        e.returnValue = ours(e) ? fn(...a) : null;
      } catch (err) {
        console.error(name, err);
        e.returnValue = failed;
      }
    });
  sync('user', files.user, { id: 'me', name: 'Me' });
  sync('loadSession', files.loadSession, 'unreadable');
  sync('setSessionAside', files.setSessionAside);
  sync('saveSessionNow', (s) => (files.saveSession(s), true));
  for (const name of ['saveSession', 'listSongs', 'loadSong', 'saveSong', 'removeSong', 'listPresets', 'savePreset', 'removePreset'])
    ipcMain.handle('fwm:' + name, (e, ...a) => {
      if (!ours(e)) throw new Error('Not allowed');
      return files[name](...a);
    });
  ipcMain.on('fwm:fullScreen', (e) => ours(e) && win?.setFullScreen(!win.isFullScreen()));

  const test = flag('midi-test');
  const midi = makeMidi({
    program: app.isPackaged ? join(process.resourcesPath, 'fwm-midi') : resolve(here, '../native/fwm-midi'),
    args: test ? [`--name=${test}-app`, `--only=${test}`] : ['--name=free-web-music'],
    out: (lines) => win?.webContents.send('fwm:midi', lines),
  });
  ipcMain.handle('fwm:midiOpen', (e) => ours(e) && midi.open());
  ipcMain.on('fwm:midiWrite', (e, lines) => ours(e) && midi.write(lines));
  ipcMain.on('fwm:midiClose', (e) => ours(e) && midi.close());
  app.on('will-quit', midi.close);

  protocol.handle('app', async (req) => {
    const url = new URL(req.url);
    const file = resolve(dist, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (url.host !== 'studio' || !file.startsWith(dist + sep) || !existsSync(file)) return new Response('Not found', { status: 404 });
    const r = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(r.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    if (file.endsWith('.wasm')) headers.set('Content-Type', 'application/wasm');
    return new Response(r.body, { status: r.status, headers });
  });

  // MIDI and the microphone (Geode's tape) for our own page; nothing else.
  const allowed = new Set(['midi', 'midiSysex', 'media', 'fullscreen', 'clipboard-sanitized-write']);
  const s = session.defaultSession;
  s.setPermissionRequestHandler((wc, permission, done) => done(allowed.has(permission) && wc.getURL().startsWith(ORIGIN + '/')));
  s.setPermissionCheckHandler((_wc, permission, origin) => allowed.has(permission) && origin.replace(/\/$/, '') === ORIGIN);

  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 800, minHeight: 480, backgroundColor: '#14171c', show: false, title: 'free-web-music',
    fullscreen: app.commandLine.hasSwitch('fullscreen'), icon: join(here, 'icon.png'),
    webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => (win = null));
  const web = win.webContents;
  web.setWindowOpenHandler(({ url }) => {
    if (/^https:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  web.on('will-navigate', (e) => {
    if (!e.url.startsWith(ORIGIN + '/')) e.preventDefault();
  });
  web.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.key === 'F11') win.setFullScreen(!win.isFullScreen());
    else if (k.control && k.key.toLowerCase() === 'q') app.quit();
    else return;
    e.preventDefault();
  });
  // The page crashed: open it again; the song is on disk.
  let crashed = 0;
  web.on('render-process-gone', (_e, d) => {
    console.error('The studio stopped:', d.reason);
    if (d.reason === 'clean-exit' || !win) return;
    midi.close();
    if (++crashed === 2) files.setSessionAside(); // twice: maybe it is the open song. Start a new one
    if (crashed < 4) web.reload();
  });
  void win.loadURL(ORIGIN + '/');
}
