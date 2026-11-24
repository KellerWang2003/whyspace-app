import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type { OverlayApi, OverlayState } from './overlay'

// Listens to one message from the main process, and gives back the way to stop.
function hear<T>(channel: string, listener: (value: T) => void): () => void {
  const on = (_: IpcRendererEvent, value: T): void => listener(value)
  ipcRenderer.on(channel, on)
  return () => {
    ipcRenderer.removeListener(channel, on)
  }
}

// The overlay over other apps (src/main/overlay/). The screens reach it through lib/platform.ts.
const overlay: OverlayApi = {
  state: () => ipcRenderer.invoke('overlay:state'),
  setMode: (mode) => ipcRenderer.invoke('overlay:set-mode', mode),
  onState: (listener) => hear<OverlayState>('overlay:state', listener),
  open: () => ipcRenderer.send('overlay:open'),
  fold: () => ipcRenderer.send('overlay:fold'),
  out: (next) => ipcRenderer.send('overlay:out', next),
  size: (view, width, height) => ipcRenderer.send('overlay:size', view, width, height),
  drag: (phase) => ipcRenderer.send('overlay:drag', phase),
  status: (status) => ipcRenderer.send('overlay:status', status),
  alert: (clash) => ipcRenderer.invoke('overlay:alert', clash),
  openApp: (path) => ipcRenderer.send('overlay:open-app', path),
  onReload: (listener) => hear<void>('overlay:reload', listener),
  onNavigate: (listener) => hear<string>('app:navigate', listener)
}

// Custom APIs for renderer
const api = { overlay }

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
