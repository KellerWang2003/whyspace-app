import { useEffect, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  DriveNotConnected,
  archiveArtifact,
  checkDrive,
  disconnectDrive,
  drivePickCode,
  drivePickResult,
  errorText,
  myDrive,
  startDrive,
  type DriveLink
} from '@/lib/data'
import { DRIVE_CHANNEL, type DriveSaid } from '@/lib/drive-return'
import { platform } from '@/lib/platform'
import { navigate } from '@/lib/router'
import { ARTIFACTS, PROJECTS, change, loadWorkspace, threadById } from '@/lib/workspace'
import { toastUndo } from './undo'

// Google Drive in Whyspace (Keller, Dec 8 and 11): your Google Drive connection, adding files from Google's own picker,
// and asking Drive about a project's files when you open it.
//
// Google's picker runs on its own page, app.whyspace.app/drive-pick (screens/drive-pick.tsx), with a one-time code
// for this one pick. The web app opens it in a small window, which says when it's done (a BroadcastChannel, since
// both are app.whyspace.app); the desktop app opens it in the browser and waits, and the page hands the code back
// with a whyspace://drive-picked link (app/app-links.ts). Either way the app then asks what the pick did, shows the
// files on their shelf (Reading, until Whyspace has read their words) and says so in a toast with Undo.

let link: DriveLink | null = null
let loaded = false
let version = 0
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

const bump = (): void => {
  version += 1
  listeners.forEach((l) => l())
}

export function reloadDrive(): Promise<void> {
  loading ??= myDrive()
    .then((l) => {
      link = l
      loaded = true
      bump()
    })
    .catch((e) => {
      // Before the database has Drive, or offline: not connected.
      console.warn('Google Drive did not load', e)
      loaded = true
      bump()
    })
    .finally(() => {
      loading = null
    })
  return loading
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  if (!loaded) void reloadDrive()
  return () => listeners.delete(l)
}

/** Your Google Drive connection. Redraws when it changes. */
export function useDrive(): { link: DriveLink | null; loaded: boolean } {
  useSyncExternalStore(subscribe, () => version)
  return { link, loaded }
}

/** Whether you can pick files from Drive right now. */
export const driveReady = (): boolean => !!link && !link.broken

/** Forgets the last person's Drive, for whoever signs in next. */
export function resetDrive(): void {
  link = null
  loaded = false
  looked.clear()
  bump()
}

// Connecting -------------------------------------------------------------------------------------

// Off to Google to choose an account and allow Whyspace. The web app goes in the same tab and comes back to
// app.whyspace.app/drive; the desktop app opens the browser and waits, and the browser hands it back when it's done
// (app/app-links.ts). Says whether the desktop app is now waiting.
export async function goToDrive(back: string): Promise<boolean> {
  const url = await startDrive(platform.kind === 'web' ? back : 'desktop')
  if (platform.kind === 'web') {
    window.location.assign(url)
    return false
  }
  platform.openExternal(url)
  return true
}

export async function disconnectDriveNow(): Promise<void> {
  try {
    await disconnectDrive()
    toast('Google Drive disconnected')
  } catch (e) {
    toast.error(errorText(e))
  }
  await reloadDrive()
}

// What Google's answer means, the same on the page Google comes back to and in the desktop app.
export function describeDrive(result: string): {
  title: string
  text: string | null
  done: boolean
} {
  switch (result) {
    case 'connected':
      return { title: 'Google Drive is connected', text: null, done: true }
    case 'no_drive':
      return {
        title: 'Google Drive wasn’t connected',
        text: 'Tick “See, edit, create and delete only the specific Google Drive files you use with this app” on Google’s page, then try again.',
        done: false
      }
    case 'wrong':
      return {
        title: 'This was started from another account',
        text: 'Sign in as the person who pressed Connect, or start again from here.',
        done: false
      }
    default:
      return { title: 'That took too long', text: null, done: false }
  }
}

