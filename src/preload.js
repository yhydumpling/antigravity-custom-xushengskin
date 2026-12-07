const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcherAPI', {
  getInitialState: () => ipcRenderer.invoke('splash:getInitialState'),
  requestReveal: () => ipcRenderer.send('splash:prepareReveal'),
  notifyFinished: () => ipcRenderer.send('splash:finished'),
  onWindowMode: (cb) => {
    const handler = (_event, state) => cb(state);
    ipcRenderer.on('window:mode', handler);
    return () => ipcRenderer.removeListener('window:mode', handler);
  }
});
