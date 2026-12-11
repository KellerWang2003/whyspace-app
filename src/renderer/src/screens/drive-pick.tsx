import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Pair } from '@/components/app/tool-pair'
import { Button } from '@/components/ui/button'
import { DRIVE_CHANNEL, type DriveSaid } from '@/lib/drive-return'

// app.whyspace.app/drive-pick (Keller, Dec 8: "A: Google's own picker"): Google's picker, on a page of its own, so the
// app's page never loads Google's code. Whyspace opens it with a one-time code after the # (lib/data.ts, drivePickCode):
// in a small window from the web app, or in the browser from the desktop app. The code gives this page the person's
// Google sign-in for this one pick, and nothing else; it ends in 20 minutes or when the pick is done.
//
// Adding: Google's picker shows their Drive, files only (a folder opens, so its files can be picked together:
// Keller, Dec 8, "Pick all files inside it"). Selecting once: only the one file their Bobbin wants to change, so
// Google opens it to Whyspace for them too (Keller, Dec 11).

const URL_ = (import.meta.env.RENDERER_VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
const KEY = import.meta.env.RENDERER_VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
const SOMETHING_WRONG = 'Something went wrong. Try again.'

// The code and who opened the page, read once and taken out of the address at once.
const opened = ((): { code: string; desktop: boolean } | null => {
  const q = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const code = q.get('code')
  if (window.location.hash) history.replaceState(null, '', window.location.pathname)
  return code && /^[0-9a-f-]{36}$/i.test(code)
    ? { code, desktop: q.get('from') === 'desktop' }
    : null
})()

async function drive<T>(body: Record<string, unknown>): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${URL_}/functions/v1/drive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${KEY}` },
      body: JSON.stringify(body)
    })
  } catch {
    throw new Error('Whyspace can’t be reached. Check your connection and try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : SOMETHING_WRONG)
  return data as T
}

type Opened =
  | {
      pick: 'open'
      token: string
      key: string
      app_id: string
      purpose: 'add' | 'select'
      project: string | null
      thread: string | null
      file_id: string | null
      name: string | null
    }
  | { pick: 'expired' | 'done' | 'reconnect' }

type Added = {
  added: number
  again: number
  skipped: number
  thread: string | null
  project: string | null
}
type Granted = { result: 'granted' | 'other' | 'not_opened'; name?: string | null }

type Step =
  | { at: 'opening' }
  | { at: 'picking'; title: string; adding: boolean }
  | { at: 'saving'; title: string }
  | { at: 'added'; title: string; note: string | null }
  | { at: 'selected'; title: string }
  | { at: 'cancelled'; adding: boolean }
  | { at: 'closed'; title: string; text: string | null }

// Google's picker, as much of it as this page uses (developers.google.com/workspace/drive/picker/reference).
type PickerNS = {
  DocsView: new (viewId?: string) => DocsView
  PickerBuilder: new () => PickerBuilder
  ViewId: { DOCS: string }
  DocsViewMode: { LIST: string }
  Feature: { MULTISELECT_ENABLED: string; NAV_HIDDEN: string }
  Response: { ACTION: string; DOCUMENTS: string }
  Action: { PICKED: string; CANCEL: string }
  Document: { ID: string }
}
type DocsView = {
  setIncludeFolders(on: boolean): DocsView
  setSelectFolderEnabled(on: boolean): DocsView
  setEnableDrives(on: boolean): DocsView
  setFileIds(ids: string): DocsView
  setMode(mode: string): DocsView
}
type Picker = { setVisible(on: boolean): void; dispose(): void }
type PickerBuilder = {
  addView(view: DocsView): PickerBuilder
  enableFeature(feature: string): PickerBuilder
  setOAuthToken(token: string): PickerBuilder
  setDeveloperKey(key: string): PickerBuilder
  setAppId(id: string): PickerBuilder
  setTitle(title: string): PickerBuilder
  setMaxItems(n: number): PickerBuilder
  setCallback(cb: (data: Record<string, unknown>) => void): PickerBuilder
  build(): Picker
}
declare global {
  interface Window {
    gapi?: { load(name: string, options: { callback: () => void; onerror: () => void }): void }
    google?: { picker?: PickerNS }
  }
}

let loading: Promise<PickerNS> | null = null
function loadPicker(): Promise<PickerNS> {
  loading ??= new Promise((ok, no) => {
    const failed = (): void => no(new Error('Google’s picker didn’t load. Try again.'))
    const script = document.createElement('script')
    script.src = 'https://apis.google.com/js/api.js'
    script.async = true
    script.onerror = failed
    script.onload = () =>
      window.gapi?.load('picker', {
        callback: () => (window.google?.picker ? ok(window.google.picker) : failed()),
        onerror: failed
      })
    document.head.append(script)
  })
  return loading
}

// Each code opens once, so React's second look (strict mode) reuses the first answer.
let asking: Promise<Opened> | null = null

const files = (n: number): string => (n === 1 ? '1 file' : `${n} files`)

/** Tells Whyspace the pick is done: the web app's window hears it on the channel, the desktop app by its link. */
function tell(kind: DriveSaid['kind']): void {
  if (!opened) return
  if (opened.desktop) {
    window.location.href = `whyspace://drive-picked?code=${opened.code}${kind === 'cancelled' ? '&cancelled=1' : ''}`
    return
  }
  try {
    const channel = new BroadcastChannel(DRIVE_CHANNEL)
    channel.postMessage({ kind, code: opened.code } satisfies DriveSaid)
    channel.close()
  } catch {
    // An old browser: the app finds out when it's next in front.
  }
}