// When Drive last finished connecting here, so Settings › Connectors doesn't say it twice.
let finishedAt = 0
export const noteDriveFinished = (): void => {
  finishedAt = Date.now()
}
export const driveJustFinished = (): boolean => Date.now() - finishedAt < 15_000

// Picking ----------------------------------------------------------------------------------------

// A pick that's open: where its files go, and what was in the project before, so Undo only takes away what it added.
type Open = {
  projectId: string
  place: string
  before: Set<string>
  purpose: 'add' | 'select'
  // A select-once pick: what to do once it's done (try the change again).
  then?: (picked: boolean) => void
}
const open = new Map<string, Open>()
const listening = new Set<() => void>()

// The desktop app's "Pick your files in the browser" dialog listens here, to close when the pick is done.
export type DriveWaiting = { code: string; purpose: 'add' | 'select' }
export function useDriveWaiting(): DriveWaiting | null {
  useSyncExternalStore(subscribe, () => version)
  return waiting
}
let waiting: DriveWaiting | null = null
const setWaiting = (w: DriveWaiting | null): void => {
  waiting = w
  bump()
}
/** Cancel on the desktop app's dialog: the pick stays open in the browser, but nothing waits for it here. */
export function stopWaiting(): void {
  if (!waiting) return
  const pick = open.get(waiting.code)
  open.delete(waiting.code)
  setWaiting(null)
  pick?.then?.(false)
}

const pickerUrl = (code: string, desktop: boolean, fallback: string): string =>
  // The web app opens its own address, so a preview link picks on its own preview. The desktop app opens the web app.
  desktop
    ? `${fallback}&from=desktop`
    : `${window.location.origin}/drive-pick#code=${code}&from=web`

