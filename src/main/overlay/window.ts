import { BrowserWindow, screen, shell, type Display, type Rectangle } from 'electron'
import { join } from 'path'
import { overlaySettings, saveOverlaySettings } from './settings'

// The overlay's two windows: frameless and see-through, above other apps, on every desktop and over full-screen
// apps, out of the Dock, the app switcher and Mission Control. Both load the app's page (screens/overlay-window.tsx):
// the card's window at #/overlay-window draws the open card (the panel), and the pill's at #/overlay-window/pill
// draws the folded pill (Dec 6). Two windows, so the card opens beside the pill without any window that shows
// changing its size or place: a Mac draws a see-through window's new size before its new place (Nov 24).

export type Size = { width: number; height: number }

// The space between the pill or the panel and the screen's edge, and under the menu bar. The main process
// can't read the theme, so these are pixels. The page sends its own sizes (overlay-window.tsx); these are only
// the first guesses, close to the pill's size and the panel's width (--overlay-w).
const EDGE = 8
// The gap between the pill and the card beside it.
const BESIDE = 8
const UNDER_MENU_BAR = 4
export const FIRST_SIZE: Record<'pill' | 'panel', Size> = {
  pill: { width: 48, height: 72 },
  panel: { width: 340, height: 480 }
}

const isMac = process.platform === 'darwin'

export function createOverlayWindow(
  load: (win: BrowserWindow, path: string) => void,
  which: 'pill' | 'panel'
): BrowserWindow {
  const win = new BrowserWindow({
    ...FIRST_SIZE[which],
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    // No shadow, as everywhere in Whyspace: the pill and the panel draw their own faint ring. On a see-through
    // window, macOS's shadow also traces a dark rim around them.
    hasShadow: false,
    // A click on the folded pill opens the card, even while another app is in front.
    acceptFirstMouse: true,
    // The pill never takes the keyboard: clicking or dragging it leaves typing with the app in front.
    ...(which === 'pill' ? { focusable: false } : {}),
    hiddenInMissionControl: true,
    title: which === 'pill' ? 'Whyspace overlay pill' : 'Whyspace overlay',
    // A panel on a Mac floats over full-screen apps, shows on every desktop, and takes clicks and typing
    // without bringing Whyspace's own window forward.
    ...(isMac ? { type: 'panel' } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      // It keeps counting while it's hidden.
      backgroundThrottling: false
    }
  })
  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  if (isMac) win.excludedFromShownWindowsMenu = true
  // Links open in the person's browser, as in the main window. Only web links.
  win.webContents.setWindowOpenHandler((details) => {
    if (details.url.startsWith('https://')) shell.openExternal(details.url)
    return { action: 'deny' }
  })
  load(win, which === 'pill' ? '/overlay-window/pill' : '/overlay-window')
  return win
}

const clamp = (n: number, low: number, high: number): number =>
  Math.round(Math.max(low, Math.min(n, Math.max(low, high))))

// The screen the pill was left on, else the main one.
const pillDisplay = (): Display => {
  const id = overlaySettings().display
  return screen.getAllDisplays().find((d) => d.id === id) ?? screen.getPrimaryDisplay()
}

// The folded pill: on its edge, its middle where it was left.
export function pillBounds(size: Size): Rectangle {
  const { side, y } = overlaySettings()
  const area = pillDisplay().workArea
  return {
    x: side === 'right' ? area.x + area.width - size.width - EDGE : area.x + EDGE,
    y: clamp(
      area.y + y * area.height - size.height / 2,
      area.y + EDGE,
      area.y + area.height - size.height - EDGE
    ),
    width: size.width,
    height: size.height
  }
}

// The open card, Floating: beside the pill, on its inner side with a small gap, its middle level with the
// pill's (Keller, Dec 6: "center aligned"). `top` keeps it where it opened while what's in it changes height,
// until it would run off the screen.
export function panelBesidePill(size: Size, top: number | null, pill: Rectangle): Rectangle {
  const { side } = overlaySettings()
  const area = screen.getDisplayMatching(pill).workArea
  const height = Math.min(size.height, area.height - 2 * EDGE)
  return {
    x: side === 'right' ? pill.x - BESIDE - size.width : pill.x + pill.width + BESIDE,
    y: clamp(
      top ?? pill.y + pill.height / 2 - height / 2,
      area.y + EDGE,
      area.y + area.height - height - EDGE
    ),
    width: size.width,
    height
  }
}

// Menu bar: a slit on the panel's edge nearest the mark, under it, so the panel drops from the mark and folds
// back up into it. Above it when a taskbar at the bottom puts the panel above the mark.
export function foldIntoTray(panel: Rectangle, tray: Rectangle | null): Rectangle {
  const width = FIRST_SIZE.pill.width
  const at = tray && tray.width > 0 ? tray.x + tray.width / 2 - panel.x : panel.width - width / 2
  return {
    x: clamp(at - width / 2, 0, panel.width - width),
    y: tray && tray.width > 0 && tray.y > panel.y ? panel.height : 0,
    width,
    height: 0
  }
}

// The open panel, Menu bar: under the mark, kept on its screen. A taskbar at the bottom (Windows) puts it above.
// When the menu bar hides the mark, the panel opens at the top right.
export function panelUnderTray(size: Size, tray: Rectangle | null): Rectangle {
  const at = tray && tray.width > 0 ? { x: tray.x + tray.width / 2, y: tray.y } : null
  const area = (at ? screen.getDisplayNearestPoint(at) : screen.getPrimaryDisplay()).workArea
  const height = Math.min(size.height, area.height - 2 * EDGE)
  const below = !at || at.y < area.y + area.height / 2
  return {
    x: at
      ? clamp(at.x - size.width / 2, area.x + EDGE, area.x + area.width - size.width - EDGE)
      : area.x + area.width - size.width - EDGE,
    y: below ? area.y + UNDER_MENU_BAR : area.y + area.height - height - EDGE,
    width: size.width,
    height
  }
}

// Dragging the pill: it follows the pointer, then settles on the nearer side edge of the screen it's on, and
// remembers where.
let grip: { dx: number; dy: number } | null = null
export const draggingPill = (): boolean => grip !== null

export function dragPill(win: BrowserWindow, phase: 'start' | 'move' | 'end', size: Size): void {
  const pointer = screen.getCursorScreenPoint()
  if (phase === 'start') {
    const [x, y] = win.getPosition()
    grip = { dx: pointer.x - x, dy: pointer.y - y }
    return
  }
  if (!grip) return
  if (phase === 'move') {
    win.setPosition(Math.round(pointer.x - grip.dx), Math.round(pointer.y - grip.dy))
    return
  }
  grip = null
  const b = win.getBounds()
  const middle = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  const display = screen.getDisplayNearestPoint(middle)
  const area = display.workArea
  saveOverlaySettings({
    side: middle.x < area.x + area.width / 2 ? 'left' : 'right',
    y: Math.max(0, Math.min(1, (middle.y - area.y) / area.height)),
    display: display.id
  })
  win.setBounds(pillBounds(size), isMac)
}
