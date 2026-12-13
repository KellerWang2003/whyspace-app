import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
// The Mac icon: the tile on Apple's grid, with the margin every Dock icon has.
import macIcon from '../../resources/icon-mac.png?asset'
import { setupOverlay } from './overlay'
import { claimAppLinks, setupAppLinks, windowGone } from './app-links'
import { screensPage, setupScreens } from './screens'
import { setupUpdates } from './updates'

// Whyspace's own window. The overlay over other apps has a window of its own (./overlay).
let mainWindow: BrowserWindow | null = null

// HMR for renderer base on electron-vite cli.
// Load the remote URL for development or the local html file for production: the app's own screens, or a small
// update's (./screens).
// `path` is a page of the app (lib/router.ts), like /p/<project>/decisions/<decision>.
function load(win: BrowserWindow, path?: string): void {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'] + (path ? `#${path}` : ''))
  } else {
    win.loadFile(screensPage(), path ? { hash: path } : undefined)
  }
}

function createWindow(path?: string): void {
  // Create the browser window.
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'Whyspace',
    // The layer behind the paper sheet (--color-layer in src/renderer/src/styles/globals.css), so the
    // window never flashes white before the page draws. The main process can't read the theme: change both.
    backgroundColor: '#eef0eb',
    show: false,
    autoHideMenuBar: true,
    // On a Mac the page draws its own top bar (TitleBar in components/app/title-bar.tsx), with the
    // window's own close, minimize and zoom buttons set into it: centered on its --titlebar-h (48px) line,
    // 16px in. Windows and Linux keep their usual frame.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 16, y: 18 } }
      : {}),
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true
    }
  })
  mainWindow = win

  win.on('ready-to-show', () => {
    win.show()
  })

  // On a Mac, Whyspace keeps running with its window closed, and the overlay with it. Elsewhere, closing
  // the window quits, as before the overlay had a window of its own.
  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null
      windowGone()
    }
    if (process.platform !== 'darwin') app.quit()
  })

  // Links (like a file attached to a decision) open in the person's browser.
  // Only web links: never file:// or other schemes that could run something.
  win.webContents.setWindowOpenHandler((details) => {
    if (details.url.startsWith('https://')) shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // Your fingers lifting off the trackpad, which a page can't tell from fingers resting on it: the trackpad marks
  // the lift with a wheel event that doesn't move, and the page never gets that one. Every wheel event passes
  // through here, the lift's too, so while the page asks (a sideways swipe in the nav, lib/platform.ts) each one is
  // passed on, and the page finds the lift as the one that never reached it.
  win.webContents.on('input-event', (_, input) => {
    if (input.type === 'mouseWheel' && wheelWatchers.has(win.webContents.id)) {
      win.webContents.send('app:wheel')
    }
  })

  load(win, path)
}

// Every window again, each on the page it's on: the screens changed under them (./screens).
function reloadAll(): void {
  // Whyspace's own window listens for whyspace:// links again once its new page is up.
  windowGone()
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    load(win, URL.parse(win.webContents.getURL())?.hash.slice(1) || undefined)
  }
}

// Whether two addresses are the same page, apart from the part after #.
function samePage(a: string, b: string): boolean {
  try {
    const [one, other] = [new URL(a), new URL(b)]
    return one.origin === other.origin && one.pathname === other.pathname
  } catch {
    return false
  }
}

// The pages that asked to hear every wheel event (above).
const wheelWatchers = new Set<number>()
ipcMain.on('app:wheel-watch', (e, on: boolean) => {
  if (on) wheelWatchers.add(e.sender.id)
  else wheelWatchers.delete(e.sender.id)
})

// Brings Whyspace's window forward, from the overlay or a notification, on a page when given one. With the
// window closed, it opens on that page.
function showApp(path?: string): void {
  if (process.platform === 'darwin') app.focus({ steal: true })
  if (!mainWindow) return createWindow(path)
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
  if (path) mainWindow.webContents.send('app:navigate', path)
}

// whyspace:// links bring the browser's sign-ins back here (./app-links). Only one copy of the app runs: a
// second one hands its link to the first and quits.
const firstCopy = claimAppLinks()
if (!firstCopy) app.quit()

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  if (!firstCopy) return
  // Set app user model id for windows: the appId in electron-builder.yml
  electronApp.setAppUserModelId('app.whyspace.desktop')

  // In dev the Dock shows the Electron.app in node_modules. scripts/brand-dev-electron.mjs renames it and
  // swaps its icon; this also sets the icon while the app runs, in case that script hasn't run yet.
  // The built app takes its icon from build/icon.icns.
  if (is.dev && process.platform === 'darwin') app.dock?.setIcon(macIcon)

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // A window only ever shows Whyspace's own page. Its links move within that page (the part after #), so
  // anything that would take it to another address is stopped, and no page gets to embed another.
  app.on('web-contents-created', (_, contents) => {
    contents.on('will-navigate', (event, url) => {
      if (!samePage(url, contents.getURL())) event.preventDefault()
    })
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })

  setupScreens({ mainWindow: () => mainWindow, reloadAll })
  createWindow()
  setupOverlay({ showApp, mainWindow: () => mainWindow, load })
  setupAppLinks({ showApp: () => showApp(), mainWindow: () => mainWindow })
  setupUpdates()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    // The overlay's window is always there, so this looks for Whyspace's own.
    if (!mainWindow) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