function listen(): void {
  if (listening.size || typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(DRIVE_CHANNEL)
  channel.onmessage = (e: MessageEvent<DriveSaid>) => {
    const said = e.data
    if (!said || typeof said.code !== 'string') return
    void pickDone(said.code, said.kind === 'cancelled')
  }
  listening.add(() => channel.close())
}

/**
 * Add from Google Drive: Google's picker for this project's thread (or the project itself). In the web app it opens a
 * small window at once (a browser only lets a page open one right after a click), then the picker in it.
 */
export async function addFromDrive(projectId: string, part: string): Promise<void> {
  const desktop = platform.kind === 'desktop'
  const popup = desktop
    ? null
    : window.open('', 'whyspace-drive-pick', 'popup,width=1080,height=720')
  if (!desktop && !popup) {
    toast.error('Allow pop-ups for Whyspace to pick files from Google Drive.')
    return
  }
  try {
    const pick = await drivePickCode({ projectId, threadId: part || null })
    const project = PROJECTS.find((p) => p.id === projectId)
    open.set(pick.code, {
      projectId,
      place: (part && threadById(part)?.name) || project?.name || 'the project',
      before: new Set(ARTIFACTS.filter((a) => a.project === projectId).map((a) => a.id)),
      purpose: 'add'
    })
    const url = pickerUrl(pick.code, desktop, pick.url)
    if (desktop) {
      setWaiting({ code: pick.code, purpose: 'add' })
      platform.openExternal(url)
    } else {
      listen()
      popup!.location.href = url
    }
  } catch (e) {
    popup?.close()
    notConnected(e)
  }
}

/**
 * Select it once in Google (Keller, Dec 11): Google opens a file to Whyspace for someone only once they picked it
 * themselves, so a teammate's file is selected once, in Google's picker with only that file in it. Then `then` runs:
 * picked, the change is tried again.
 */
export async function selectOnce(input: {
  projectId: string
  artifactId: string
  changeId?: string
  then: (picked: boolean) => void
}): Promise<void> {
  const desktop = platform.kind === 'desktop'
  const popup = desktop
    ? null
    : window.open('', 'whyspace-drive-pick', 'popup,width=1080,height=720')
  if (!desktop && !popup) {
    toast.error('Allow pop-ups for Whyspace to select the file in Google Drive.')
    return
  }
  try {
    const pick = await drivePickCode({
      projectId: input.projectId,
      purpose: 'select',
      artifactId: input.artifactId,
      changeId: input.changeId ?? null
    })
    open.set(pick.code, {
      projectId: input.projectId,
      place: '',
      before: new Set(),
      purpose: 'select',
      then: input.then
    })
    const url = pickerUrl(pick.code, desktop, pick.url)
    if (desktop) {
      setWaiting({ code: pick.code, purpose: 'select' })
      platform.openExternal(url)
    } else {
      listen()
      popup!.location.href = url
    }
  } catch (e) {
    popup?.close()
    notConnected(e)
    input.then(false)
  }
}

function notConnected(e: unknown): void {
  if (e instanceof DriveNotConnected) {
    toast(e.message, {
      action: { label: 'Settings', onClick: () => navigate('/settings/connectors') }
    })
    return
  }
  toast.error(errorText(e))
}

const files = (n: number): string => (n === 1 ? '1 file' : `${n} files`)

/** The picker's page is done (or was closed): what it did, on the shelf and in a toast. */
export async function pickDone(code: string, cancelled = false): Promise<void> {
  const pick = open.get(code)
  if (waiting?.code === code) setWaiting(null)
  if (!pick) return
  open.delete(code)
  if (pick.purpose === 'select') {
    pick.then?.(!cancelled)
    return
  }
  if (cancelled) return
  try {
    const result = await drivePickResult(code)
    if (!result.done) return
    const added = result.added ?? []
    const fresh = added.filter((id) => !pick.before.has(id))
    const again = added.length - fresh.length
    await loadWorkspace()
    if (fresh.length) {
      toastUndo(`Added ${files(fresh.length)} to ${pick.place}`, () => {
        void change(async () => {
          for (const id of fresh) await archiveArtifact(id)
        })
      })
      if (again) toast(`${files(again)} ${again === 1 ? 'was' : 'were'} already here.`)
    } else if (again)
      toast(again === 1 ? 'That file is already here.' : 'Those files are already here.')
    // Read their words now, so they don't stay Reading.
    void lookAtDrive(pick.projectId, undefined, true)
  } catch (e) {
    toast.error(errorText(e))
  }
}

// Looking at a project's files ------------------------------------------------------------------------

// When this app last asked about each project (and each file), so opening and closing pages doesn't keep asking. The
// drive function asks Drive about each file at most every five minutes too, whoever asks.
const AGAIN_MS = 5 * 60_000
const looked = new Map<string, number>()

/**
 * Asks Drive about a project's files, or one file: changed ones are read again and deleted ones marked. Loads the
 * workspace again only when something changed.
 */
export async function lookAtDrive(
  projectId: string,
  artifactId?: string,
  now = false
): Promise<void> {
  const key = artifactId ? `${projectId}/${artifactId}` : projectId
  const has = ARTIFACTS.some(
    (a) => a.project === projectId && a.drive && (!artifactId || a.id === artifactId)
  )
  if (!has || document.visibilityState !== 'visible') return
  if (!now && Date.now() - (looked.get(key) ?? 0) < AGAIN_MS) return
  looked.set(key, Date.now())
  try {
    const found = await checkDrive(projectId, artifactId)
    if (found.read || found.gone) await loadWorkspace()
    // Some are still waiting (a look reads at most 20): ask again soon.
    if (found.looked >= 20)
      window.setTimeout(() => void lookAtDrive(projectId, undefined, true), 3000)
  } catch (e) {
    // Offline, or Drive isn't set up yet: the files keep the copy they have.
    console.warn('Asking Google Drive failed', e)
  }
}

/** Asks Drive about the files of the project the page shows, when it opens and when Whyspace comes back to the front. */
export function useDriveLooks(route: string[]): void {
  const projectId = route[0] === 'p' && route[1] ? route[1] : ''
  useEffect(() => {
    if (!projectId) return
    const look = (): void => void lookAtDrive(projectId)
    look()
    window.addEventListener('focus', look)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.removeEventListener('focus', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [projectId])
}
