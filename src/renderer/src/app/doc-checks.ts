import { checkDocs, docsBehind, type DocCheck, type DocsDue } from '@/lib/data'
import { WORKSPACE, isLoaded, reloadReach, subscribeData } from '@/lib/workspace'

// Docs follow decisions (Keller, Dec 8, from the UX audit): after a decision is decided or changed, Whyspace reads it
// against its project's docs kept in Whyspace (supabase/functions/duet/docs). A doc that talks about it reaches it, so
// Artifacts affected on Decisions fills in, and a doc that still says what it changed is out of date: it opens with
// "This doc seems out of date" and Update with Bobbin (components/app/out-of-date-card.tsx). This file decides when to
// ask.
//
// The database says which decisions are due a read (docs_behind): their words changed since their docs were last read,
// or a doc found out of date with them changed since. Each waits until it has been quiet for a couple of minutes, so a
// burst of edits makes one read, then the app asks for them one at a time. The database holds a decision while one read
// runs, so two people's apps never read it twice. Nothing is asked while the owner has AI off for the workspace or its
// credits are spent past what record keeping may use.

const QUIET_MS = 2 * 60_000
// How long to leave a decision another app is reading.
const BUSY_MS = 30_000
// How soon to look again at what's due after the data changed, at most.
const LOOK_MS = 15_000
// A read that failed is tried again after this, twice, then not until the decision changes again.
const RETRY_MS = 5 * 60_000
const TRIES = 3

// The newest change this app asked about for each decision, so it asks once per change.
const asked = new Map<string, number>()
// Decisions another app was reading, or whose read failed, until when to leave them be.
const waitUntil = new Map<string, number>()
const failures = new Map<string, number>()

// What the database said was due at the last look, and for which workspace.
let due: DocsDue[] = []
let dueFor = ''
let lookedAt = 0
let stale = true
// The database or the duet function here can't read docs yet: stop asking until the app opens again.
let unable = false

const timeOf = (iso: string | undefined): number => (iso ? new Date(iso).getTime() : 0)

// The decision to ask about now, or the soonest moment one will be due.
function nextOf(now: number): { d?: DocsDue; at?: number } {
  let at: number | undefined
  const later = (t: number): void => {
    at = at === undefined ? t : Math.min(at, t)
  }
  for (const d of due) {
    const changed = timeOf(d.changedAt)
    if (asked.get(d.decision) === changed) continue
    const held = Math.max(waitUntil.get(d.decision) ?? 0, timeOf(d.heldUntil))
    if (held > now) {
      later(held)
      continue
    }
    const ready = changed + QUIET_MS
    if (ready > now) {
      later(ready)
      continue
    }
    return { d }
  }
  return { at }
}

let timer: ReturnType<typeof setTimeout> | undefined
let running = false
let again = false
const runAt = (at: number): void => {
  clearTimeout(timer)
  timer = setTimeout(() => void run(), Math.max(1000, at - Date.now() + 500))
}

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
      if (unable || !isLoaded() || !WORKSPACE.id || !WORKSPACE.recordOn) return
      const now = Date.now()
      // The data changed since the last look, but that was only a moment ago: look again a little later.
      let lookAt: number | undefined
      if (dueFor !== WORKSPACE.id || (stale && now - lookedAt >= LOOK_MS)) {
        stale = false
        lookedAt = now
        dueFor = WORKSPACE.id
        const read = await docsBehind(WORKSPACE.id).catch(() => [] as DocsDue[])
        if (read === null) {
          unable = true
          return
        }
        due = read
      } else if (stale) lookAt = lookedAt + LOOK_MS
      const { d, at } = nextOf(Date.now())
      if (!d) {
        const soonest = Math.min(at ?? Infinity, lookAt ?? Infinity)
        if (soonest !== Infinity) runAt(soonest)
        if (!again) return
        continue
      }
      const said = await checkDocs(d.decision)
      settle(d, said)
      if (said.checked) await reloadReach().catch(() => undefined)
      if (!said.checked && said.why === 'missing') unable = true
      if (!said.checked && (said.why === 'off' || said.why === 'missing')) return
      // What's due changed with this read: look again before the next one.
      stale = true
      lookedAt = 0
    }
  } finally {
    running = false
  }
}

function settle(d: DocsDue, said: DocCheck): void {
  const changed = timeOf(d.changedAt)
  if (!said.checked && said.why === 'busy') {
    waitUntil.set(d.decision, Date.now() + BUSY_MS)
    return
  }
  if (!said.checked && said.why === 'failed') {
    const tries = (failures.get(d.decision) ?? 0) + 1
    failures.set(d.decision, tries)
    if (tries < TRIES) {
      waitUntil.set(d.decision, Date.now() + RETRY_MS)
      return
    }
  }
  failures.delete(d.decision)
  waitUntil.delete(d.decision)
  asked.set(d.decision, changed)
}

let soon: ReturnType<typeof setTimeout> | undefined
const kick = (): void => {
  stale = true
  clearTimeout(soon)
  soon = setTimeout(() => void run(), 0)
}

// Starts reading decisions against the docs of the workspace on screen, and keeps at it while the app is open.
// Whyspace's own window calls it once (App.tsx); the overlay's window doesn't, so one computer asks once.
export function followDocChecks(): () => void {
  const stop = subscribeData(kick)
  kick()
  return () => {
    stop()
    clearTimeout(timer)
    clearTimeout(soon)
  }
}
