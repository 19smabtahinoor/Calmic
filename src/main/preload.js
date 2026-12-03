'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('calmic', {
  getInfo: () => ipcRenderer.invoke('app:info'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  setOpenAtLogin: (enabled) => ipcRenderer.invoke('app:set-open-at-login', enabled),
  requestMicAccess: () => ipcRenderer.invoke('app:request-mic-access'),
  reportState: (state) => ipcRenderer.send('audio:state', state),
  onToggle: (callback) => {
    ipcRenderer.removeAllListeners('audio:toggle');
    ipcRenderer.on('audio:toggle', () => callback());
  },
  onMute: (callback) => {
    ipcRenderer.removeAllListeners('audio:mute');
    ipcRenderer.on('audio:mute', () => callback());
  },
  driver: {
    info: () => ipcRenderer.invoke('driver:info'),
    install: () => ipcRenderer.invoke('driver:install'),
    uninstall: () => ipcRenderer.invoke('driver:uninstall'),
  },
  linux: {
    status: () => ipcRenderer.invoke('linux:virtual-mic-status'),
    create: () => ipcRenderer.invoke('linux:virtual-mic-create'),
    remove: () => ipcRenderer.invoke('linux:virtual-mic-remove'),
  },
});
