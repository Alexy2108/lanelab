const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('overlay', {
  state: () => ipcRenderer.invoke('state'),
  onState: (listener) => {
    ipcRenderer.on('state', (_event, state) => listener(state))
  },
  send: (command) => ipcRenderer.send('command', command),
})
