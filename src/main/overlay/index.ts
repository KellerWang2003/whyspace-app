import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  powerMonitor,
  type Tray
} from 'electron'
import type {
  OverlayAlert,
  OverlayClash,
  OverlayMode,
  OverlayState,
  OverlayStatus,
  OverlayView
} from '../../preload/overlay'
import { notifyClash } from './notify'
import { overlaySettings, saveOverlaySettings } from './settings'
import { createTray, showStatus } from './tray'
import {
  FIRST_SIZE,
  createOverlayWindow,
  dragPill,
  draggingPill,
  panelBesidePill,
  panelUnderTray,
  pillBounds,
  type Size
} from './window'

// The overlay over other apps, in the person's choice of Settings › Overlay:
// - Floating: a pill on the screen's edge. A click opens the panel in its place; Esc, the X or a click
//   elsewhere folds it. A clash opens the panel by itself.
// - Menu bar: the Whyspace mark and its count in the menu bar. A click drops the panel under it, and a click
//   elsewhere closes it. A clash sends a notification that opens Whyspace on it.
// - Off: nothing shows. A clash still sends a notification.
// ⌘⇧Y opens and closes the panel from any app, and the Dock icon's menu has "Open overlay", since the menu bar
// can hide its mark. Signed out, both open Whyspace to sign in.
//
// The overlay window (window.ts) loads in every mode, hidden when nothing shows: it keeps the count and finds
// the clashes (screens/overlay-window.tsx). This file decides what it shows and where.

const SHORTCUT = 'CommandOrControl+Shift+Y'

type Options = {
  // Brings Whyspace's own window forward, on a page when given one.
  showApp: (path?: string) => void
  mainWindow: () => BrowserWindow | null
  load: (win: BrowserWindow, path: string) => void
}

