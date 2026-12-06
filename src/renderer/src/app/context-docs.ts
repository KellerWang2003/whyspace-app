import { useEffect, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  NewerContext,
  errorText,
  refreshContext,
  saveContext,
  type ContextRefresh
} from '@/lib/data'
import {
  CONTEXT_DOCS,
  CONTEXT_NEWEST,
  ME,
  PROJECTS,
  THREADS,
  WORKSPACE,
  changeQuietly,
  contextKey,
  isLoaded,
  previewRows,
  reloadContextDocs,
  subscribeData,
  timeOf,
  useDataVersion,
  type ContextDoc
} from '@/lib/workspace'

// Context docs (app/context-card.tsx): the short doc for every project and every thread, on top of the lists in
// Decisions and artifacts, on what the work is for, where it stands and what's still open. Whyspace writes them (supabase/functions/duet/context);
// this file decides when to ask it.
//
// A doc is behind when the work changed after the moment it covers (CONTEXT_NEWEST, lib/workspace.ts). Its first
// version is asked for at once. After that it waits until the work has been quiet for a couple of minutes, so a burst
// of changes makes one rewrite, not ten. Whyspace's app asks for every doc of the workspace it shows, one at a time:
// the ones on screen first, then threads before projects, since a project's doc is written from its threads' docs.
// The database holds a doc while one rewrite runs, so two people's apps never write it twice, and the doc on
// everyone's screen comes from the same row. Nothing is asked while the owner has AI off for the workspace.

export const QUIET_MS = 2 * 60_000
// How long to wait before looking again when someone else's app is writing a doc.
const BUSY_MS = 20_000

// The newest change this app asked about for each doc, so it asks once per change.
const asked = new Map<string, number>()
// Docs another app was writing when this one asked, until when to leave them be.
const busy = new Map<string, number>()
// The docs whose first version couldn't be written, so their card can offer to try again.
const failed = new Set<string>()
// The doc this app is asking about now.
let asking: string | null = null
// How many cards show each doc (useContextDoc).
const onScreen = new Map<string, number>()

const listeners = new Set<() => void>()
let version = 0
const tell = (): void => {
  version++
  for (const l of listeners) l()
}
const useAskVersion = (): number =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version
  )

type Due = { key: string; project: string; thread: string | null; first: boolean; at: number }

// The docs to ask about now, and the soonest moment another one will be.
function dueNow(now: number): { due: Due[]; next?: number } {
  const due: Due[] = []
  let next: number | undefined
  const later = (at: number): void => {
    next = next === undefined ? at : Math.min(next, at)
  }
  const look = (project: string, thread: string | null): void => {
    const key = contextKey(project, thread)
    const at = timeOf(CONTEXT_NEWEST[key])
    if (at === Number.NEGATIVE_INFINITY) return
    const doc = CONTEXT_DOCS[key]
    if (at <= timeOf(doc?.coversAt) || asked.get(key) === at) return
    const held = Math.max(busy.get(key) ?? 0, timeOf(doc?.writingUntil))
    if (held > now) return later(held)
    const first = !doc?.body
    const ready = first ? at : at + QUIET_MS
    if (ready > now) return later(ready)
    due.push({ key, project, thread, first, at })
  }
  for (const p of PROJECTS) {
    if (p.archived) continue
    for (const t of THREADS[p.id] ?? []) if (!t.archived) look(p.id, t.id)
    look(p.id, null)
  }
  const rank = (d: Due): number => (onScreen.has(d.key) ? 0 : d.thread ? 1 : 2)
  due.sort((a, b) => rank(a) - rank(b) || a.at - b.at)
  return { due, next }
}

let timer: ReturnType<typeof setTimeout> | undefined
let running = false
let again = false

// Looks for docs that are behind and asks for them one at a time, then waits for the next one to come due.
async function run(): Promise<void> {
  if (running) {
    again = true
    return
  }
  running = true
  clearTimeout(timer)
  try {
    for (;;) {
      again = false
      if (!isLoaded() || !WORKSPACE.id || !WORKSPACE.recordOn) return
      const { due, next } = dueNow(Date.now())
      const d = due[0]
      if (!d) {
        if (next !== undefined)
          timer = setTimeout(() => void run(), Math.max(1000, next - Date.now() + 500))
        if (!again) return
        continue
      }
      asking = d.key
      tell()
      const said = await refreshContext(d.project, d.thread)
      asking = null
      settle(d, said)
      tell()
      // The doc changed for everyone, or someone else's app is writing it: load the docs again either way.
      if (said.written || said.why !== 'failed') await reloadContextDocs().catch(() => undefined)
      if (!said.written && said.why === 'off') return
    }
  } finally {
    running = false
    asking = null
  }
}

