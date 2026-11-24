import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { OverlayMode, OverlayState, OverlayView } from '../../../preload/overlay'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { OverlayPill } from '@/components/app/overlay-kit'
import { LoadingRibbon } from '@/components/brand/ribbons'
import { CARD_KIND_LABEL, clashOf, clashTitle } from '@/app/needs-model'
import { Rare } from '@/app/rare-states'
import { useNeedsRows } from '@/app/today-model'
import { checkSavedDecisions } from '@/lib/clash-check'
import { errorText } from '@/lib/data'
import { platform } from '@/lib/platform'
import { openLinksElsewhere } from '@/lib/router'
import { StoreProvider } from '@/lib/store'
import { supabase } from '@/lib/supabase'
import {
  ME,
  WORKSPACE,
  decisionById,
  followWorkspace,
  hearChanges,
  loadWorkspace,
  useDataVersion
} from '@/lib/workspace'
import { OverlayPanel } from './desktop-overlay'
import {
  firstWhere,
  foldLabel,
  isOverlayRow,
  partOfRow,
  resetOverlay,
  whereOf,
  wheresNow,
  type OverlayRow,
  type Where
} from './overlay-model'

// The overlay over other apps, in its own window (src/main/overlay/): #/overlay-window. No app shell, and a
// see-through page: only the pill or the panel draws, and the main process sizes the window to it.
// - The pill (Floating): the project where something waits and how many things wait, or ▲ while a clash
//   waits. A click opens the panel; dragging moves it along the screen's side edges.
// - The panel: the same One at a time panel as #/overlay, for one thread. Esc, its X or a click elsewhere
//   folds it. Links in it open in Whyspace's window.
// Folded or hidden, it keeps the overlay current: it loads what you can see like the app does, then again
// every minute, when the computer wakes, and after either window saves something. It sends the count to the
// menu bar, and a clash nobody has shown you yet sets off the clash rule (useClashRule).

const overlay = platform.overlay

// How often it loads again while nothing else made it.
const EVERY_MS = 60_000

export function OverlayWindow() {
  const [state, setState] = useState<OverlayState | null>(null)
  // undefined until the saved session has loaded.
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    openLinksElsewhere((path) => overlay.openApp(path))
    let live = true
    void overlay.state().then((s) => live && setState(s))
    const deaf = overlay.onState(setState)
    // Signing in or out in Whyspace's window reaches this one too: they share the sign-in.
    const { data } = supabase.auth.onAuthStateChange((_, next) => setSession(next))
    return () => {
      live = false
      deaf()
      data.subscription.unsubscribe()
      openLinksElsewhere(null)
    }
  }, [])

  // Signed out: no pill, and the menu bar mark shows no number.
  useEffect(() => {
    if (session === null) overlay.status({ signedIn: false, count: 0, clash: false })
  }, [session])

  if (!state || !session) return null
  return (
    <TooltipProvider>
      <SignedIn key={session.user.id} state={state} />
    </TooltipProvider>
  )
}

type Load = 'loading' | 'ready' | { error: string }

function SignedIn({ state }: { state: OverlayState }) {
  const [load, setLoad] = useState<Load>('loading')
  // Redraws when what's loaded changes, or Whyspace's window shows another workspace.
  useDataVersion()

  const reload = useCallback(() => {
    loadWorkspace().then(
      () => setLoad('ready'),
      (e) => setLoad({ error: errorText(e) })
    )
  }, [])

  useEffect(() => {
    reload()
    // What you confirm or reword in the panel is checked for clashes, as in Whyspace's window.
    checkSavedDecisions()
    const every = setInterval(reload, EVERY_MS)
    const deaf = hearChanges()
    const woke = overlay.onReload(reload)
    const unfollow = followWorkspace()
    return () => {
      clearInterval(every)
      deaf()
      woke()
      unfollow()
      // Nothing one person saw counts for the next one who signs in.
      resetOverlay()
    }
  }, [reload])

  return (
    <StoreProvider key={WORKSPACE.id}>
      <Overlay state={state} load={load} onRetry={reload} />
    </StoreProvider>
  )
}

// The thread the panel opened on last, remembered on this computer, so it opens there when nothing waits.
const LAST_WHERE = 'whyspace.overlay.where'
function lastWhere(): Where | undefined {
  try {
    const w = JSON.parse(localStorage.getItem(LAST_WHERE) ?? 'null') as Where | null
    return w ? whereOf(w.project, w.part) : undefined
  } catch {
    return undefined
  }
}
function rememberWhere(w: Where | undefined): void {
  try {
    if (w) localStorage.setItem(LAST_WHERE, JSON.stringify(w))
  } catch {
    // Without storage it opens where something waits, or on your first thread.
  }
}

