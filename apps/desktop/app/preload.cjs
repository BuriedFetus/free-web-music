// The only door between the page and the computer: a few named file actions and the MIDI helper's lines (see src/bridge.ts).
const { contextBridge, ipcRenderer } = require('electron');
const call = (name) => (...args) => ipcRenderer.invoke('fwm:' + name, ...args);
contextBridge.exposeInMainWorld('fwmApp', {
  user: ipcRenderer.sendSync('fwm:user'),
  session: {
    load: () => ipcRenderer.sendSync('fwm:loadSession'),
    setAside: () => ipcRenderer.sendSync('fwm:setSessionAside') === true,
    save: call('saveSession'),
    saveNow: (state) => void ipcRenderer.sendSync('fwm:saveSessionNow', state),
  },
  songs: { list: call('listSongs'), load: call('loadSong'), save: call('saveSong'), remove: call('removeSong') },
  presets: { list: call('listPresets'), save: call('savePreset'), remove: call('removePreset') },
  midi: {
    open: call('midiOpen'),
    write: (lines) => ipcRenderer.send('fwm:midiWrite', lines),
    close: () => ipcRenderer.send('fwm:midiClose'),
    hear: (fn) => {
      const on = (_e, lines) => fn(lines);
      ipcRenderer.on('fwm:midi', on);
      return () => void ipcRenderer.off('fwm:midi', on);
    },
  },
  fullScreen: () => ipcRenderer.send('fwm:fullScreen'),
});
