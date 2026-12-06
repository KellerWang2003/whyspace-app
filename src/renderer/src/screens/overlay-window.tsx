import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Session } from '@supabase/supabase-js'
import type {
  OverlayMode,
  OverlayPillShows,
  OverlayRect,
  OverlayState,
  OverlayView
} from '../../../preload/overlay'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { OverlayPill } from '@/components/app/overlay-kit'
import { isMarkColor, pillMarks, type PillMark } from '@/components/app/project-icon'
import { LoadingRibbon } from '@/components/brand/ribbons'
import { workingProjects } from '@/app/active-model'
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

// The overlay over other apps, in two windows of its own (src/main/overlay/). No app shell, and see-through
// pages: only the pill or the card draws, and the main process sizes each window to it.
// - The pill (Floating), at #/overlay-window/pill: the projects you're working in and how many things wait, a
//   clash among them. Resting the pointer on it opens the card beside it (the main process watches the pointer);
//   a click keeps the card open, or closes a kept one; dragging moves the pill along the screen's side edges.
// - The card, at #/overlay-window: the same One at a time panel as #/overlay, for one thread. Esc, its X or a
//   click elsewhere closes it. Links in it open in Whyspace's window.
// Floating, the card fades in beside the pill, centered on it (Dec 6); under the menu bar it drops from the
// mark. Its window only shows or hides while nothing shows in it: when the main process changes what shows
// (`next`), the page gets the card ready or plays it out, then says so (overlay.out).
// Closed, the card's window keeps the overlay current: it loads what you can see like the app does, then again
// every minute, when the computer wakes, and after either window saves something. It sends the count to the
// menu bar and what the pill shows to the pill, and a clash nobody has shown you yet sets off the clash rule
// (useClashRule).

const overlay = platform.overlay

// How often it loads again while nothing else made it.
const EVERY_MS = 60_000

// Which of the overlay's windows this page is. Read once, as it opens.
const PILL_WINDOW = window.location.hash.startsWith('#/overlay-window/pill')

export function OverlayWindow() {
  return PILL_WINDOW ? <PillWindow /> : <CardWindow />
}

// The overlay's state, as the main process tells it.
function useOverlayState(): OverlayState | null {
  const [state, setState] = useState<OverlayState | null>(null)
  useEffect(() => {
    let live = true
    void overlay.state().then((s) => live && setState(s))
    const deaf = overlay.onState(setState)
    return () => {
      live = false
      deaf()
    }
  }, [])
  return state
}