// Where the panel opens: where something waits first, then the thread it showed last, then your first thread.
const waitingWhere = (rows: OverlayRow[]): Where | undefined =>
  rows.map((r) => whereOf(r.project, partOfRow(r))).find((w): w is Where => !!w)
const openingWhere = (rows: OverlayRow[]): Where | undefined =>
  waitingWhere(rows) ?? lastWhere() ?? firstWhere([])

const isClash = (r: OverlayRow) => r.ask === 'clash' || r.ask === 'clashed'

// Where the panel opens next, when a clash opened it: the clash's thread, and its card first.
type Opening = { where: Where; first: string }

function Overlay({
  state,
  load,
  onRetry
}: {
  state: OverlayState
  load: Load
  onRetry: () => void
}) {
  const rows = useNeedsRows().filter(isOverlayRow)
  const count = rows.length
  const clash = rows.some(isClash)

  // The thread the panel shows. It's picked each time the panel opens; a clash picks its own thread, and
  // its card shows first.
  const [where, setWhere] = useState<Where | undefined>(() => openingWhere(rows))
  const [first, setFirst] = useState<string | undefined>(undefined)
  const [next, setNext] = useState<Opening | undefined>(undefined)
  const [view, setView] = useState<OverlayView>(state.view)
  if (state.view !== view) {
    setView(state.view)
    if (state.view === 'panel') {
      setWhere(next?.where ?? openingWhere(rows))
      setFirst(next?.first)
    }
    if (next) setNext(undefined)
  }
  const pick = (w: Where) => {
    setWhere(w)
    rememberWhere(w)
  }

  // What the pill shows: the projects where something waits, in order, else the thread the panel showed last.
  const waiting = [...new Set(rows.map((r) => r.project))]
  const fallback = where?.project ?? wheresNow()[0]?.project.id
  const projects = waiting.length ? waiting : fallback ? [fallback] : []

  useEffect(() => {
    overlay.status({ signedIn: true, count, clash })
  }, [count, clash])

  useClashRule(rows, view, state.mode, setNext, load === 'ready')

  if (view === 'pill') return <Pill projects={projects} count={count} clash={clash} />
  if (view !== 'panel') return null
  return (
    <Panel
      where={where}
      first={first}
      onWhere={pick}
      state={load}
      failed={typeof load === 'object' ? load.error : undefined}
      onRetry={onRetry}
    />
  )
}

