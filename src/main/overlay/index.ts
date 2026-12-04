import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  powerMonitor,
  type Rectangle,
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
  foldIntoPill,
  foldIntoTray,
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
//
// It changes what shows in two steps, so nothing jumps: the page plays what shows out first while the window
// stays put (the pill fades, the panel folds back into the pill's place on its edge), then the window moves and
// resizes and the new view plays in (the panel unfolds out of the pill). A see-through window shows its last
// picture for a moment after it resizes, so it only resizes while nothing shows.

const SHORTCUT = 'CommandOrControl+Shift+Y'
// The longest the page may take to play out (the panel folding away), before the window changes anyway.
const PLAY_OUT_MS = 600
// How long the folded pill's window stays see-through after it moves from the panel's place to the pill's. A Mac
// draws a see-through window's new size before its new place, so for a frame or two the pill showed at the
// panel's top left and then jumped (Nov 24): it shows once the window has landed. The pill already faded in under
// the folding panel, and draws in the new window while it can't be seen, so this is the only gap.
const LAND_MS = 70

type Options = {
  // Brings Whyspace's own window forward, on a page when given one.
  showApp: (path?: string) => void
  mainWindow: () => BrowserWindow | null
  load: (win: BrowserWindow, path: string) => void
}

export function setupOverlay({ showApp, mainWindow, load }: Options): void {
  const win = createOverlayWindow(load)
  // What shows, and what should: they differ while it changes over (settle).
  let view: OverlayView = 'hidden'
  let want: OverlayView = 'hidden'
  // Whether the panel takes the keyboard as it opens.
  let wantFocus = false
  // While what shows plays out: the view it's on its way to, and how to go on once the page says it has.
  let next: OverlayView | undefined
  let playedOut: (() => void) | null = null
  let settling = false
  let status: OverlayStatus = { signedIn: false, count: 0, clash: false }
  let shortcut = false
  let tray: Tray | null = null
  const sizes: Record<'pill' | 'panel', Size> = { ...FIRST_SIZE }
  // Where the open panel's top sits while it stays open (Floating).
  let panelTop: number | null = null
  // When a click elsewhere last closed the menu bar panel: a click on the mark that did it shouldn't open it.
  let closedAt = 0

  const mode = (): OverlayMode => overlaySettings().mode
  // Where the open panel unfolds from and folds back into, in its own window.
  const foldRect = (): Rectangle | undefined => {
    if (view !== 'panel' || win.isDestroyed()) return undefined
    const bounds = win.getBounds()
    return mode() === 'menubar'
      ? foldIntoTray(bounds, tray?.getBounds() ?? null)
      : foldIntoPill(bounds, sizes.pill)
  }
  const state = (): OverlayState => ({
    mode: mode(),
    view,
    next,
    fold: foldRect(),
    shortcut,
    side: overlaySettings().side
  })
  // Every window follows: the overlay window draws the view, Settings shows the mode.
  const tell = (): void => {
    const now = state()
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('overlay:state', now)
  }

  // The open panel's place: beside the pill on its edge, centered on it (its top then stays put while what's in
  // it changes height), or under the menu bar mark.
  function panelBounds(): Rectangle {
    if (mode() === 'menubar') return panelUnderTray(sizes.panel, tray?.getBounds() ?? null)
    const bounds = panelBesidePill(sizes.panel, panelTop)
    panelTop = bounds.y
    return bounds
  }

  // Puts the window where `target` shows, once nothing shows.
  function place(target: OverlayView, focus: boolean): void {
    if (target === 'hidden') {
      win.hide()
      return
    }
    if (target === 'pill') {
      // Handing the keyboard back to the app in front: a window that has it lets go as it hides.
      if (win.isFocused()) win.hide()
      // While it's being dragged, the pill stays under the pointer.
      if (!draggingPill()) win.setBounds(pillBounds(sizes.pill))
    } else win.setBounds(panelBounds())
    if (focus) {
      win.show()
      win.focus()
    } else if (!win.isVisible()) win.showInactive()
  }

  // What shows takes its new size or place at once, when it isn't changing over.
  function refit(): void {
    if (settling || win.isDestroyed() || want !== view) return
    if (view === 'pill' && !draggingPill()) win.setBounds(pillBounds(sizes.pill))
    else if (view === 'panel') win.setBounds(panelBounds())
    else return
    tell()
  }

  // Shows the pill, the panel or nothing. `focus` lets the panel take typing and Esc; the pill, and a panel
  // that opens by itself, show without taking anything from the app in front.
  function show(target: OverlayView, focus = false): void {
    if (win.isDestroyed()) return
    want = target
    wantFocus = focus
    if (settling) {
      // Asked back to what still shows while it plays out: it plays in again right away.
      if (target === view) playedOut?.()
      return
    }
    if (target !== view) return void settle()
    if (target === 'panel' && focus) {
      win.show()
      win.focus()
    }
  }

  // Changes over to what should show: what shows plays out while the window stays put, then the window moves,
  // and the new view plays in. Whatever is asked for meanwhile is where it ends up.
  async function settle(): Promise<void> {
    settling = true
    try {
      while (want !== view && !win.isDestroyed()) {
        if (view !== 'hidden' && win.isVisible()) {
          next = want
          tell()
          await new Promise<void>((resolve) => {
            const timer = setTimeout(go, PLAY_OUT_MS)
            function go(): void {
              clearTimeout(timer)
              playedOut = null
              resolve()
            }
            playedOut = go
          })
          next = undefined
          if (win.isDestroyed()) return
          // Asked back while it played out: it plays in again where it is.
          if (want === view) {
            tell()
            break
          }
        }
        const target = want
        const landing = target === 'pill' && view === 'panel' && win.isVisible()
        if (landing) win.setOpacity(0)
        place(target, wantFocus)
        view = target
        tell()
        if (landing) {
          await new Promise((resolve) => setTimeout(resolve, LAND_MS))
          if (win.isDestroyed()) return
          win.setOpacity(1)
        }
      }
    } finally {
      settling = false
    }
  }

  // What shows when the panel isn't open: the pill when Floating and someone is signed in, else nothing.
  const atRest = (): OverlayView => (mode() === 'floating' && status.signedIn ? 'pill' : 'hidden')

  function open(): void {
    if (mode() === 'off') return
    if (!status.signedIn) return showApp()
    // A panel that opens again centers on the pill again.
    if (want !== 'panel') panelTop = null
    show('panel', true)
  }

  function fold(): void {
    if (want === 'panel') show(atRest())
  }

  const toggle = (): void => (want === 'panel' ? fold() : open())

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
    if (want !== 'panel') return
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
      if (want === 'panel') return show('hidden')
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
    const target = want === 'panel' && m === 'floating' && status.signedIn ? 'panel' : atRest()
    if (target === view) refit()
    show(target)
  }

  // Calls only the overlay window makes.
  const fromOverlay = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean =>
    !win.isDestroyed() && e.sender === win.webContents

  ipcMain.handle('overlay:state', () => state())
  ipcMain.handle('overlay:set-mode', (_, to: OverlayMode) => {
    if (!['floating', 'menubar', 'off'].includes(to) || to === mode()) return
    saveOverlaySettings({ mode: to })
    applyMode()
  })
  ipcMain.on('overlay:open', (e) => fromOverlay(e) && open())
  ipcMain.on('overlay:fold', (e) => fromOverlay(e) && fold())
  ipcMain.on('overlay:out', (e, to: OverlayView) => {
    if (fromOverlay(e) && to === next) playedOut?.()
  })
  // The page measures the panel before it opens (while the pill fades), so it opens centered on the pill at its
  // real size. Later sizes keep its top where it is.
  ipcMain.on('overlay:size', (e, which: 'pill' | 'panel', width: number, height: number) => {
    if (!fromOverlay(e) || !(which in sizes) || !(width > 0 && height > 0)) return
    const size = { width: Math.ceil(width), height: Math.ceil(height) }
    if (size.width === sizes[which].width && size.height === sizes[which].height) return
    sizes[which] = size
    if (view === which) refit()
    // The pill, out of sight while the panel is open, changed: the panel folds into its new size.
    else if (which === 'pill' && view === 'panel' && !next) tell()
  })
  ipcMain.on('overlay:drag', (e, phase: 'start' | 'move' | 'end') => {
    if (fromOverlay(e) && view === 'pill') dragPill(win, phase, sizes.pill)
  })
  ipcMain.on('overlay:status', (e, now: OverlayStatus) => {
    if (!fromOverlay(e)) return
    status = now
    if (tray) showStatus(tray, status)
    // Signing in shows the pill; signing out takes the pill and the panel away.
    if (want !== 'panel' || !status.signedIn) show(atRest())
  })
  // The clash rule. A clash you raised yourself, saving in Whyspace's window while it's in front, was said
  // there as you saved, so nothing pops up. Anyone else's always reaches you.
  ipcMain.handle('overlay:alert', (e, clash: OverlayClash): OverlayAlert => {
    if (!fromOverlay(e)) return 'none'
    if (clash.own && mainWindow()?.isFocused()) return 'none'
    if (mode() === 'floating' && status.signedIn) {
      if (want !== 'panel') {
        panelTop = null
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