function settle(d: Due, said: ContextRefresh): void {
  if (!said.written && said.why === 'busy') {
    busy.set(d.key, Date.now() + BUSY_MS)
    return
  }
  asked.set(d.key, d.at)
  busy.delete(d.key)
  if (!said.written && said.why === 'failed') {
    if (d.first) failed.add(d.key)
  } else failed.delete(d.key)
}

let soon: ReturnType<typeof setTimeout> | undefined
const kick = (): void => {
  clearTimeout(soon)
  soon = setTimeout(() => void run(), 0)
}

// Starts asking for the docs of the workspace on screen, and keeps at it while the app is open. Whyspace's own window
// calls it once (App.tsx); the overlay's window doesn't, so one computer asks once.
export function followContextDocs(): () => void {
  const stop = subscribeData(kick)
  kick()
  return () => {
    stop()
    clearTimeout(timer)
    clearTimeout(soon)
  }
}

// ---- What a card shows ------------------------------------------------------------------------------------------

// ready: it has words. updating: it has words and Whyspace is writing it again. writing: Whyspace is writing its first
// version. empty: nothing is written and there's nothing to write about yet (or AI is off). failed: its first version
// couldn't be written.
export type ContextState = 'ready' | 'updating' | 'writing' | 'empty' | 'failed'

export function contextStateOf(key: string, now = Date.now()): ContextState {
  const doc = CONTEXT_DOCS[key]
  const writing = asking === key || timeOf(doc?.writingUntil) > now
  if (doc?.body) return writing ? 'updating' : 'ready'
  if (failed.has(key)) return 'failed'
  const behind = timeOf(CONTEXT_NEWEST[key]) > timeOf(doc?.coversAt)
  return writing || (behind && WORKSPACE.recordOn) ? 'writing' : 'empty'
}

// A thread's context doc, or a project's (no thread), with what its card shows. While a card shows it, it's the first
// doc asked for.
export function useContextDoc(
  project: string,
  thread?: string
): { key: string; doc?: ContextDoc; state: ContextState; retry: () => void } {
  useDataVersion()
  useAskVersion()
  const key = contextKey(project, thread)
  useEffect(() => {
    onScreen.set(key, (onScreen.get(key) ?? 0) + 1)
    kick()
    return () => {
      const n = (onScreen.get(key) ?? 1) - 1
      if (n > 0) onScreen.set(key, n)
      else onScreen.delete(key)
    }
  }, [key])
  return {
    key,
    doc: CONTEXT_DOCS[key],
    state: contextStateOf(key),
    retry: () => {
      asked.delete(key)
      busy.delete(key)
      failed.delete(key)
      tell()
      kick()
    }
  }
}

// ---- Saving a person's words ------------------------------------------------------------------------------------

// Saves what someone typed as the newest version of a doc, shown at once. newer: another person saved a version while
// they typed, so nothing was saved (their card asks whose words to keep). failed: it didn't save, and a toast said why.
export type Saved = { saved: number } | { newer: true } | { failed: true }

export async function saveContextDoc(input: {
  project: string
  thread: string | null
  body: string
  basedOn: number
  restoredFrom?: number
}): Promise<Saved> {
  const key = contextKey(input.project, input.thread)
  const now = new Date().toISOString()
  const preview = previewRows('contextDocs', (docs) => {
    const was = docs.find((d) => contextKey(d.project_id, d.thread_id) === key)
    const mine = {
      id: was?.id ?? `saving-${key}`,
      project_id: input.project,
      thread_id: input.thread,
      body: input.body,
      number: (was?.number ?? 0) + 1,
      by_whyspace: false,
      written_by: ME.id,
      written_at: now,
      covers_at: was?.covers_at ?? '-infinity',
      writing_until: null
    }
    return was ? docs.map((d) => (d === was ? mine : d)) : [...docs, mine]
  })
  try {
    const number = await changeQuietly(
      () =>
        saveContext({
          projectId: input.project,
          threadId: input.thread,
          body: input.body,
          basedOn: input.basedOn,
          restoredFrom: input.restoredFrom
        }),
      preview
    )
    return { saved: number }
  } catch (e) {
    if (e instanceof NewerContext) return { newer: true }
    toast.error(errorText(e))
    return { failed: true }
  }
}
