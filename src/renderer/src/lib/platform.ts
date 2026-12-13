import type { OverlayApi } from '../../../preload/overlay'
import type { UpdatesApi, UpdateState } from '../../../preload/updates'

// The one place for things only the desktop app can do. Screens call these
// instead of Electron, so the same screens run in the desktop app and in the web
// app (app.whyspace.app, built with `npm run build:web`). Each one works on both:
// when something new can only happen on the desktop (the overlay, desktop
// notifications), it goes here with what the web app does instead.

const isDesktop = typeof window !== 'undefined' && 'api' in window
const isMac = isDesktop && window.api.platform === 'darwin'

// The web app has no overlay: everything here does nothing, so the screens that use it still run there.
const NO_OVERLAY: OverlayApi = {
  state: async () => ({ mode: 'off', view: 'hidden', shortcut: false, side: 'right' }),
  setMode: async () => undefined,
  onState: () => () => undefined,
  open: () => undefined,
  fold: () => undefined,
  out: () => undefined,
  size: () => undefined,
  drag: () => undefined,
  status: () => undefined,
  pill: () => undefined,
  alert: async () => 'none',
  openApp: () => undefined,
  onReload: () => () => undefined,
  onNavigate: () => () => undefined
}

// The web app is always the newest version: it has no updates, so nothing about them shows there.
const NO_UPDATES: UpdatesApi = {
  state: async () => ({ version: '', status: 'none' }),
  onState: () => () => undefined,
  install: () => undefined,
  alive: () => undefined
}

export const platform = {
  kind: isDesktop ? ('desktop' as const) : ('web' as const),

  // The desktop app on a Mac has no title bar of its own: the page draws one (components/app/title-bar.tsx)
  // and the window's buttons sit in it. The web app and other systems keep their own.
  titleBar: isMac,

  // The overlay over other apps (src/main/overlay/, screens/overlay-window.tsx): only the desktop app has one.
  // Its shortcut reads the way the computer writes it.
  overlay: isDesktop ? window.api.overlay : NO_OVERLAY,
  hasOverlay: isDesktop,
  // This page is the overlay's own window, which loads the app at #/overlay-window. Read once, as it opens.
  isOverlayWindow: isDesktop && window.location.hash.startsWith('#/overlay-window'),
  overlayShortcut: isMac ? ['⌘', '⇧', 'Y'] : ['Ctrl', 'Shift', 'Y'],

  // Hears your fingers lift off the trackpad, which a web page can't (src/main/index.ts): while watching, it hears
  // every wheel event the window gets, the lift's too, which never reaches the page. The web app hears nothing.
  // A desktop app still running an older preload has no wheel hook until it restarts.
  hearsWheel: isDesktop && Boolean(window.api?.wheel),
  watchWheel(on: boolean): void {
    if (isDesktop) window.api?.wheel?.watch(on)
  },
  onWheel(listener: () => void): () => void {
    return (isDesktop && window.api?.wheel?.onEvent(listener)) || (() => undefined)
  },

  // Updates to the desktop app (src/main/updates.ts): the version running, and a new one once it's downloaded and
  // waiting for a restart. A desktop app still running an older preload has no updates until it restarts.
  updates: (isDesktop && window.api?.updates) || NO_UPDATES,
  hasUpdates: isDesktop && Boolean(window.api?.updates),

  // whyspace:// links that bring something finished in the browser back to the desktop app, like signing in to
  // GitHub (src/main/app-links.ts, app/app-links.ts): the ones that came before the page listened, then each
  // new one. A desktop app still running an older main process gets none until it restarts, and the web app
  // never does.
  onAppLink(listener: (url: string) => void): () => void {
    const links = isDesktop ? window.api?.links : undefined
    if (!links) return () => undefined
    let live = true
    const stop = links.onLink(listener)
    void links.take().then((urls) => {
      if (live) urls.forEach(listener)
    })
    return () => {
      live = false
      stop()
    }
  },

  // Opens a link (like a file attached to a decision) in the person's browser.
  // In the desktop app, the main process sends new windows to the default browser.
  // On the web, it opens in a new tab.
  openExternal(url: string): void {
    window.open(url, '_blank', 'noopener,noreferrer')
  },

  // The same for a link that takes a moment to get, like a signed link to a file.
  // Browsers only let a page open a tab right after a click, so on the web the tab
  // opens first and the link follows. If getting the link fails, the tab closes.
  async openExternalSoon(link: Promise<string>): Promise<void> {
    if (isDesktop) return platform.openExternal(await link)
    const tab = window.open('', '_blank')
    try {
      const url = await link
      if (!tab) return platform.openExternal(url)
      tab.opener = null
      tab.location.href = url
    } catch (e) {
      tab?.close()
      throw e
    }
  }
}

export type { UpdateState }
