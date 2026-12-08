import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  powerMonitor,
  screen,
  type Point,
  type Rectangle,
  type Tray
} from 'electron'
import { isQuitting } from '../quitting'
import type {
  OverlayAlert,
  OverlayClash,
  OverlayMode,
  OverlayPillShows,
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
  foldIntoTray,
  panelBesidePill,
  panelUnderTray,
  pillBounds,
  type Size
} from './window'

// The overlay over other apps, in the person's choice of Settings › Overlay:
// - Floating: a pill on the screen's edge. Resting the pointer on it opens the card beside it, centered on it
//   (Keller, Dec 6, like Granola's), and the card goes again once the pointer has left both. A click on the
//   pill, or clicking into the card, keeps it open until Esc, the X, a click elsewhere or another click on the
//   pill. A clash opens the card by itself, and it stays.
// - Menu bar: the Whyspace mark and its count in the menu bar. A click drops the panel under it, and a click
//   elsewhere closes it. A clash sends a notification that opens Whyspace on it.
// - Off: nothing shows. A clash still sends a notification.
// ⌘⇧Y opens and closes the card from any app, and the Dock icon's menu has "Open overlay", since the menu bar
// can hide its mark. Signed out, both open Whyspace to sign in.
//
// Two windows (window.ts). The card's window loads in every mode, hidden when the card is closed: it keeps the
// count, finds the clashes and works out what the pill shows (screens/overlay-window.tsx). The pill's window
// only draws the pill. No window that shows ever changes its size or place for the card to open or close: the
// card's window is placed while it's hidden, the card plays in, and it plays out before the window hides.

const SHORTCUT = 'CommandOrControl+Shift+Y'
// The longest the page may take to play the card out, or to get it ready to open, before the window goes on
// anyway.
const PLAY_OUT_MS = 600
// Hovering: how long the pointer rests on the pill before the card opens, how long after it has left both the
// pill and the card the card goes, and how often the pointer is looked at. The pointer is read here, not in the
// page: a window in the background doesn't reliably hear the pointer pass over it.
const HOVER_MS = 120
const LEAVE_MS = 300
const LOOK_MS = 50
// With no pill on the screen (Menu bar, Off, signed out) there's nothing to hover, so the pointer is left alone
// and this only checks, this often, whether the pill has come back.
const IDLE_LOOK_MS = 1000

type Options = {
  // Brings Whyspace's own window forward, on a page when given one.
  showApp: (path?: string) => void
  mainWindow: () => BrowserWindow | null
  load: (win: BrowserWindow, path: string) => void
}

const inside = (p: Point, r: Rectangle): boolean =>
  p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height

