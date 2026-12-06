import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type { OverlayApi, OverlayState } from './overlay'
import type { UpdatesApi, UpdateState } from './updates'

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
  pill: (shows) => ipcRenderer.send('overlay:pill', shows),
  alert: (clash) => ipcRenderer.invoke('overlay:alert', clash),
  openApp: (path) => ipcRenderer.send('overlay:open-app', path),
  onReload: (listener) => hear<void>('overlay:reload', listener),
  onNavigate: (listener) => hear<string>('app:navigate', listener)
}

// Every wheel event the window gets, while the page asks for them (src/main/index.ts, lib/platform.ts).
const wheel = {
  watch: (on: boolean) => ipcRenderer.send('app:wheel-watch', on),
  onEvent: (listener: () => void) => hear<void>('app:wheel', listener)
}

// whyspace:// links, like a sign-in finished in the browser (src/main/app-links.ts, app/app-links.ts).
// take() hands over the ones that came before the page listened, like the one that opened the app.
const links = {
  take: (): Promise<string[]> => ipcRenderer.invoke('app:take-links'),
  onLink: (listener: (url: string) => void) => hear<string>('app:link', listener)
}

// Updates to the app (src/main/updates.ts): the version running, and a new one once it's ready.
const updates: UpdatesApi = {
  state: () => ipcRenderer.invoke('updates:state'),
  onState: (listener) => hear<UpdateState>('updates:state', listener),
  install: () => ipcRenderer.send('updates:install')
}

// Custom APIs for renderer
const api = { overlay, wheel, links, updates }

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
