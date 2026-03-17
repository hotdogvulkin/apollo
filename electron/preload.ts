import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  fetchHorizons: (url: string) => ipcRenderer.invoke('fetch-horizons', url),
})