export function DrivePick() {
  const [step, setStep] = useState<Step>(() =>
    opened
      ? { at: 'opening' }
      : { at: 'closed', title: 'This link is missing its code', text: 'Pick again from Whyspace.' }
  )

  useEffect(() => {
    if (!opened) return
    const code = opened.code
    let live = true
    let picker: Picker | null = null
    const show = (next: Step): void => {
      if (live) setStep(next)
    }

    asking ??= drive<Opened>({ action: 'pick_open', code })
    asking
      .then(async (o) => {
        if (o.pick === 'reconnect')
          return show({
            at: 'closed',
            title: 'Google Drive needs reconnecting',
            text: 'Reconnect it in Whyspace’s Settings › Connectors, then try again.'
          })
        if (o.pick !== 'open')
          return show({
            at: 'closed',
            title: 'This picker has closed',
            text: 'Pick again from Whyspace.'
          })
        const place = o.thread ?? o.project ?? 'Whyspace'
        const name = o.name ?? 'the file'
        const title = o.purpose === 'select' ? `Select ${name}` : `Add files to ${place}`
        const g = await loadPicker()
        if (!live) return

        const list = (v: DocsView): DocsView => v.setMode(g.DocsViewMode.LIST)
        const builder = new g.PickerBuilder()
          .setOAuthToken(o.token)
          .setDeveloperKey(o.key)
          .setAppId(o.app_id)
          .setTitle(title)
        if (o.purpose === 'select' && o.file_id) {
          builder.addView(list(new g.DocsView(g.ViewId.DOCS).setFileIds(o.file_id)))
          builder.enableFeature(g.Feature.NAV_HIDDEN)
        } else {
          // Files only: a folder opens, so its files can be picked together. Shared drives in a view of their own.
          builder
            .addView(
              list(
                new g.DocsView(g.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false)
              )
            )
            .addView(
              list(
                new g.DocsView(g.ViewId.DOCS)
                  .setEnableDrives(true)
                  .setIncludeFolders(true)
                  .setSelectFolderEnabled(false)
              )
            )
            .enableFeature(g.Feature.MULTISELECT_ENABLED)
            .setMaxItems(50)
        }
        builder.setCallback((data) => {
          const action = data[g.Response.ACTION]
          if (action === g.Action.CANCEL) {
            tell('cancelled')
            show({ at: 'cancelled', adding: o.purpose !== 'select' })
            if (!opened.desktop) window.setTimeout(() => window.close(), 300)
            return
          }
          if (action !== g.Action.PICKED) return
          const docs = (data[g.Response.DOCUMENTS] as Record<string, unknown>[] | undefined) ?? []
          const ids = docs
            .map((d) => d[g.Document.ID])
            .filter((id): id is string => typeof id === 'string')
          if (o.purpose === 'select') void grant(ids[0], name, place)
          else void add(ids, place)
        })
        picker = builder.build()
        picker.setVisible(true)
        show({ at: 'picking', title, adding: o.purpose !== 'select' })
      })
      .catch((e: Error) =>
        show({
          at: 'closed',
          title: 'Google Drive didn’t open',
          text: e.message || SOMETHING_WRONG
        })
      )

    const done = (): void => {
      if (!opened?.desktop) window.setTimeout(() => window.close(), 1200)
    }

    async function add(ids: string[], place: string): Promise<void> {
      show({ at: 'saving', title: `Adding ${files(ids.length)}` })
      try {
        const r = await drive<Added>({ action: 'add', code, file_ids: ids })
        tell('picked')
        const note = [
          r.added && r.again
            ? `${files(r.again)} ${r.again === 1 ? 'was' : 'were'} already here.`
            : '',
          r.skipped ? `${files(r.skipped)} couldn’t be added.` : ''
        ]
          .filter(Boolean)
          .join(' ')
        show({
          at: 'added',
          title: r.added
            ? `Added ${files(r.added)} to ${place}`
            : r.again
              ? `Already in ${place}`
              : 'Nothing was added',
          note: note || null
        })
        done()
      } catch (e) {
        show({ at: 'closed', title: 'Your files weren’t added', text: (e as Error).message })
      }
    }

    async function grant(id: string | undefined, name: string, place: string): Promise<void> {
      show({ at: 'saving', title: `Selecting ${name}` })
      try {
        const r = await drive<Granted>({ action: 'grant', code, file_id: id ?? '' })
        if (r.result === 'granted') {
          tell('picked')
          show({ at: 'selected', title: `${name} is selected` })
          done()
        } else if (r.result === 'other') {
          show({
            at: 'closed',
            title: `That’s a different file`,
            text: `Pick ${name} from ${place} again in Whyspace.`
          })
        } else {
          show({
            at: 'closed',
            title: `Whyspace still can’t open ${name}`,
            text: 'Ask its owner in Drive to share it with you, then try again.'
          })
        }
      } catch (e) {
        show({ at: 'closed', title: `${name} wasn’t selected`, text: (e as Error).message })
      }
    }

    return () => {
      live = false
      picker?.dispose()
    }
  }, [])

  const desktop = !!opened?.desktop
  const back = desktop ? 'You can close this tab and go back to the Whyspace app.' : null
  let title = 'Opening Google Drive'
  let text: string | null = null
  let busy = false
  if (step.at === 'opening') busy = true
  else if (step.at === 'picking') title = step.title
  else if (step.at === 'saving') {
    title = step.title
    busy = true
  } else if (step.at === 'added') {
    title = step.title
    text = [step.note, back].filter(Boolean).join(' ') || null
  } else if (step.at === 'selected') {
    title = step.title
    text = back ?? 'Your Bobbin can change it now.'
  } else if (step.at === 'cancelled') {
    title = step.adding ? 'Nothing was added' : 'Nothing was selected'
    text = back
  } else {
    title = step.title
    text = step.text
  }

  return (
    <div className="flex min-h-svh items-start justify-center bg-background px-6 py-16 text-foreground">
      <main className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
        <Pair name="Google Drive" />
        <div className="flex flex-col gap-2">
          <h1 className="flex items-center justify-center gap-2 type-title">
            {busy && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
            {title}
          </h1>
          {text && <p className="text-sm text-muted-foreground">{text}</p>}
          {step.at === 'picking' && step.adding && (
            <p className="text-sm text-muted-foreground">
              To add a folder, open it and select its files.
            </p>
          )}
        </div>
        {!desktop && (step.at === 'closed' || step.at === 'cancelled') && (
          <Button variant="outline" onClick={() => window.close()}>
            Close
          </Button>
        )}
      </main>
    </div>
  )
}
