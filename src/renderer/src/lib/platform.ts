// The one place for things only the desktop app can do.
// Screens call these instead of Electron, so the same screens can run in a
// browser later: a web build only needs its own version of this file.

const isDesktop = typeof window !== 'undefined' && 'electron' in window

export const platform = {
  kind: isDesktop ? ('desktop' as const) : ('web' as const),

  // Opens a link (like a file attached to a decision) in the person's browser.
  // In the desktop app, the main process sends new windows to the default browser.
  openExternal(url: string): void {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}