export function setupOverlay({ showApp, mainWindow, load }: Options): void {
  const win = createOverlayWindow(load, 'panel')
  const pillWin = createOverlayWindow(load, 'pill')
  // What the card's window shows, and what it should: they differ while it changes over (settle).
  let view: OverlayView = 'hidden'
  let want: OverlayView = 'hidden'
  // Whether the card takes the keyboard as it opens.
  let wantFocus = false
  // Whether the open card stays when the pointer leaves: it was clicked open, clicked into, opened by ⌘⇧Y,
  // the menu bar or a clash. A card that opened on hover goes with the pointer.
  let held = false
  // After the card closes with the pointer still on the pill, the pointer leaves the pill before hovering opens
  // it again.
  let needLeave = false
  // When the pointer came to rest on the pill, and when it left the pill and the card.
  let overSince = 0
  let awaySince = 0
  // While what shows plays out: the view it's on its way to, and how to go on once the page says it has.
  let next: OverlayView | undefined
  let playedOut: (() => void) | null = null
  let settling = false
  let status: OverlayStatus = { signedIn: false, count: 0, clash: false }
  let pillShows: OverlayPillShows | undefined
  let shortcut = false
  let tray: Tray | null = null
  const sizes: Record<'pill' | 'panel', Size> = { ...FIRST_SIZE }
  // Where the open card's top sits while it stays open (Floating).
  let panelTop: number | null = null
  // When a click elsewhere last closed the card: the click on the mark or the pill that did it shouldn't open it.
  let closedAt = 0

  const mode = (): OverlayMode => overlaySettings().mode
  const alive = (): boolean => !win.isDestroyed() && !pillWin.isDestroyed()
  // Menu bar: where the open panel drops from and folds back into, in its own window.
  const foldRect = (): Rectangle | undefined => {
    if (view !== 'panel' || mode() !== 'menubar' || win.isDestroyed()) return undefined
    return foldIntoTray(win.getBounds(), tray?.getBounds() ?? null)
  }
  const state = (): OverlayState => ({
    mode: mode(),
    view,
    next,
    fold: foldRect(),
    shortcut,
    side: overlaySettings().side,
    pill: pillShows
  })
  // Every window follows: the card's window draws the card, the pill's the pill, Settings shows the mode.
  const tell = (): void => {
    const now = state()
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('overlay:state', now)
  }

  // The pill shows when Floating and someone is signed in, on its edge where it was left.
  const pillUp = (): boolean => mode() === 'floating' && status.signedIn
  function syncPill(): void {
    if (pillWin.isDestroyed()) return
    if (!pillUp()) {
      pillWin.hide()
      return
    }
    if (!draggingPill()) pillWin.setBounds(pillBounds(sizes.pill))
    if (!pillWin.isVisible()) pillWin.showInactive()
  }

  // The open card's place: beside the pill, centered on it (its top then stays put while what's in it changes
  // height), or under the menu bar mark.
  function panelBounds(): Rectangle {
    if (mode() === 'menubar') return panelUnderTray(sizes.panel, tray?.getBounds() ?? null)
    const bounds = panelBesidePill(sizes.panel, panelTop, pillBounds(sizes.pill))
    panelTop = bounds.y
    return bounds
  }

  // Puts the card's window where `target` shows, once nothing shows in it.
  function place(target: OverlayView, focus: boolean): void {
    if (target === 'hidden') {
      win.hide()
      return
    }
    win.setBounds(panelBounds())
    if (focus) {
      win.show()
      win.focus()
    } else if (!win.isVisible()) win.showInactive()
  }

  // The open card takes its new size at once, when it isn't changing over.
  function refit(): void {
    if (settling || win.isDestroyed() || want !== view || view !== 'panel') return
    win.setBounds(panelBounds())
    tell()
  }

  // Shows the card or nothing. `focus` lets the card take typing and Esc; a card that opens on hover or by itself
  // shows without taking anything from the app in front.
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

  // Changes over to what should show. Opening, the page first gets the card ready out of sight and measures it;
  // closing, it plays the card out. Then the window is placed and shows, or hides, and the card plays in.
  // Whatever is asked for meanwhile is where it ends up.
  async function settle(): Promise<void> {
    settling = true
    try {
      while (want !== view && !win.isDestroyed()) {
        if (want === 'panel' || win.isVisible()) {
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
          // Asked back meanwhile: it stays as it is.
          if (want === view) {
            tell()
            break
          }
        }
        const target = want
        place(target, wantFocus)
        view = target
        tell()
      }
    } finally {
      settling = false
    }
  }

  // Opens the card. `hold` keeps it until it's closed; hovering opens it without.
  function open(how: { hold: boolean; focus: boolean }): void {
    if (mode() === 'off') return
    if (!status.signedIn) return showApp()
    // A card that opens again centers on the pill again.
    if (want !== 'panel') panelTop = null
    held = held || how.hold
    awaySince = 0
    show('panel', how.focus)
  }

  function fold(): void {
    if (want !== 'panel') return
    held = false
    // Closed with the pointer on the pill, it doesn't open again until the pointer has left.
    needLeave = true
    show('hidden')
  }

  const toggle = (): void => (want === 'panel' ? fold() : open({ hold: true, focus: true }))

  // A click on the pill: opens the card and keeps it, keeps one that opened on hover, or closes a kept one.
  function clickPill(): void {
    if (want === 'panel' && held) return fold()
    if (want !== 'panel' && Date.now() - closedAt < 300) return
    open({ hold: true, focus: true })
  }

  // Hovering, Floating: the pointer resting on the pill opens the card, and leaving the pill and the card closes
  // one that opened that way.
  function look(): void {
    if (!alive() || !pillUp() || !pillWin.isVisible() || draggingPill()) {
      overSince = 0
      awaySince = 0
      return
    }
    const now = Date.now()
    const pointer = screen.getCursorScreenPoint()
    const onPill = inside(pointer, pillWin.getBounds())
    const onCard = view === 'panel' && win.isVisible() && inside(pointer, win.getBounds())
    if (!onPill) needLeave = false
    if (want === 'panel') {
      overSince = 0
      if (held || onPill || onCard) {
        awaySince = 0
        return
      }
      awaySince ||= now
      if (now - awaySince >= LEAVE_MS) {
        awaySince = 0
        show('hidden')
      }
      return
    }
    awaySince = 0
    if (!onPill || needLeave) {
      overSince = 0
      return
    }
    overSince ||= now
    if (now - overSince >= HOVER_MS) {
      overSince = 0
      open({ hold: false, focus: false })
    }
  }
  // Twenty looks a second only while the pill is there to hover. Otherwise the app would wake the computer
  // that often all day for nothing.
  function watch(): void {
    look()
    const pillShows = alive() && pillUp() && pillWin.isVisible()
    setTimeout(watch, pillShows ? LOOK_MS : IDLE_LOOK_MS)
  }
  watch()

  // Closing a window (⌘W while the card has the keyboard) only closes the card. Quitting closes them.
  for (const w of [win, pillWin])
    w.on('close', (e) => {
      if (isQuitting()) return
      e.preventDefault()
      fold()
    })

  // Clicking into the card keeps it, and a click elsewhere then closes it.
  win.on('focus', () => {
    if (want === 'panel') held = true
  })
  win.on('blur', () => {
    if (want !== 'panel') return
    closedAt = Date.now()
    fold()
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
      if (want === 'panel') return fold()
      if (Date.now() - closedAt < 300) return
      open({ hold: true, focus: true })
    })
    showStatus(tray, status)
  }

  // The Dock icon's menu, on a Mac: a way to the overlay when the menu bar hides its mark.
  function setDockMenu(on: boolean): void {
    app.dock?.setMenu(
      Menu.buildFromTemplate(
        on ? [{ label: 'Open overlay', click: () => open({ hold: true, focus: true }) }] : []
      )
    )
  }

  // Switches modes right away, without a restart.
  function applyMode(): void {
    const m = mode()
    setTray(m === 'menubar')
    setShortcut(m !== 'off')
    setDockMenu(m !== 'off')
    syncPill()
    if (want === 'panel' && (m === 'off' || !status.signedIn)) fold()
    else refit()
  }

  // Calls only the overlay's windows make: the card's, or the pill's for the pill's own.
  const fromCard = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean =>
    !win.isDestroyed() && e.sender === win.webContents
  const fromPill = (e: Electron.IpcMainEvent): boolean =>
    !pillWin.isDestroyed() && e.sender === pillWin.webContents

  ipcMain.handle('overlay:state', () => state())
  ipcMain.handle('overlay:set-mode', (_, to: OverlayMode) => {
    if (!['floating', 'menubar', 'off'].includes(to) || to === mode()) return
    saveOverlaySettings({ mode: to })
    applyMode()
  })
  ipcMain.on('overlay:open', (e) => {
    if (fromPill(e)) clickPill()
    else if (fromCard(e)) open({ hold: true, focus: true })
  })
  ipcMain.on('overlay:fold', (e) => fromCard(e) && fold())
  ipcMain.on('overlay:out', (e, to: OverlayView) => {
    if (fromCard(e) && to === next) playedOut?.()
  })
  // The card's window measures the card before it opens, so it opens centered on the pill at its real size.
  // Later sizes keep its top where it is. The pill's window measures the pill.
  ipcMain.on('overlay:size', (e, which: 'pill' | 'panel', width: number, height: number) => {
    if (which === 'pill' ? !fromPill(e) : which !== 'panel' || !fromCard(e)) return
    if (!(width > 0 && height > 0)) return
    const size = { width: Math.ceil(width), height: Math.ceil(height) }
    if (size.width === sizes[which].width && size.height === sizes[which].height) return
    sizes[which] = size
    if (which === 'pill') syncPill()
    else refit()
  })
  // Dragging the pill closes the card, and it doesn't open on hover until the pointer has left the pill.
  ipcMain.on('overlay:drag', (e, phase: 'start' | 'move' | 'end') => {
    if (!fromPill(e) || !pillWin.isVisible()) return
    if (phase === 'start') {
      fold()
      overSince = 0
    }
    dragPill(pillWin, phase, sizes.pill)
    if (phase === 'end') {
      needLeave = true
      tell()
    }
  })
  ipcMain.on('overlay:status', (e, now: OverlayStatus) => {
    if (!fromCard(e)) return
    status = now
    if (tray) showStatus(tray, status)
    // Signing in shows the pill; signing out takes the pill and the card away.
    syncPill()
    if (!status.signedIn) fold()
  })
  ipcMain.on('overlay:pill', (e, shows: OverlayPillShows) => {
    if (!fromCard(e) || !shows || !Array.isArray(shows.marks)) return
    pillShows = { marks: shows.marks.slice(0, 3), count: Number(shows.count) || 0 }
    tell()
  })
  // The clash rule. A clash you raised yourself, saving in Whyspace's window while it's in front, was said
  // there as you saved, so nothing pops up. Anyone else's always reaches you.
  ipcMain.handle('overlay:alert', (e, clash: OverlayClash): OverlayAlert => {
    if (!fromCard(e)) return 'none'
    if (clash.own && mainWindow()?.isFocused()) return 'none'
    if (mode() === 'floating' && status.signedIn) {
      open({ hold: true, focus: false })
      return 'panel'
    }
    return notifyClash(clash, () => showApp(clash.link)) ? 'notified' : 'none'
  })
  ipcMain.on('overlay:open-app', (e, path?: string) => {
    if (!fromCard(e)) return
    fold()
    showApp(typeof path === 'string' && path.startsWith('/') ? path : undefined)
  })

  // Waking up, the overlay loads again: a lot can change overnight.
  powerMonitor.on('resume', () => !win.isDestroyed() && win.webContents.send('overlay:reload'))
  app.on('will-quit', () => globalShortcut.unregisterAll())

  applyMode()
}