function CardWindow() {
  const state = useOverlayState()
  // undefined until the saved session has loaded.
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    openLinksElsewhere((path) => overlay.openApp(path))
    // Signing in or out in Whyspace's window reaches this one too: they share the sign-in.
    const { data } = supabase.auth.onAuthStateChange((_, next) => setSession(next))
    return () => {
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
    // A decision saved in the panel is checked for clashes, as in Whyspace's window.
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

  // The thread the panel shows. It's picked each time the panel starts to open; a clash picks its own thread,
  // and its card shows first.
  const [where, setWhere] = useState<Where | undefined>(() => openingWhere(rows))
  const [first, setFirst] = useState<string | undefined>(undefined)
  const [next, setNext] = useState<Opening | undefined>(undefined)
  // The panel is up while it's open, and while it gets ready to open: out of sight, so the window opens at
  // its size.
  const panelUp = state.view === 'panel' || state.next === 'panel'
  const [wasUp, setWasUp] = useState(panelUp)
  if (panelUp !== wasUp) {
    setWasUp(panelUp)
    if (panelUp) {
      setWhere(next?.where ?? openingWhere(rows))
      setFirst(next?.first)
    }
    if (next) setNext(undefined)
  }
  const pick = (w: Where) => {
    setWhere(w)
    rememberWhere(w)
  }

  // Changing over: once what shows has played out, and the panel on its way has measured itself, the
  // window can move. Each change is its own, so a late word from an earlier one doesn't count.
  const change = `${state.view}>${state.next ?? ''}`
  const [played, setPlayed] = useState('')
  const [measured, setMeasured] = useState('')
  const playedOut = useCallback(() => setPlayed(change), [change])
  const measuredNow = useCallback(() => setMeasured(change), [change])
  useEffect(() => {
    const to = state.next
    if (!to) return
    if (state.view !== 'hidden' && played !== change) return
    if (to === 'panel' && state.view !== 'panel' && measured !== change) return
    // Once its last picture is on screen.
    return afterFrames(1, () => overlay.out(to))
  }, [change, played, measured, state.view, state.next])

  // What the pill shows: the projects you're working in, freshest first (Keller, Dec 6: that's the point of the
  // overlay). With none, the projects where something waits, else the thread the panel showed last.
  const working = workingProjects().map((p) => p.id)
  const waiting = [...new Set(rows.map((r) => r.project))]
  const fallback = where?.project ?? wheresNow()[0]?.project.id
  const projects = working.length ? working : waiting.length ? waiting : fallback ? [fallback] : []
  // The pill's window loads nothing: it draws what this one sends, when it changes.
  const shows: OverlayPillShows = { marks: pillMarks(projects.slice(0, 3)), count }
  const showsKey = JSON.stringify(shows)

  useEffect(() => {
    overlay.status({ signedIn: true, count, clash })
  }, [count, clash])
  useEffect(() => {
    overlay.pill(JSON.parse(showsKey) as OverlayPillShows)
  }, [showsKey])

  useClashRule(rows, state.view, state.mode, setNext, load === 'ready')

  const floating = state.mode === 'floating'
  if (!panelUp) return null
  return (
    <Panel
      where={where}
      first={first}
      onWhere={pick}
      state={load}
      failed={typeof load === 'object' ? load.error : undefined}
      onRetry={onRetry}
      motion={
        state.view !== 'panel'
          ? 'ready'
          : state.next
            ? floating
              ? 'beside-out'
              : 'fold'
            : floating
              ? 'beside-in'
              : 'unfold'
      }
      side={state.side}
      fold={state.fold}
      onOut={playedOut}
      onMeasured={measuredNow}
    />
  )
}

// Runs `then` once the page has drawn `frames` more frames. Returns a way to call it off.
function afterFrames(frames: number, then: () => void): () => void {
  let left = frames
  let id = requestAnimationFrame(function step() {
    left -= 1
    if (left > 0) id = requestAnimationFrame(step)
    else then()
  })
  return () => cancelAnimationFrame(id)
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

// The folded pill's window: it draws what the card's window sends (OverlayPillShows), and looks pressed while
// the card is open.
function PillWindow() {
  const state = useOverlayState()
  if (!state) return null
  const marks: PillMark[] = (state.pill?.marks ?? []).map((m) => ({
    ...m,
    icon: { icon: m.icon.icon, color: isMarkColor(m.icon.color) ? m.icon.color : 'gray' }
  }))
  return <Pill marks={marks} count={state.pill?.count ?? 0} open={state.view === 'panel'} />
}

// The folded pill. Resting the pointer on it opens the card (the main process sees it); a click keeps the card
// open, or closes a kept one. Dragging it moves it, and it settles on the nearer side edge. It fades in as it
// first shows, and tells its size, so its window fits it.
function Pill({ marks, count, open }: { marks: PillMark[]; count: number; open: boolean }) {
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
  // The press ends once, however the page hears of it. The window follows the pointer a frame behind, so on a
  // quick drag the button can come up outside it: then the page gets no pointerup, only the capture let go
  // (Dec 4). Without this the drag never ended, the pill never settled, and it kept following the pointer.
  const release = (click: boolean) => {
    const p = press.current
    press.current = null
    if (p?.moved) overlay.drag('end')
    else if (p && click) overlay.open()
  }
  const label = foldLabel(count)
  return (
    <OverlayPill
      ref={ref}
      marks={marks}
      count={count}
      aria-label={`Open Whyspace. ${label}`}
      aria-expanded={open}
      title={label}
      data-motion="pill-in"
      data-open={open || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        press.current = { x: e.screenX, y: e.screenY, moved: false }
      }}
      onPointerMove={(e) => {
        const p = press.current
        if (!p) return
        // The button is already up: a release the page missed.
        if (e.buttons === 0) return release(false)
        if (!p.moved && Math.hypot(e.screenX - p.x, e.screenY - p.y) > 4) {
          p.moved = true
          overlay.drag('start')
        }
        if (p.moved) overlay.drag('move')
      }}
      onPointerUp={() => release(true)}
      onPointerCancel={() => release(false)}
      onLostPointerCapture={() => release(false)}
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

// The panel's fold as clip insets: the right and bottom ones from the far edges, so they hold while the panel
// changes height.
const foldInset = (f: OverlayRect) =>
  `${f.y}px calc(100% - ${f.x + f.width}px) calc(100% - ${f.y + f.height}px) ${f.x}px`

// The open card, sized to what it holds. Before it opens it's measured out of sight (`ready`), then it fades in
// beside the pill and back out toward it, or under the menu bar unfolds from the mark and folds back up
// (globals.css). Esc closes it, unless a menu is open or you're typing (they take Esc first).
function Panel({
  where,
  first,
  onWhere,
  state,
  failed,
  onRetry,
  motion,
  side,
  fold,
  onOut,
  onMeasured
}: {
  where?: Where
  first?: string
  onWhere: (where: Where) => void
  state: Load
  failed?: string
  onRetry: () => void
  motion: 'ready' | 'unfold' | 'fold' | 'beside-in' | 'beside-out'
  side: 'left' | 'right'
  fold?: OverlayRect
  onOut: () => void
  onMeasured: () => void
}) {
  const tellHeight = useCallback(
    (height: number) => {
      overlay.size('panel', themePx('--overlay-w'), Math.min(height, themePx('--overlay-max-h')))
      onMeasured()
    },
    [onMeasured]
  )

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
      <div
        data-motion={motion === 'ready' ? undefined : motion}
        data-side={side}
        style={fold ? ({ '--fold': foldInset(fold) } as CSSProperties) : undefined}
        className={motion === 'ready' ? 'invisible fixed top-0 left-0' : 'absolute top-0 left-0'}
        onAnimationEnd={(e) => {
          if ((motion === 'fold' || motion === 'beside-out') && e.target === e.currentTarget)
            onOut()
        }}
      >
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
      </div>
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