// The clash rule (Keller, Nov 23): a clash nobody has shown you yet opens the panel on it when the overlay
// is Floating, and sends a notification that opens Whyspace on it when it's in the menu bar or off. Each
// clash does this once on this computer, when it comes while Whyspace is open: the ones already there when
// it opens wait in Needs you, on Today, which Whyspace opens with. A clash you raised yourself, saving in
// Whyspace's window while it's in front, was said there (the main process decides), and a clash an AI tool
// is still asking you about (held) waits: the tool is asking now.
function useClashRule(
  rows: OverlayRow[],
  view: OverlayView,
  mode: OverlayMode,
  openOn: (opening: Opening) => void,
  ready: boolean
) {
  const fresh = rows.flatMap((r) => {
    if (!isClash(r)) return []
    const c = clashOf(r.decision)
    return c && !c.held && !alertedIds().has(c.id) ? [{ row: r, clash: c }] : []
  })
  const key = fresh.map((f) => f.clash.id).join()
  // Whether the first load since signing in (or switching workspaces) is in.
  const opened = useRef(false)
  useEffect(() => {
    if (!ready) return
    const first = !opened.current
    opened.current = true
    // Each clash once, however often this runs.
    const now = fresh.filter((f) => !alertedIds().has(f.clash.id))
    if (!now.length) return
    noteAlerted(now.map((f) => f.clash.id))
    // Already there when Whyspace opened, or the panel is open and the person is already looking.
    if (first || view === 'panel') return
    const { row, clash } = now[0]
    const d = row.decision
    const other = decisionById(d.clashes)
    const where = whereOf(row.project, partOfRow(row))
    if (mode === 'floating' && where) openOn({ where, first: row.id })
    void overlay.alert({
      id: clash.id,
      title: CARD_KIND_LABEL.misalign,
      text: other ? clashTitle(d, other) : clash.note,
      link: `/p/${d.project}/decisions/${d.id}`,
      own: clash.raisedBy === ME.id
    })
    // Once for each set of new clashes, not for each new copy of them a load brings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready])
}

// The clashes that have set off the clash rule, by person, on this computer.
let alerted: { person: string; ids: Set<string> } | null = null
const alertedKey = () => `whyspace.overlay.alerted.${ME.id}`
function alertedIds(): Set<string> {
  if (alerted?.person === ME.id) return alerted.ids
  let ids: unknown = []
  try {
    ids = JSON.parse(localStorage.getItem(alertedKey()) ?? '[]')
  } catch {
    // None yet.
  }
  alerted = { person: ME.id, ids: new Set(Array.isArray(ids) ? ids : []) }
  return alerted.ids
}
function noteAlerted(ids: string[]): void {
  const all = alertedIds()
  ids.forEach((id) => all.add(id))
  try {
    // The newest few hundred are plenty: an answered clash doesn't come back.
    localStorage.setItem(alertedKey(), JSON.stringify([...all].slice(-300)))
  } catch {
    // Without storage, each clash sets it off once until Whyspace quits.
  }
}

// The folded pill. A click opens the panel; dragging it moves it, and it settles on the nearer side edge.
function Pill({ projects, count, clash }: { projects: string[]; count: number; clash: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const tell = () => overlay.size('pill', el.offsetWidth, el.offsetHeight)
    const watch = new ResizeObserver(tell)
    watch.observe(el)
    tell()
    return () => watch.disconnect()
  }, [])
  // Where the press started, and whether it has turned into a drag.
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const label = foldLabel(count, clash)
  return (
    <OverlayPill
      ref={ref}
      projects={projects}
      count={count}
      clash={clash}
      aria-label={`Open Whyspace. ${label}`}
      title={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        press.current = { x: e.screenX, y: e.screenY, moved: false }
      }}
      onPointerMove={(e) => {
        const p = press.current
        if (!p) return
        if (!p.moved && Math.hypot(e.screenX - p.x, e.screenY - p.y) > 4) {
          p.moved = true
          overlay.drag('start')
        }
        if (p.moved) overlay.drag('move')
      }}
      onPointerUp={() => {
        const p = press.current
        press.current = null
        if (p?.moved) overlay.drag('end')
        else if (p) overlay.open()
      }}
      onPointerCancel={() => {
        const p = press.current
        press.current = null
        if (p?.moved) overlay.drag('end')
      }}
      // The keyboard opens it too. A pointer opens it on release, above.
      onClick={(e) => {
        if (e.detail === 0) overlay.open()
      }}
      className="absolute top-0 left-0"
    />
  )
}

// A length the theme sets, in pixels: the panel's width and its tallest.
const themePx = (name: string) =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0

// The open panel, sized to what it holds. Esc folds it, unless a menu is open or you're typing (they take
// Esc first).
function Panel({
  where,
  first,
  onWhere,
  state,
  failed,
  onRetry
}: {
  where?: Where
  first?: string
  onWhere: (where: Where) => void
  state: Load
  failed?: string
  onRetry: () => void
}) {
  const tellHeight = useCallback((height: number) => {
    overlay.size('panel', themePx('--overlay-w'), Math.min(height, themePx('--overlay-max-h')))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const t = e.target as HTMLElement | null
      const typing = !!t?.closest('input, textarea, [contenteditable="true"]')
      const menu = document.querySelector(
        '[data-slot="dropdown-menu-content"], [data-slot="popover-content"], [data-slot="select-content"]'
      )
      if (!typing && !menu) overlay.fold()
    }
    // Before the menu or the field hears it, so this sees whether one was open.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const close = () => overlay.fold()
  const openApp = () => overlay.openApp()
  return (
    <>
      <OverlayPanel
        key={state === 'ready' && where ? `${where.project}/${where.part}` : 'state'}
        where={state === 'ready' ? where : undefined}
        first={first}
        onWhere={onWhere}
        onOpenApp={openApp}
        onClose={close}
        onHeight={tellHeight}
        className="max-h-svh max-w-none"
      >
        {state === 'loading' ? (
          <OverlayLoading />
        ) : typeof state === 'object' ? (
          <OverlayFailed error={failed} onRetry={onRetry} />
        ) : undefined}
      </OverlayPanel>
      <Toaster position="bottom-center" />
    </>
  )
}

// What the panel holds while the first load is on its way, and when it couldn't load.
export function OverlayLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex h-40 items-center justify-center px-6">
      <LoadingRibbon className="w-40" />
    </div>
  )
}
export function OverlayFailed({ error, onRetry }: { error?: string; onRetry: () => void }) {
  return (
    <div className="flex pb-4">
      <Rare
        art="lost-connection"
        title="Whyspace couldn’t load your projects"
        description={error}
        action={<Button onClick={onRetry}>Try again</Button>}
      />
    </div>
  )
}
