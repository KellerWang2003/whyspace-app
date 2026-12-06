import { app, ipcMain, type BrowserWindow } from 'electron'
import { resolve } from 'path'

// Links back into the desktop app: whyspace://… Some things can only finish in the browser, like
// signing in to GitHub or opening a link from an account email. They come back to the web app,
// which sees they started here and hands them over with a whyspace:// link (screens/open-in-app.tsx).
// macOS opens the app for it, and the page in the window finishes what was started
// (app/app-links.ts).
//
// Both the built app and `npm run dev` answer to whyspace://. When both are on a computer, the
// one that opened last gets the links.
export const APP_SCHEME = 'whyspace'

type Options = {
  // Brings Whyspace's window forward, opening it when it's closed.
  showApp: () => void
  mainWindow: () => BrowserWindow | null
}

// Links that came before the window could take them, like the one that opened the app.
const waiting: string[] = []
let ready = false
let options: Options | null = null

function isOurs(url: string): boolean {
  return url.startsWith(`${APP_SCHEME}://`) && url.length <= 4000
}

function deliver(url: string): void {
  if (!isOurs(url)) return
  const win = options?.mainWindow()
  if (!options || !ready || !win) {
    waiting.push(url)
    options?.showApp()
    return
  }
  options.showApp()
  win.webContents.send('app:link', url)
}

// Asks for the links before the app is ready, as macOS can send the one that opened it right away.
// Returns false when another copy of the app already runs: it gets the link, and this one quits.
export function claimAppLinks(): boolean {
  // In dev the app is Electron running our code, so it says where the code is.
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(APP_SCHEME, process.execPath, [resolve(process.argv[1])])
  } else {
    app.setAsDefaultProtocolClient(APP_SCHEME)
  }

  // On a Mac the link comes as open-url. On Windows and Linux it starts the app again with the link
  // as an argument, so the copy already running takes it (second-instance) and the new one quits.
  if (!app.requestSingleInstanceLock()) return false
  app.on('open-url', (event, url) => {
    event.preventDefault()
    deliver(url)
  })
  app.on('second-instance', (_, argv) => {
    const url = argv.find(isOurs)
    if (url) deliver(url)
    else options?.showApp()
  })
  const atStart = process.argv.find(isOurs)
  if (atStart) waiting.push(atStart)
  return true
}

export function setupAppLinks(given: Options): void {
  options = given
  // The window's page asks once it's listening, and takes what came before it. Only Whyspace's own
  // window: the overlay's window loads the same page and never takes them.
  ipcMain.handle('app:take-links', (event) => {
    const win = given.mainWindow()
    if (!win || event.sender !== win.webContents) return []
    ready = true
    return waiting.splice(0)
  })
}

// A new window has a new page, which asks again when it's listening.
export function windowGone(): void {
  ready = false
}
