import { app, BrowserWindow, ipcMain, net } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { BRIDGE } from './bridge'
import { SCREENS_KEY } from './key'
import { MAX_PACK, readNote, ScreensStore, type SignedNote } from './package'

// Small updates to the desktop app (Keller, Dec 12): the screens on their own, without a full release. The app looks
// for them where it looks for full releases, on whyspace-site, in a release of their own called `screens` that is
// never the newest one. It gets a new one in the background, checks that it was signed with Whyspace's key
// (./package.ts), and uses it the next time it opens, or at once from Reload (../updates.ts). The app keeps the
// screens it came with, and goes back to them when a small update doesn't open. `npm run dev` never looks.
// `npm run screens:publish` puts one up.

const FEED = 'https://github.com/KellerWang2003/whyspace-site/releases/download/screens/'
// How long a new one has to get as far as its page before the app goes back to its own screens.
const TRIAL_MS = 20 * 1000
const FETCH_MS = 2 * 60 * 1000

// When the code in this build was committed (electron.vite.config.ts).
declare const __SCREENS_BUILD__: number

const OWN = join(__dirname, '../renderer')

type Options = {
  mainWindow: () => BrowserWindow | null
  // Loads every window again, on the page it's on.
  reloadAll: () => void
}

let options: Options | null = null
let store: ScreensStore | null = null
// The small update's folder, or null for the app's own screens.
let folder: string | null = null
let trial: NodeJS.Timeout | undefined

// Writing to the computer can fail (a full disk). The app then carries on with the screens it has.
function attempt<T>(what: () => T, otherwise: T): T {
  try {
    return what()
  } catch (e) {
    console.error('Small update:', e)
    return otherwise
  }
}

function takeNext(): void {
  folder = attempt(() => store?.take() ?? null, null)
  clearTimeout(trial)
  if (folder && store?.onTrial) trial = setTimeout(() => goBack(false), TRIAL_MS)
}

// Back to the app's own screens. `broken`: it can't open, so it's never tried again; one that was only slow gets
// another try the next time the app opens.
function goBack(broken: boolean): void {
  clearTimeout(trial)
  if (!folder) return
  if (broken) attempt(() => store?.refuse(), undefined)
  folder = null
  options?.reloadAll()
}

const isSmallUpdate = (url: string): boolean =>
  Boolean(folder) && url.startsWith(pathToFileURL(folder as string).href + '/')

// Before the first window: chooses the screens this run starts with.
export function setupScreens(given: Options): void {
  options = given
  if (!app.isPackaged || !SCREENS_KEY) return
  store = attempt(
    () =>
      new ScreensStore(join(app.getPath('userData'), 'screens'), SCREENS_KEY, {
        build: __SCREENS_BUILD__,
        bridge: BRIDGE
      }),
    null
  )
  takeNext()
  attempt(() => store?.tidy(), undefined)

  // The page says it's up (src/renderer/src/main.tsx). Only Whyspace's own window counts while it's open: the
  // overlay's windows draw far less.
  ipcMain.on('updates:alive', (e) => {
    const win = given.mainWindow()
    if (win && e.sender !== win.webContents) return
    if (!isSmallUpdate(e.sender.getURL())) return
    clearTimeout(trial)
    attempt(() => store?.worked(), undefined)
  })
  app.on('web-contents-created', (_, contents) => {
    contents.on('did-fail-load', (_e, code, _why, url, isMainFrame) => {
      // -3 is a load that another one replaced.
      if (isMainFrame && code !== -3 && isSmallUpdate(url)) goBack(true)
    })
    contents.on('render-process-gone', (_e, { reason }) => {
      if (reason !== 'clean-exit' && reason !== 'killed' && store?.onTrial) goBack(true)
    })
  })
}

// The page every window loads.
export const screensPage = (): string => join(folder ?? OWN, 'index.html')

export const screensWaiting = (): boolean => store?.waiting ?? false

async function get(name: string, most: number): Promise<Buffer> {
  const answer = await net.fetch(FEED + name, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_MS)
  })
  if (!answer.ok || !answer.body) throw new Error(`${name}: ${answer.status}`)
  const parts: Uint8Array[] = []
  let size = 0
  for await (const part of answer.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length
    if (size > most) throw new Error(`${name} is too big`)
    parts.push(part)
  }
  return Buffer.concat(parts)
}

// Looks for a newer one and gets it. Says whether one is waiting.
export async function checkScreens(): Promise<boolean> {
  if (!store) return false
  try {
    const signed = JSON.parse((await get('screens.json', 10_000)).toString('utf8')) as SignedNote
    const note = readNote(signed, SCREENS_KEY)
    if (note && store.wants(note)) {
      const packed = await get(note.file, Math.min(note.size, MAX_PACK))
      store.keep(signed, packed)
    }
  } catch {
    // Offline, none published, or one that didn't come whole: it tries again at the next check.
  }
  return store.waiting
}

// Reload: changes to the one that's waiting, without quitting the app.
export function switchScreens(): void {
  if (!store?.waiting) return
  takeNext()
  options?.reloadAll()
}
