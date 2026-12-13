import { app, BrowserWindow, ipcMain } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '../preload/updates'
import { markQuitting } from './quitting'
import { checkScreens, screensWaiting, switchScreens } from './screens'

// Updates to the desktop app (Keller, Dec 6). The built app looks for a new version on the newest GitHub Release of
// KellerWang2003/whyspace-site (`publish` in electron-builder.yml, which puts the address in the app), gets it in
// the background, and installs it the next time it quits, or at once from Restart in the account menu
// (components/app/account-menu.tsx). Each release needs the .zip and latest-mac.yml beside Whyspace.dmg: the zip
// is what the app downloads, and latest-mac.yml says which version is newest. `npm run dev` never looks.
//
// With no new version, it looks for a small update: new screens for the version it already is (./screens). Those only
// need Reload, which loads the windows again without quitting. A whole new version always goes first.

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000
const FIRST_CHECK_MS = 10 * 1000

let state: UpdateState = { version: app.getVersion(), status: 'none' }

function tell(next: Partial<UpdateState>): void {
  state = { ...state, ...next }
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('updates:state', state)
  }
}

// What to say when there's no whole new version: a small update that's waiting, or nothing.
function tellRest(): void {
  tell({ status: screensWaiting() ? 'ready' : 'none', next: undefined, small: screensWaiting() })
}

const versionReady = (): boolean => state.status === 'ready' && !state.small

export function setupUpdates(): void {
  ipcMain.handle('updates:state', () => state)
  ipcMain.on('updates:install', () => {
    if (state.status !== 'ready') return
    if (state.small) {
      switchScreens()
      return tellRest()
    }
    // Closing every window comes before the app says it's quitting, and the overlay's window only hides when
    // it's closed otherwise (./quitting).
    markQuitting()
    autoUpdater.quitAndInstall()
  })

  if (!app.isPackaged) return

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  // The step back to 0.x (Keller, Dec 10: still a preview). An app only takes a higher number, so 1.0.3 is a bridge:
  // it alone takes the lower 0.1.3, and every other version keeps refusing to go down.
  autoUpdater.allowDowngrade = app.getVersion() === '1.0.3'
  // Main has nowhere to show these: a failed check just tries again next time.
  autoUpdater.logger = null

  autoUpdater.on('checking-for-update', () => {
    if (state.status !== 'ready') tell({ status: 'checking' })
  })
  autoUpdater.on('update-not-available', () => {
    if (!versionReady()) tellRest()
  })
  autoUpdater.on('update-available', (info) =>
    tell({ status: 'downloading', next: info.version, small: false })
  )
  autoUpdater.on('update-downloaded', (info) =>
    tell({ status: 'ready', next: info.version, small: false })
  )
  autoUpdater.on('error', () => {
    if (!versionReady()) tellRest()
  })

  const check = async (): Promise<void> => {
    if (versionReady()) return
    await autoUpdater.checkForUpdates().catch(() => undefined)
    if (state.status === 'downloading' || versionReady()) return
    await checkScreens()
    // A whole version may have started coming in the meantime.
    if (state.status === 'none' || state.small) tellRest()
  }
  setTimeout(() => void check(), FIRST_CHECK_MS)
  setInterval(() => void check(), CHECK_EVERY_MS)
}
