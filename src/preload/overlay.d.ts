// The overlay over other apps (src/main/overlay/), as the screens reach it through window.api.overlay and
// lib/platform.ts. Types only: the main process, the preload and the screens share them.

// Settings › Overlay, on this computer. Floating: a pill on the screen's edge. Menu bar: the Whyspace mark in
// the menu bar. Off: nothing shows, though a clash still sends a notification.
export type OverlayMode = 'floating' | 'menubar' | 'off'

// What the overlay window shows: the folded pill (Floating only), the open panel, or nothing.
export type OverlayView = 'pill' | 'panel' | 'hidden'

export type OverlayState = {
  mode: OverlayMode
  view: OverlayView
  // While it changes view, the view it's changing to. The page plays what shows out first (the pill fades, the
  // panel folds away) and calls out(); only then does the window move and resize, so nothing jumps.
  next?: OverlayView
  // Where the open panel unfolds from and folds back into, in the panel's own window: the pill's place on its
  // edge when Floating, a slit under the mark in the menu bar.
  fold?: OverlayRect
  // ⌘⇧Y opens and closes the panel. False when another app already uses it.
  shortcut: boolean
  // The edge the pill sits on.
  side: 'left' | 'right'
}

// A rectangle in pixels, from the top left.
export type OverlayRect = { x: number; y: number; width: number; height: number }

// What the overlay window tells the main process after each load: whether someone is signed in, how many
// things wait, and whether one is a clash. The menu bar shows the count, or ▲ for a clash.
export type OverlayStatus = { signedIn: boolean; count: number; clash: boolean }

// A clash nobody has shown you yet.
export type OverlayClash = {
  id: string
  // What the notification says: the card's label, then the one sentence of why the two decisions clash.
  title: string
  text: string
  // Its page in the app: the decision that clashes, where it's settled.
  link: string
  // You raised it, saving a decision in Whyspace: the window you saved in already says so.
  own: boolean
}

// What the main process did about it: opened the panel (Floating), sent a notification (Menu bar or Off), or
// nothing, because it's your own clash and Whyspace's window, which said so, is in front.
export type OverlayAlert = 'panel' | 'notified' | 'none'

export type OverlayApi = {
  // Settings › Overlay, and the state every window follows.
  state(): Promise<OverlayState>
  setMode(mode: OverlayMode): Promise<void>
  onState(listener: (state: OverlayState) => void): () => void
  // The overlay window: open or fold the panel, its size, dragging the pill, what waits, and a clash.
  open(): void
  fold(): void
  // What showed has played out, on its way to `next` (OverlayState): the window can move now.
  out(next: OverlayView): void
  size(view: 'pill' | 'panel', width: number, height: number): void
  drag(phase: 'start' | 'move' | 'end'): void
  status(status: OverlayStatus): void
  alert(clash: OverlayClash): Promise<OverlayAlert>
  // Brings Whyspace's own window forward, on a page when given one.
  openApp(path?: string): void
  // Load again: the computer woke up.
  onReload(listener: () => void): () => void
  // The main window: a page to show, from a notification or the overlay.
  onNavigate(listener: (path: string) => void): () => void
}