export function setupOverlay({ showApp, mainWindow, load }: Options): void {
  const win = createOverlayWindow(load)
  let view: OverlayView = 'hidden'
  let status: OverlayStatus = { signedIn: false, count: 0, clash: false }
  let shortcut = false
  let tray: Tray | null = null
  const sizes: Record<'pill' | 'panel', Size> = { ...FIRST_SIZE }
  // Where the open panel's top sits while it stays open (Floating), once the page has sent its real size.
  let panelTop: number | null = null
  let panelSized = false
  // When a click elsewhere last closed the menu bar panel: a click on the mark that did it shouldn't open it.
  let closedAt = 0

  const mode = (): OverlayMode => overlaySettings().mode
  const state = (): OverlayState => ({
    mode: mode(),
    view,
    shortcut,
    side: overlaySettings().side
  })
  // Every window follows: the overlay window draws the view, Settings shows the mode.
  const tell = (): void => {
    const now = state()
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('overlay:state', now)
  }

  // Shows the pill, the panel or nothing. `focus` lets the panel take typing and Esc; the pill, and a panel
  // that opens by itself, show without taking anything from the app in front.
  function show(next: OverlayView, focus = false): void {
    if (win.isDestroyed()) return
    view = next
    if (next === 'hidden') {
      win.hide()
      tell()
      return
    }
    // While it's being dragged, the pill stays under the pointer.
    if (next === 'pill') {
      if (!draggingPill()) win.setBounds(pillBounds(sizes.pill))
    } else if (mode() === 'menubar')
      win.setBounds(panelUnderTray(sizes.panel, tray?.getBounds() ?? null))
    else {
      const bounds = panelBesidePill(sizes.panel, panelTop)
      panelTop = bounds.y
      win.setBounds(bounds)
    }
    if (focus) {
      win.show()
      win.focus()
    } else if (!win.isVisible()) win.showInactive()
    if (process.platform === 'darwin')
      setTimeout(() => !win.isDestroyed() && win.invalidateShadow(), 50)
    tell()
  }

  // What shows when the panel isn't open: the pill when Floating and someone is signed in, else nothing.
  const atRest = (): OverlayView => (mode() === 'floating' && status.signedIn ? 'pill' : 'hidden')

  function open(): void {
    if (mode() === 'off') return
    if (!status.signedIn) return showApp()
    panelTop = null
    panelSized = false
    show('panel', true)
  }

  function fold(): void {
    if (view !== 'panel') return
    // Handing the keyboard back to the app in front: a window that has it lets go as it hides.
    if (win.isFocused() && atRest() === 'pill') win.hide()
    show(atRest())
  }

  const toggle = (): void => (view === 'panel' ? fold() : open())

  // Closing it (⌘W while the panel has the keyboard) only folds it. Quitting closes it.
  let quitting = false
  app.on('before-quit', () => {
    quitting = true
  })
  win.on('close', (e) => {
    if (quitting) return
    e.preventDefault()
    fold()
  })

  // A click elsewhere folds the panel.
  win.on('blur', () => {
    if (view !== 'panel') return
    closedAt = Date.now()
    show(atRest())
  })

  function setShortcut(on: boolean): void {
    if (shortcut) globalShortcut.unregister(SHORTCUT)
    shortcut = on ? globalShortcut.register(SHORTCUT, toggle) : false
  }

  function setTray(on: boolean): void {
    if (!on) {
      tray?.destroy()
      tray = null
      return
    }
    if (tray) return
    tray = createTray(() => {
      if (!status.signedIn) return showApp()
      if (view === 'panel') return show('hidden')
      if (Date.now() - closedAt < 300) return
      open()
    })
    showStatus(tray, status)
  }

  // The Dock icon's menu, on a Mac: a way to the overlay when the menu bar hides its mark.
  function setDockMenu(on: boolean): void {
    app.dock?.setMenu(Menu.buildFromTemplate(on ? [{ label: 'Open overlay', click: open }] : []))
  }

  // Switches modes right away, without a restart.
  function applyMode(): void {
    const m = mode()
    setTray(m === 'menubar')
    setShortcut(m !== 'off')
    setDockMenu(m !== 'off')
    show(view === 'panel' && m === 'floating' && status.signedIn ? 'panel' : atRest())
  }

  // Calls only the overlay window makes.
  const fromOverlay = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean =>
    !win.isDestroyed() && e.sender === win.webContents

  ipcMain.handle('overlay:state', () => state())
  ipcMain.handle('overlay:set-mode', (_, next: OverlayMode) => {
    if (!['floating', 'menubar', 'off'].includes(next) || next === mode()) return
    saveOverlaySettings({ mode: next })
    applyMode()
  })
  ipcMain.on('overlay:open', (e) => fromOverlay(e) && open())
  ipcMain.on('overlay:fold', (e) => fromOverlay(e) && fold())
  ipcMain.on('overlay:size', (e, which: 'pill' | 'panel', width: number, height: number) => {
    if (!fromOverlay(e) || !(which in sizes) || !(width > 0 && height > 0)) return
    const size = { width: Math.ceil(width), height: Math.ceil(height) }
    // The panel's first real size since it opened centers it on the pill. After that its top stays put.
    const first = which === 'panel' && view === 'panel' && !panelSized
    if (first) {
      panelSized = true
      panelTop = null
    }
    if (!first && size.width === sizes[which].width && size.height === sizes[which].height) return
    sizes[which] = size
    if (view === which) show(view)
  })
  ipcMain.on('overlay:drag', (e, phase: 'start' | 'move' | 'end') => {
    if (fromOverlay(e) && view === 'pill') dragPill(win, phase, sizes.pill)
  })
  ipcMain.on('overlay:status', (e, next: OverlayStatus) => {
    if (!fromOverlay(e)) return
    status = next
    if (tray) showStatus(tray, status)
    // Signing in shows the pill; signing out takes the pill and the panel away.
    if (view !== 'panel' || !status.signedIn) show(atRest())
  })
  // The clash rule. A clash you raised yourself, saving in Whyspace's window while it's in front, was said
  // there as you saved, so nothing pops up. Anyone else's always reaches you.
  ipcMain.handle('overlay:alert', (e, clash: OverlayClash): OverlayAlert => {
    if (!fromOverlay(e)) return 'none'
    if (clash.own && mainWindow()?.isFocused()) return 'none'
    if (mode() === 'floating' && status.signedIn) {
      if (view !== 'panel') {
        panelTop = null
        panelSized = false
        show('panel')
      }
      return 'panel'
    }
    return notifyClash(clash, () => showApp(clash.link)) ? 'notified' : 'none'
  })
  ipcMain.on('overlay:open-app', (e, path?: string) => {
    if (!fromOverlay(e)) return
    fold()
    showApp(typeof path === 'string' && path.startsWith('/') ? path : undefined)
  })

  // Waking up, the overlay loads again: a lot can change overnight.
  powerMonitor.on('resume', () => !win.isDestroyed() && win.webContents.send('overlay:reload'))
  app.on('will-quit', () => globalShortcut.unregisterAll())

  applyMode()
}
