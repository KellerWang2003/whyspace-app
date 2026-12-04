import {
  useCallback,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
  useImperativeHandle,
  useSyncExternalStore,
  type CSSProperties,
  type Ref,
  type RefObject,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  House,
  LayoutGrid,
  Maximize2,
  MessageCircle,
  Minimize2,
  Plus,
  Search
} from 'lucide-react'
import { WhyspaceMark } from '@/components/brand/logo'
import { ProjectMark } from '@/components/app/project-mark'
import { PersonAvatar } from '@/components/app/person'
import { Skeleton } from '@/components/ui/skeleton'
import { Sidebar, SidebarContent } from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { platform } from '@/lib/platform'
import { navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ME, MY_PROJECTS, firstName, useDataVersion, type Project } from '@/lib/workspace'
import { lastChat, useUnread } from './chats-model'
import { DuetAvatar } from './duet-avatar'
import { lastDuetChat } from './duet-state'
import { AccountFooter, DateGlyph, NAV_ROW, NavRow, ProjectMenu } from './main-nav'
import { NewThreadDialog, ThreadIcon } from './thread-ui'
import { useThreads } from './threads'
import { useAllTasks, useArtifacts } from './work'
import { hasUpdates, sinceWords, updatesOf } from './latest-updates'
import { useUpdatesSentence } from './updates-summary'
import { peekSinceOf } from './caught-model'
import { projectHex, projectWash, useProjectIcon } from '@/components/app/project-icon'
import { Paint } from '@/components/brand/paint'
import { handPath } from '@/components/brand/hand'
import {
  activeProjects,
  myThreads,
  peopleIn,
  splitThreads,
  workingNow,
  type Doing
} from './active-model'

// The active-projects nav (Keller, Dec 3, a demo the debug tab switches on). Today, Bobbin and Chats sit on a paper
// tray a level above the projects. Below it, each of your active projects is a column of its threads, yours first;
// swipe sideways or tap a project's mark to switch. The grid lists every project. Expand opens your active projects
// side by side across the window as cards: what changed since you looked, the threads, and who's working on what.

export function ActiveNav() {
  useDataVersion()
  const route = useRoute()
  const tasks = useAllTasks()
  const projects = activeProjects(tasks)
  // The expanded view draws over the whole window, outside the shell that sets the nav's width, so it takes it along.
  const navRef = useRef<HTMLElement>(null)
  const [navW, setNavW] = useState('')
  const onProject = route[0] === 'p' ? route[1] : undefined
  const [page, setPage] = useState(() =>
    Math.max(
      0,
      projects.findIndex((p) => p.id === onProject)
    )
  )
  // Which projects show their other threads too.
  const [more, setMore] = useState<Record<string, boolean>>({})
  const toggleMore = (id: string) => setMore((m) => ({ ...m, [id]: !m[id] }))
  const shown = Math.min(page, Math.max(0, projects.length - 1))

  // Active projects (Keller, Dec 4; called the overview in code) is a page to the left of your first project.
  // Swiping into it pushes the page off to the right with your fingers, and a ring at the page's edge fills to the
  // point where letting go lands there. Each card fades in at its own place as the page uncovers it, the title
  // comes in at the top, and All projects in the tray opens over the nav to list every project. Swiping back runs
  // it in reverse. All of it follows the swipe, so a slow swipe scrubs it.
  const pageRef = useRef(shown)
  useEffect(() => {
    pageRef.current = shown
  }, [shown])
  const pager = useRef<PagerApi>(null)
  const ring = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const trayList = useRef<HTMLDivElement>(null)
  const dots = useRef<HTMLDivElement>(null)
  // The dots are painted from where the pages are, after anything re-draws them too.
  useLayoutEffect(() => {
    paintDots(dots.current, pager.current?.at() ?? 1)
  })
  const intoRef = useRef(0)
  const sizes = useRef<Sizes | null>(null)
  const measure = useCallback(
    () => measureLayout(navRef.current, boardRef.current, trayList.current),
    []
  )
  useEffect(() => {
    const onResize = (): void => {
      if (intoRef.current > 0) sizes.current = measure()
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [measure])
  // Your fingers on the trackpad, from the pager. Letting go lets the page run the rest of the way.
  const fingers = useRef(false)
  const held = useRef({ on: false, free: 1 })
  const release = useRef(0)
  const reach = useCallback(
    (into: number) => {
      const was = intoRef.current
      intoRef.current = into
      if (!sizes.current || (was === 0 && into > 0)) sizes.current = measure()
      const at = sizes.current
      // A swipe that starts on a project is held back while your fingers stay down.
      if (into === 0) held.current = { on: false, free: 1 }
      else if (was === 0 && fingers.current) held.current = { on: true, free: 0 }
      if (at) place(at, into, ring.current, trayList.current, boardRef.current, held.current.free)
    },
    [measure]
  )
  const onHold = useCallback(
    (down: boolean) => {
      fingers.current = down
      const { on, free: from } = held.current
      if (down || !on || from === 1) return
      held.current = { on: false, free: from }
      const start = performance.now()
      cancelAnimationFrame(release.current)
      const step = (now: number): void => {
        const t = Math.min(1, (now - start) / LET_GO_MS)
        held.current = { on: false, free: from + (1 - from) * (1 - (1 - t) ** 3) }
        reach(intoRef.current)
        if (t < 1) release.current = requestAnimationFrame(step)
      }
      release.current = requestAnimationFrame(step)
    },
    [reach]
  )
  // The page is kept on a layer of its own and over the cards while the demo is on, so a swipe starts moving it at
  // once, uncovering the cards as it goes, instead of first painting it anew. Leaving the demo puts it back.
  useEffect(() => {
    const sheet = navRef.current
      ?.closest('[data-slot="sidebar-wrapper"]')
      ?.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')
    if (sheet && matchMedia('(min-width: 768px)').matches) {
      sheet.style.willChange = 'transform'
      sheet.style.zIndex = '45'
    }
    reach(0)
    return () => {
      reach(0)
      landed.set(false)
      if (sheet) sheet.style.willChange = sheet.style.zIndex = ''
    }
  }, [reach])
  // The cards are drawn ahead of time, hidden, so a swipe never waits for them; they take the nav's width along.
  useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const ro = new ResizeObserver(() => setNavW(`${nav.offsetWidth}px`))
    ro.observe(nav)
    return () => ro.disconnect()
  }, [])
  const onReach = useCallback(
    (into: number) => {
      reach(into)
      if (into >= 0.99) landed.set(true)
      else if (into < 0.98) landed.set(false)
    },
    [reach]
  )
  const onLead = useCallback(() => landed.set(true), [])
  // Turn to a project's page, from the overview too (which closes it, in reverse).
  const turnTo = (i: number) => {
    setPage(i)
    pager.current?.go(i + 1)
  }
  const close = () => {
    if (intoRef.current > 0) pager.current?.leave(pageRef.current + 1)
  }
  // Turning to another project's page, by a swipe or a dot, opens that project on the page too: where you last were
  // in it, or its Home (Keller, Dec 4). Coming back to the page you were on, or following a project you opened
  // elsewhere, leaves the page as it is.
  const projectsRef = useRef(projects)
  useEffect(() => {
    projectsRef.current = projects
  })
  const onPage = useCallback((i: number) => {
    const turned = i !== pageRef.current
    setPage(i)
    const p = projectsRef.current[i]
    if (!turned || !p) return
    const now = window.location.hash.replace(/^#/, '')
    if (now.startsWith(`/p/${p.id}/`)) return
    navigate(lastIn.get(p.id) ?? `/p/${p.id}/home`)
  }, [])
  // Anything else you open from the nav (Today, Bobbin, Chats, a thread) closes Active projects, which sits over
  // the page, so the page you opened shows. A project you opened turns to its own page instead.
  const routeKey = route.join('/')
  const lastRoute = useRef(routeKey)
  useEffect(() => {
    if (routeKey.startsWith('p/')) lastIn.set(routeKey.split('/')[1], `/${routeKey}`)
    if (lastRoute.current === routeKey) return
    lastRoute.current = routeKey
    if (intoRef.current > 0) pager.current?.leave(pageRef.current + 1)
  }, [routeKey])

  return (
    <Sidebar className="z-30">
      <SidebarContent className="flex-row gap-0">
        <nav
          ref={navRef}
          aria-label="Main"
          className="flex w-full shrink-0 flex-col px-2 pb-2 md:w-(--nav-w)"
        >
          <TitleStrip />
          <PinnedTray route={route} list={trayList} />
          <div className="mt-3.5 flex min-h-0 flex-1 flex-col">
            {projects.length ? (
              <Pager
                api={pager}
                dots={dots}
                projects={projects}
                page={shown}
                onPage={onPage}
                follow={onProject}
                onReach={onReach}
                onLead={onLead}
                onHold={onHold}
                lead={null}
                render={(p) => (
                  <ProjectColumn
                    project={p}
                    route={route}
                    showMore={!!more[p.id]}
                    onMore={() => toggleMore(p.id)}
                  />
                )}
              />
            ) : (
              <p className="px-2.5 py-1 text-sm text-muted-foreground">
                Pin a project to keep it here.
              </p>
            )}
            <PageDots
              row={dots}
              projects={projects}
              page={shown}
              onPage={turnTo}
              onExpand={() => {
                if (landed.get()) return close()
                pager.current?.go(0)
              }}
            />
          </div>
          <AccountFooter />
        </nav>
      </SidebarContent>
      <PullRing ref={ring} />
      <Board
        ref={boardRef}
        projects={projects}
        navW={navW}
        route={route}
        more={more}
        onMore={toggleMore}
        onClose={close}
      />
    </Sidebar>
  )
}

// What the swipe into Active projects needs to know about the layout, read once as it starts (and again if the
// window resizes), so each frame only moves things and never makes the browser lay the page out to answer.
function measureLayout(
  nav: HTMLElement | null,
  board: HTMLElement | null,
  list: HTMLElement | null
): Sizes | null {
  const shell = nav?.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')
  const sheet = shell?.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')
  if (!nav || !shell || !sheet) return null
  const navWide = nav.offsetWidth
  const side = matchMedia('(min-width: 768px)').matches
  if (board) {
    // Nothing is cut off at the nav: the cards fade out under it.
    board.style.maskImage = side
      ? `linear-gradient(to right, transparent ${navWide - 40}px, black ${navWide}px)`
      : ''
  }
  return {
    navWide,
    room: shell.clientWidth - navWide,
    sheet,
    side,
    list: list?.scrollHeight ?? 0,
    row: list?.parentElement?.querySelector<HTMLElement>('[data-all-row]')?.scrollHeight ?? 0,
    cards: [...(board?.querySelectorAll<HTMLElement>('[data-card]') ?? [])].map((el) => ({
      el,
      left: el.offsetLeft,
      wide: el.offsetWidth
    })),
    top: board?.querySelector<HTMLElement>('[data-board-top]') ?? null
  }
}

// Places everything for how far the swipe into Active projects has come: only moves and fades, every frame.
function place(
  at: Sizes,
  into: number,
  r: HTMLElement | null,
  list: HTMLElement | null,
  board: HTMLElement | null,
  /** How far the page may go past the ring: 0 while your fingers hold it, 1 once you let go. */
  free: number
): void {
  const { navWide, room, sheet, side } = at
  // The page's edge moves with your fingers, as far as they've swiped, up to the point where letting go lands
  // in Active projects, and fills the ring. While your fingers stay down past it, the page only gives a little;
  // letting go takes it the whole way (Keller, Dec 4).
  const hand = Math.min(into, LAND_AT) * navWide
  const rest = into > LAND_AT ? (into - LAND_AT) / (1 - LAND_AT) : 0
  const push = hand + rest * (HOLD_GIVE + free * (room - hand - HOLD_GIVE))
  // How far it has gone, for what follows the page.
  const far = Math.min(into, LAND_AT) + (into - Math.min(into, LAND_AT)) * free
  sheet.style.transform = into > 0 ? `translateX(${push}px)` : ''
  if (r) {
    r.style.setProperty('--pull', String(Math.min(1, into / LAND_AT)))
    r.style.opacity = into > 0 ? String(Math.min(1, into * 8) * (into < 0.98 ? 1 : 1 - free)) : '0'
    r.style.transform = `translateY(-50%) translateX(${navWide + push - RING_SIZE - 12}px)`
    r.dataset.ready = String(into >= LAND_AT)
  }
  if (list) {
    // It opens over the project's page, which stays where it is and slides away to the right underneath.
    const h = far * at.list
    list.style.height = `${h}px`
    list.style.opacity = String(far)
    const row = list.parentElement?.querySelector<HTMLElement>('[data-all-row]')
    if (row) {
      row.style.height = far > 0 ? `${(1 - far) * at.row}px` : ''
      row.style.opacity = String(1 - Math.min(1, far * 2))
    }
    if (list.parentElement) list.parentElement.style.marginBottom = `${-(h - far * at.row)}px`
  }
  if (!board) return
  // Until you've landed, nothing on it takes clicks or focus.
  board.inert = into < 0.99
  // Out of the way, it's see-through rather than hidden, so its cards are already painted when a swipe shows them.
  // On a phone the page doesn't move aside; the cards fade in over it instead.
  board.style.opacity = into === 0 ? '0' : side ? '' : String(into)
  const apart = Math.min(1, push / room)
  // The cards keep clear of the ring at the page's edge until the ring has done its job.
  const edge = navWide + push - RING_ROOM * (1 - apart)
  if (at.top) {
    // The title comes in as the page uncovers it.
    at.top.style.opacity = side
      ? String(Math.max(0, Math.min(1, (edge - navWide) / TITLE_IN)))
      : String(apart)
  }
  for (const { el, left, wide } of at.cards) {
    if (!side) {
      el.style.transform = el.style.opacity = ''
      continue
    }
    // Each card waits at its own place, a little short of it, and comes in as the page uncovers it: it fades
    // in and slides the last bit home with your fingers.
    const shown = Math.max(0, Math.min(1, (edge - left) / (wide * 0.7)))
    const shift = -CARD_SLIDE * (1 - shown)
    el.style.transform = shift ? `translateX(${shift}px)` : ''
    el.style.opacity = shown < 1 ? String(shown) : ''
  }
}

// Rides the page's edge as you swipe into the overview and fills up; full means letting go lands there.
function PullRing({ ref }: { ref: Ref<HTMLDivElement> }) {
  // Drawn over the window, since the nav clips anything outside it.
  return createPortal(
    <div
      ref={ref}
      aria-hidden
      data-ready="false"
      className="group/ring pointer-events-none fixed top-1/2 left-0 z-50 flex size-8 items-center opacity-0 justify-center text-muted-foreground transition-[color] data-[ready=true]:text-foreground"
    >
      <svg viewBox="0 0 32 32" className="absolute inset-0 -rotate-90">
        <circle cx="16" cy="16" r="13" fill="none" strokeWidth="1.5" className="stroke-border" />
        <circle
          cx="16"
          cy="16"
          r="13"
          fill="none"
          strokeWidth="1.5"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1"
          className="stroke-current"
          style={{ strokeDashoffset: 'calc(1 - var(--pull, 0))' }}
        />
      </svg>
      <Maximize2 className="size-3.5 transition-transform group-data-[ready=true]/ring:scale-110" />
    </div>,
    document.body
  )
}

// The window's own buttons sit in this strip on the desktop app; the web app shows the mark and Search there.
function TitleStrip() {
  const { setSearchOpen } = useStore()
  const web = platform.kind === 'web'
  return (
    <div data-title-bar className="flex h-(--titlebar-h) shrink-0 items-center px-2.5">
      {!platform.titleBar && <WhyspaceMark className="w-[20px]" />}
      {web && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Search"
                onClick={() => setSearchOpen(true)}
                className="-mr-2.5 ml-auto text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
              />
            }
          >
            <Search />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            Search
            <span className="ml-1.5 opacity-60">⌘K</span>
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}

// Search (desktop), Today, Bobbin, Chats and All projects on paper: the level above your projects.
const TRAY_ROW =
  'rounded-nav-tray-inner hover:bg-sidebar aria-[current=page]:bg-sidebar aria-[current=page]:hover:bg-sidebar'
function PinnedTray({ route, list }: { route: string[]; list: Ref<HTMLDivElement> }) {
  const { setSearchOpen } = useStore()
  const unread = Object.values(useUnread()).reduce((a, n) => a + n, 0)
  return (
    <div className="relative z-10 flex shrink-0 flex-col gap-0.5 rounded-sheet bg-background p-(--nav-tray-pad)">
      {platform.kind !== 'web' && (
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="mb-0.5 flex h-(--nav-row-h) shrink-0 items-center gap-2.5 rounded-nav-tray-inner bg-sidebar px-2.5 text-sm text-muted-foreground outline-none focus-ring"
        >
          <Search className="size-4" />
          <span className="flex-1 text-left">Search</span>
          <kbd className="font-sans text-xs opacity-80">⌘K</kbd>
        </button>
      )}
      <NavRow
        icon={<DateGlyph day={new Date().getDate()} />}
        label="Today"
        active={route[0] === 'today' || route.length === 0}
        onClick={() => navigate('/today')}
        className={TRAY_ROW}
      />
      <NavRow
        icon={<DuetAvatar owner={ME.id} hop className="size-5" />}
        label="Bobbin"
        active={route[0] === 'duet'}
        onClick={() => navigate(lastDuetChat() ? `/duet/${lastDuetChat()}` : '/duet')}
        className={TRAY_ROW}
      />
      <NavRow
        icon={<MessageCircle className="size-4" />}
        label="Chats"
        active={route[0] === 'chats'}
        count={unread}
        onClick={() => navigate(lastChat() ? `/chats/${lastChat()}` : '/chats')}
        className={TRAY_ROW}
      />
      <div data-all-row className="overflow-hidden">
        <NavRow
          icon={<LayoutGrid className="size-4" />}
          label="All projects"
          active={route[0] === 'projects'}
          onClick={() => navigate('/projects')}
          className={TRAY_ROW}
        />
      </div>
      {/* In Active projects (Keller, Dec 4), All projects steps aside for a divider under Chats and a quiet
          subhead you can't click, with every project listed under it, all following your swipe. */}
      <div ref={list} className="h-0 overflow-hidden opacity-0">
        <div className="flex flex-col gap-0.5">
          <div className="mx-2.5 my-1.5 border-t" />
          <p className="px-2.5 pt-0.5 pb-1 text-xs text-muted-foreground">All projects</p>
          {MY_PROJECTS.filter((p) => !p.archived).map((p) => (
            <NavRow
              key={p.id}
              icon={<ProjectMark project={p.id} look="tile" className="size-5" />}
              label={p.name}
              active={route[0] === 'p' && route[1] === p.id}
              onClick={() => navigate(`/p/${p.id}/home`)}
              className={TRAY_ROW}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

// Where you last were in each project, so turning back to its page opens it there.
const lastIn = new Map<string, string>()

// Past this much of the way into Active projects, letting go lands there.
const LAND_AT = 0.5
// Fingers letting go faster than this many px per ms flick: the pages turn one page that way. Slower, they settle
// on the nearer page.
const FLICK_V = 0.3
// How quickly the spring brings the pages to rest (per second): higher is snappier.
const SPRING = 18
// A pause this long between wheel events starts a new swipe.
const NEW_SWIPE_MS = 250
// How far back your fingers' last moves count toward how fast they let go.
const SPEED_WINDOW_MS = 80
// Fingers still for this long have let go, when the trackpad doesn't say so with a glide.
const LIFT_MS = 90
// A swipe shorter than this, over at least this far, is a flick however its last moves went.
const QUICK_MS = 200
const QUICK_PX = 30
// How far the page gives past the ring while your fingers hold it, and how long it takes to go the rest of the way
// once they let go.
const HOLD_GIVE = 24
const LET_GO_MS = 320
// What the overview is called, at the top of the window beside the nav and on its dot.
const OVERVIEW = 'Active projects'
// Whether you've landed in Active projects. Only the page dots draw it, so landing re-draws them and nothing else.
const landed = (() => {
  let on = false
  const subs = new Set<() => void>()
  return {
    get: () => on,
    set: (next: boolean) => {
      if (next === on) return
      on = next
      subs.forEach((f) => f())
    },
    sub: (f: () => void) => {
      subs.add(f)
      return () => {
        subs.delete(f)
      }
    }
  }
})()
type Sizes = {
  navWide: number
  room: number
  sheet: HTMLElement
  side: boolean
  list: number
  row: number
  cards: { el: HTMLElement; left: number; wide: number }[]
  top: HTMLElement | null
}
// The pull ring's size, and the room the cards leave for it at the page's edge (a gap on each side).
const RING_SIZE = 32
const RING_ROOM = RING_SIZE + 24
// How far short of its place a card waits.
const CARD_SLIDE = 24
// How much of the page's way the title takes to come in.
const TITLE_IN = 200

// The projects, one page each, side by side, with Active projects before the first: swipe with two fingers, or
// tap a dot below. Opening a project elsewhere turns to its page.
function Pager({
  api,
  projects,
  page,
  onPage,
  follow,
  lead,
  onReach,
  onLead,
  onHold,
  dots,
  render
}: {
  api: Ref<PagerApi>
  projects: Project[]
  page: number
  onPage: (i: number) => void
  follow?: string
  /** Active projects' page, before the first project. */
  lead: ReactNode
  /** How far into Active projects the pages are: 0 on the first project, 1 there. */
  onReach: (into: number) => void
  /** Your fingers went down on the trackpad, or let go. */
  onHold: (down: boolean) => void
  /** Landed on Active projects. */
  onLead: () => void
  /** The page dots, painted as the pages move. */
  dots: RefObject<HTMLDivElement | null>
  render: (p: Project) => ReactNode
}) {
  const view = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const engine = useRef<ReturnType<typeof runPager> | null>(null)
  const startAt = useRef(page + 1)
  useLayoutEffect(() => {
    if (!view.current || !track.current) return
    const run = runPager(view.current, track.current, startAt.current, {
      onReach,
      onHold,
      onLead,
      onPage,
      dots
    })
    engine.current = run
    return () => {
      run.stop()
      engine.current = null
    }
  }, [onReach, onHold, onLead, onPage, dots])
  useImperativeHandle(
    api,
    () => ({
      go: (k: number) => engine.current?.go(k),
      at: () => engine.current?.at() ?? startAt.current,
      leave: (k: number) => engine.current?.leave(k)
    }),
    []
  )
  // Turn to a page picked elsewhere (a project you opened), unless a swipe is under way.
  useEffect(() => {
    startAt.current = page + 1
    engine.current?.follow(page + 1)
  }, [page])
  useEffect(() => {
    const at = projects.findIndex((p) => p.id === follow)
    if (at >= 0) onPage(at)
    // Only when you open another project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow])
  // The pages bleed to the nav's edges while they slide, and each page pads itself back in.
  const sheet =
    'h-full w-full shrink-0 overflow-y-auto px-2 will-change-transform [scrollbar-width:none]'
  return (
    <div ref={view} data-pager className="-mx-2 min-h-0 flex-1 touch-pan-y overflow-clip">
      <div ref={track} data-pager-track className="flex h-full will-change-transform">
        <section aria-label={OVERVIEW} className={sheet}>
          {lead}
        </section>
        {projects.map((p) => (
          <section key={p.id} aria-label={p.name} className={sheet}>
            {render(p)}
          </section>
        ))}
      </div>
    </div>
  )
}
export type PagerApi = {
  /** Turn to page k (0 is Active projects, 1 the first project). */
  go: (k: number) => void
  /** Where the pages are, in pages. */
  at: () => number
  /** Out of Active projects to page k, unless a swipe or a turn is already taking it somewhere. */
  leave: (k: number) => void
}

// The pager's motion (Keller, Dec 4). The nav moves the pages itself rather than leaving it to the browser's
// scrolling, whose glide after a flick sails past pages. While your fingers are on the trackpad (or the screen), the
// pages follow them exactly. The moment they let go, the trackpad's glide is ignored: a quick flick turns one page
// in its direction, a slow let-go settles on the nearer page, and a long drag that crossed pages lands where your
// fingers left it. One spring takes the pages there, starting at the speed your fingers had and coming to rest on
// the page without ever going past it.
function runPager(
  view: HTMLElement,
  track: HTMLElement,
  start: number,
  on: {
    onReach: (into: number) => void
    onHold: (down: boolean) => void
    onLead: () => void
    onPage: (i: number) => void
    dots: RefObject<HTMLDivElement | null>
  }
) {
  const sections = (): HTMLElement[] => [...track.children] as HTMLElement[]
  let w = view.clientWidth || 1
  let x = start * w
  let reached = -1
  const last = (): number => Math.max(0, sections().length - 1) * w
  const show = (): void => {
    track.style.transform = `translate3d(${-x}px, 0, 0)`
    // A page fades as it slides away and the next fades in, instead of being cut off at the nav's edges.
    sections().forEach((c, k) => {
      const d = Math.abs(k * w - x) / w
      c.style.opacity = d < 0.005 ? '' : String(Math.max(0, 1 - d * 1.4))
    })
    paintDots(on.dots.current, x / w)
    const into = Math.max(0, Math.min(1, 1 - x / w))
    if (into !== reached) {
      reached = into
      on.onReach(into)
    }
  }

  // The spring: x(t) = to + (x0 + (v0 + ωx0)t)e^(−ωt), critically damped, so it never rings. Its starting speed
  // is held to what still comes to rest without passing the page.
  let frame = 0
  let goal = -1
  const settle = (): void => {
    goal = -1
    const k = Math.round(x / w)
    if (k === 0) on.onLead()
    else on.onPage(k - 1)
  }
  const springTo = (k: number, v0: number): void => {
    cancelAnimationFrame(frame)
    const to = Math.max(0, Math.min(last(), k * w))
    goal = to / w
    const x0 = x - to
    if (Math.abs(x0) < 0.5) {
      x = to
      show()
      return settle()
    }
    let b = v0 + SPRING * x0
    if (b * x0 < 0) b = 0
    const begin = performance.now()
    const step = (now: number): void => {
      const t = (now - begin) / 1000
      const e = Math.exp(-SPRING * t)
      const off = (x0 + b * t) * e
      const speed = (b - SPRING * (x0 + b * t)) * e
      if (Math.abs(off) < 0.5 && Math.abs(speed) < 20) {
        x = to
        show()
        return settle()
      }
      x = to + off
      show()
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }

  // Your fingers. Each swipe is either sideways (the pages) or up and down (the list on the page), decided by its
  // first move and kept until it ends.
  let held = false
  let axis: 'x' | 'y' | '' = ''
  let prevAt = -Infinity
  let lift = 0
  let liftFrame = 0
  // When the last swipe was ended by its fingers going still (not by a glide), and when its last move came.
  let stillAt = -Infinity
  let lastMove = -Infinity
  let moves: { t: number; d: number }[] = []
  // The page a turn was still heading to when your fingers came back, so a second flick goes one past it.
  let aim = -1
  const grab = (t: number): void => {
    cancelAnimationFrame(frame)
    // Moves that come right after fingers seemed to go still are the same swipe, held up by a busy moment, so
    // they don't count as a second flick.
    aim = t - lastMove < LIFT_MS * 2 && stillAt >= lastMove ? -1 : goal
    goal = -1
    held = true
    moves = []
    on.onHold(true)
  }
  const drag = (d: number, t: number): void => {
    // Past the first or last page, the pages give less and less.
    const out = x < 0 || x > last() ? 0.35 : 1
    x += d * out
    moves.push({ t, d })
    if (moves.length > 12) moves.shift()
    show()
  }
  const letGo = (): void => {
    if (!held) return
    held = false
    clearTimeout(lift)
    cancelAnimationFrame(liftFrame)
    on.onHold(false)
    const end = moves.at(-1)?.t ?? 0
    const late = moves.filter((m) => m.t >= end - SPEED_WINDOW_MS)
    const span = late.length ? Math.max(16, end - late[0].t + 16) : 1
    let v = late.reduce((sum, m) => sum + m.d, 0) / span
    // A short, quick swipe is a flick too, even when a busy moment made its last moves look slow.
    const all = moves.reduce((sum, m) => sum + m.d, 0)
    if (
      moves.length &&
      end - moves[0].t < QUICK_MS &&
      Math.abs(all) > QUICK_PX &&
      Math.sign(all) !== -Math.sign(v)
    )
      v = Math.sign(all) * Math.max(Math.abs(v), FLICK_V)
    const at = x / w
    const k =
      Math.abs(v) < FLICK_V
        ? Math.round(at)
        : v > 0
          ? Math.max(Math.floor(at + 0.001), aim > at ? aim : -Infinity) + 1
          : Math.min(Math.ceil(at - 0.001), aim >= 0 && aim < at ? aim : Infinity) - 1
    aim = -1
    springTo(k, v * 1000)
  }

  let gliding = false
  const onWheel = (e: WheelEvent): void => {
    const glide = (e as WheelEvent & { momentum?: boolean }).momentum === true
    // Fingers after a glide, or after a pause, start a new swipe.
    if (!glide && (gliding || e.timeStamp - prevAt > NEW_SWIPE_MS)) axis = ''
    gliding = glide
    prevAt = e.timeStamp
    const still = e.deltaX === 0 && e.deltaY === 0
    if (!axis) {
      if (glide || still) return
      axis = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? 'x' : 'y'
    }
    if (axis !== 'x') return
    e.preventDefault()
    // The glide after you let go, or fingers that lift without moving, end the swipe.
    if (glide || still) return letGo()
    if (!held) grab(e.timeStamp)
    drag(e.deltaX, e.timeStamp)
    // Where the trackpad doesn't mark its glide, fingers that stop moving have let go.
    lastMove = e.timeStamp
    clearTimeout(lift)
    cancelAnimationFrame(liftFrame)
    // After the wait, one more frame, so moves held up by a busy moment arrive first and keep the swipe going.
    lift = window.setTimeout(() => {
      liftFrame = requestAnimationFrame(() => {
        if (performance.now() - lastMove < LIFT_MS) return
        stillAt = lastMove
        letGo()
      })
    }, LIFT_MS)
  }

  // A finger on a touch screen.
  let touch: { id: number; x: number; y: number } | null = null
  const onDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' || touch) return
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY }
    axis = ''
  }
  const onMove = (e: PointerEvent): void => {
    if (!touch || e.pointerId !== touch.id) return
    const dx = e.clientX - touch.x
    if (!axis) {
      const dy = e.clientY - touch.y
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
      axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (axis === 'x') {
        view.setPointerCapture(e.pointerId)
        grab(e.timeStamp)
      }
    }
    if (axis !== 'x') return
    drag(-(e.clientX - touch.x), e.timeStamp)
    touch.x = e.clientX
  }
  const onUp = (e: PointerEvent): void => {
    if (!touch || e.pointerId !== touch.id) return
    touch = null
    if (axis === 'x') letGo()
  }

  // A new width keeps you on the same page.
  const resize = new ResizeObserver(() => {
    const now = view.clientWidth
    if (!now || now === w) return
    x = (x / w) * now
    w = now
    show()
  })
  resize.observe(view)
  view.addEventListener('wheel', onWheel, { passive: false })
  view.addEventListener('pointerdown', onDown)
  view.addEventListener('pointermove', onMove)
  view.addEventListener('pointerup', onUp)
  view.addEventListener('pointercancel', onUp)
  show()

  return {
    go: (k: number): void => springTo(k, 0),
    at: (): number => x / w,
    /** The page shown changed elsewhere: go there, unless a swipe or a turn is already on its way. */
    follow: (k: number): void => {
      if (held || goal === k) return
      if (goal < 0 && Math.abs(x - k * w) < 0.5) return
      springTo(k, 0)
    },
    leave: (k: number): void => {
      if (held || goal >= 1 || x / w >= 1) return
      springTo(k, 0)
    },
    stop: (): void => {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(liftFrame)
      clearTimeout(lift)
      resize.disconnect()
      view.removeEventListener('wheel', onWheel)
      view.removeEventListener('pointerdown', onDown)
      view.removeEventListener('pointermove', onMove)
      view.removeEventListener('pointerup', onUp)
      view.removeEventListener('pointercancel', onUp)
    }
  }
}

// One project in the nav: its name, Home, your threads, and the rest folded away.
function ProjectColumn({
  project,
  route,
  showMore,
  onMore
}: {
  project: Project
  route: string[]
  showMore: boolean
  onMore: () => void
}) {
  const [creating, setCreating] = useState(false)
  const here = route[0] === 'p' && route[1] === project.id
  const onHome = here && route[2] !== 't' && route[2] !== 'settings'
  return (
    <div className="flex flex-col gap-0.5">
      <div className="group/project flex h-9 shrink-0 items-center gap-2.5 pr-1 pl-2.5">
        <ProjectMark project={project.id} look="tile" className="size-5" />
        <a
          href={`#/p/${project.id}/home`}
          className="min-w-0 flex-1 truncate text-sm font-medium outline-none focus-ring"
        >
          {project.name}
        </a>
        <ProjectMenu id={project.id} name={project.name} />
        <button
          type="button"
          onClick={() => setCreating(true)}
          aria-label={`New thread in ${project.name}`}
          className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      <a
        href={`#/p/${project.id}/home`}
        aria-current={onHome ? 'page' : undefined}
        className={NAV_ROW}
      >
        <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
          <House className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate">Home</span>
      </a>
      <ThreadRows project={project} route={route} showMore={showMore} onMore={onMore} />
      <NewThreadDialog projectId={project.id} open={creating} onOpenChange={setCreating} />
    </div>
  )
}

// Your threads, with who's working in each; the others behind "N more threads".
function ThreadRows({
  project,
  route,
  showMore,
  onMore,
  onGo
}: {
  project: Project
  route: string[]
  showMore: boolean
  onMore: () => void
  onGo?: () => void
}) {
  const threads = useThreads(project.id)
  const tasks = useAllTasks()
  const mine = useMemo(() => myThreads(project.id, tasks), [project.id, tasks])
  const [yours, rest] = splitThreads(threads, mine)
  const open = (id: string) =>
    route[0] === 'p' && route[1] === project.id && route[2] === 't' && route[3] === id
  const row = (t: (typeof threads)[number], quiet?: boolean) => (
    <a
      key={t.id}
      href={`#/p/${project.id}/t/${t.id}`}
      onClick={onGo}
      aria-current={open(t.id) ? 'page' : undefined}
      className={cn(NAV_ROW, quiet && 'text-muted-foreground')}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        <ThreadIcon thread={t} className="size-4" />
      </span>
      <span className="min-w-0 flex-1 truncate">{t.name}</span>
      <Faces ids={peopleIn(project.id, t.id, tasks)} />
    </a>
  )
  return (
    <>
      {yours.map((t) => row(t))}
      {rest.length > 0 && (
        <>
          {showMore && rest.map((t) => row(t, true))}
          <button
            type="button"
            onClick={onMore}
            aria-expanded={showMore}
            className={cn(NAV_ROW, 'text-muted-foreground')}
          >
            <span className="flex size-5 shrink-0 items-center justify-center">
              {showMore ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
            </span>
            <span className="min-w-0 flex-1 truncate">
              {showMore
                ? 'Fewer threads'
                : `${rest.length} more ${rest.length === 1 ? 'thread' : 'threads'}`}
            </span>
          </button>
        </>
      )}
      {!threads.length && (
        <p className="px-2.5 py-1 text-sm text-muted-foreground">No threads yet.</p>
      )}
    </>
  )
}

function Faces({ ids, max = 3 }: { ids: string[]; max?: number }) {
  if (!ids.length) return null
  return (
    <span className="flex shrink-0 -space-x-1.5">
      {ids.slice(0, max).map((id) => (
        <PersonAvatar key={id} id={id} className="size-5 border border-background" />
      ))}
    </span>
  )
}

// Where you are among the pages (Keller, Dec 4): a dot for Active projects, then one per active project, centered
// under them, with Expand on the right. The page you're on stretches into a pill. Each page already shows its
// project's mark beside its name, so the dots stay plain. Tap one to turn there.
function PageDots({
  projects,
  page,
  onPage,
  onExpand,
  row
}: {
  projects: Project[]
  /** The project page showing, or -1 for the overview. */
  page: number
  /** The dots, which the swipe paints as it goes. */
  row: RefObject<HTMLDivElement | null>
  onPage: (i: number) => void
  onExpand: () => void
}) {
  const dots = [{ id: '', name: OVERVIEW }, ...projects]
  // Landing in Active projects marks its dot without drawing the painted dots again, which would hold up the
  // swipe's last frame.
  useEffect(() => {
    const mark = (): void => {
      row.current?.querySelectorAll('button').forEach((b, k) => {
        if (landed.get() ? k === 0 : k - 1 === page) b.setAttribute('aria-current', 'true')
        else b.removeAttribute('aria-current')
      })
    }
    mark()
    return landed.sub(mark)
  }, [page, row])
  return (
    <div className="mt-1 grid h-11 shrink-0 grid-cols-[1fr_auto_1fr] items-center">
      <span />
      <div ref={row} className="flex items-center">
        {dots.map((p, k) => {
          const i = k - 1
          return (
            <Tooltip key={p.id || 'overview'}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={p.name}
                    onClick={() => (i < 0 ? onExpand() : onPage(i))}
                    className="group/dot flex h-6 items-center justify-center px-1 outline-none focus-ring rounded-full"
                  />
                }
              >
                {p.id ? <Dot project={p.id} /> : <CardsDot />}
              </TooltipTrigger>
              <TooltipContent side="top">{p.name}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>
      <div className="flex justify-end">
        <ExpandToggle onExpand={onExpand} />
      </div>
    </div>
  )
}

// Opens Active projects, or closes it once you're there.
function ExpandToggle({ onExpand }: { onExpand: () => void }) {
  const expanded = useSyncExternalStore(landed.sub, landed.get)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label="Expand"
            aria-pressed={expanded}
            onClick={onExpand}
            className="group/expand flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring aria-[pressed=true]:bg-background aria-[pressed=true]:text-foreground"
          />
        }
      >
        {/* Both icons stay drawn and only one shows: swapping them, or the button's name, makes the browser
            restyle the whole window (the theme's :has() rules), which held up the swipe's last frame. */}
        <Maximize2 className="size-4 group-aria-pressed/expand:hidden" />
        <Minimize2 className="hidden size-4 group-aria-pressed/expand:block" />
      </TooltipTrigger>
      <TooltipContent side="top">{expanded ? 'Collapse' : 'Expand'}</TooltipContent>
    </Tooltip>
  )
}

// Active projects' dot (Keller, Dec 4): three painted dabs standing side by side, like its cards. They spread out and
// darken as you come to its page.
function CardsDot() {
  const id = 'page-dot-cards'
  const bars = [0, 1, 2].map((k) =>
    handPath(
      [
        [2 + k * 13, 2],
        [12 + k * 13, 2],
        [12 + k * 13, 18],
        [2 + k * 13, 18]
      ],
      { seed: 3 + k, radius: 3, wobble: 0.6 }
    )
  )
  return (
    <span
      aria-hidden
      data-dot="cards"
      className="relative flex h-2.5 w-3 text-foreground/25 group-hover/dot:text-foreground/40"
    >
      <svg viewBox="0 0 40 20" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <defs>
          <Paint id={id} level="soft" seed={4} />
        </defs>
        {bars.map((d) => (
          <path key={d} d={d} fill="currentColor" filter={`url(#${id})`} />
        ))}
        <g className="text-foreground/60" style={{ opacity: 'var(--on, 0)' }}>
          {bars.map((d) => (
            <path key={d} d={d} fill="currentColor" filter={`url(#${id})`} />
          ))}
        </g>
      </svg>
    </span>
  )
}

// A page dot, painted with the watercolor kit (Keller picked it, Dec 4): a small gray dab that grows into a longer
// stroke in its project's color as you come to its page.
function Dot({ project }: { project: string }) {
  const { color } = useProjectIcon(project)
  const id = `page-dot-${project}`
  const seed = (project.length % 5) + 2
  return (
    <span
      aria-hidden
      data-dot={project}
      className="relative flex h-2 w-2 items-center justify-center text-foreground/25 group-hover/dot:text-foreground/40"
    >
      <svg viewBox="0 0 16 16" className="size-2" style={{ opacity: 'calc(1 - var(--on, 0) * 2)' }}>
        <defs>
          <Paint id={id} level="soft" seed={seed} />
        </defs>
        <path
          d={handPath(
            [
              [2, 2],
              [14, 2],
              [14, 14],
              [2, 14]
            ],
            { seed, radius: 6, wobble: 0.8 }
          )}
          fill="currentColor"
          filter={`url(#${id})`}
        />
      </svg>
      <svg
        viewBox="0 0 40 16"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full"
        style={{ opacity: 'var(--on, 0)' }}
      >
        <path
          d={handPath(
            [
              [2, 2],
              [38, 2],
              [38, 14],
              [2, 14]
            ],
            { seed, radius: 6, wobble: 1.2 }
          )}
          fill={projectHex(color)}
          filter={`url(#${id})`}
        />
      </svg>
    </span>
  )
}

// The dots follow the swipe as it goes, not once it lands: each one grows and takes its color by how close the
// pages are to its own (0 is Active projects, 1 the first project).
function paintDots(row: HTMLElement | null, pos: number): void {
  if (!row) return
  row.querySelectorAll<HTMLElement>('[data-dot]').forEach((el, k) => {
    const on = Math.max(0, 1 - Math.abs(pos - k))
    const from = el.dataset.dot === 'cards' ? 3 : 2
    el.style.width = `calc(var(--spacing) * ${from + (5 - from) * on})`
    el.style.setProperty('--on', String(on))
  })
}

// Active projects: side by side beside the nav, as cards with the same rows so they line up.
// Where each card sits follows the swipe (`reach` in ActiveNav), so it has no motion of its own.
function Board({
  ref,
  projects,
  navW,
  route,
  more,
  onMore,
  onClose
}: {
  ref: Ref<HTMLDivElement>
  projects: Project[]
  navW: string
  route: string[]
  more: Record<string, boolean>
  onMore: (id: string) => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    window.addEventListener('hashchange', onClose)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', onClose)
    }
  }, [onClose])
  return createPortal(
    <div
      ref={ref}
      inert
      style={{ '--nav-w': navW || undefined, opacity: 0 } as CSSProperties}
      className="pointer-events-none fixed inset-y-0 right-0 left-0 z-50 flex flex-col overflow-hidden bg-sidebar pr-2 pb-2 pl-2 text-sidebar-foreground md:z-40 md:bg-transparent md:pl-(--nav-w)"
    >
      <div
        data-title-bar
        data-board-top
        className="pointer-events-auto flex h-(--titlebar-h) shrink-0 items-center justify-between pl-1"
      >
        <h1 className="type-heading">{OVERVIEW}</h1>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Collapse"
                onClick={onClose}
                className="text-muted-foreground"
              />
            }
          >
            <Minimize2 />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            Collapse
            <span className="ml-1.5 opacity-60">Esc</span>
          </TooltipContent>
        </Tooltip>
      </div>
      <div className="pointer-events-auto flex min-h-0 flex-1 snap-x gap-2 overflow-x-auto">
        {projects.map((p, i) => (
          <ProjectCard
            key={p.id}
            project={p}
            route={route}
            index={i}
            showMore={!!more[p.id]}
            onMore={() => onMore(p.id)}
          />
        ))}
        {!projects.length && (
          <p className="p-4 text-sm text-muted-foreground">Pin a project to see it here.</p>
        )}
      </div>
    </div>,
    document.body
  )
}

// One project, expanded. Every card has the same rows at the same heights: what changed since you looked, the
// threads, and who's working on what (two people; the rest fold into faces).
const SHOWN_NOW = 2
function ProjectCard({
  project,
  route,
  index,
  showMore,
  onMore
}: {
  project: Project
  route: string[]
  index: number
  showMore: boolean
  onMore: () => void
}) {
  const tasks = useAllTasks()
  const now = workingNow(project.id, tasks)
  const go = (path: string) => navigate(path)
  const { color } = useProjectIcon(project.id)
  return (
    <section
      data-card={project.id}
      aria-label={project.name}
      className="relative isolate grid overflow-hidden will-change-transform bg-(--panel-tint) [--muted-foreground:var(--muted-on-wash)]  min-w-(--active-card-w) flex-1 basis-(--active-card-w) snap-start grid-rows-[auto_auto_var(--active-since-h)_auto_minmax(0,1fr)_auto_var(--active-now-h)] rounded-sheet px-3 pb-3"
    >
      <CardWash color={projectWash(color)} seed={index + 3} />
      <header className="flex h-12 items-center gap-2.5 px-0.5">
        <ProjectMark project={project.id} look="tile" className="size-5" />
        <h2 className="min-w-0 flex-1 truncate type-heading">{project.name}</h2>
        <Faces ids={project.members} max={4} />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Open ${project.name}`}
          onClick={() => go(`/p/${project.id}/home`)}
          className="text-muted-foreground"
        >
          <ArrowUpRight />
        </Button>
      </header>
      <SinceYouLooked project={project} />
      <h3 className="px-0.5 pt-4 pb-1.5 type-caption text-muted-foreground">Threads</h3>
      <div className="flex min-h-0 flex-col gap-0.5 overflow-hidden">
        <ThreadRows project={project} route={route} showMore={showMore} onMore={onMore} />
      </div>
      <h3 className="px-0.5 pt-4 pb-1.5 type-caption text-muted-foreground">Working now</h3>
      <WorkingNow doing={now} projectId={project.id} />
    </section>
  )
}

// The project's color painted across the top of its card, fading out by --active-tint-reach (Keller, Dec 4):
// the watercolor kit's pigment, with its blooms and grain. The quiet words on the card go darker so they
// stay readable on it, as on Latest updates.
function CardWash({ color, seed }: { color: string; seed: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [[w, h], setSize] = useState<[number, number]>([0, 0])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) =>
      setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)])
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const id = `card-wash-${seed}`
  return (
    <div
      ref={box}
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-(--active-tint-reach) mask-b-from-30%"
    >
      {w > 0 && (
        <svg width={w} height={h} className="absolute inset-0">
          <defs>
            <Paint id={id} level="painted" seed={seed} />
          </defs>
          <path
            fill={color}
            filter={`url(#${id})`}
            d={handPath(
              [
                [-30, -30],
                [w + 30, -30],
                [w + 30, h + 30],
                [-30, h + 30]
              ],
              { seed, radius: 20, wobble: 4 }
            )}
          />
        </svg>
      )}
    </div>
  )
}

function SinceYouLooked({ project }: { project: Project }) {
  const artifacts = useArtifacts(project.id)
  const tasks = useAllTasks()
  const since = peekSinceOf(project.id)
  const updates = updatesOf(project.id, since, artifacts, tasks)
  const said = useUpdatesSentence(project.id, updates, false)
  const decisions = updates.changes.filter((c) => c.kind === 'decision').length
  const tied = updates.changes.filter((c) => c.kind === 'tied').length
  const counts = [
    decisions && `${decisions} ${decisions === 1 ? 'decision' : 'decisions'}`,
    updates.artifacts.length &&
      `${updates.artifacts.length} ${updates.artifacts.length === 1 ? 'artifact' : 'artifacts'}`,
    tied && `${tied} ${tied === 1 ? 'knot' : 'knots'} tied`
  ].filter(Boolean) as string[]
  return (
    <>
      <h3 className="flex justify-between px-0.5 pt-1 pb-1.5 type-caption text-muted-foreground">
        <span>Since you looked</span>
        <span>{sinceWords(since)}</span>
      </h3>
      <div className="flex min-h-0 flex-col justify-between gap-2 overflow-hidden rounded-lg bg-background p-3">
        <div className="flex min-h-0 gap-2.5">
          <PersonAvatar id={ME.id} agent className="size-6 shrink-0" />
          <div aria-live="polite" className="min-w-0 flex-1">
            {said.state === 'writing' ? (
              <div className="flex flex-col gap-2.5 py-1">
                <span className="sr-only">Your Bobbin is writing.</span>
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-3/5" />
              </div>
            ) : (
              <p className="line-clamp-3 text-sm">{said.text}</p>
            )}
          </div>
        </div>
        {hasUpdates(updates) && counts.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pl-8.5">
            {counts.map((c) => (
              <span
                key={c}
                className="rounded-md bg-sidebar px-2 py-0.5 type-caption text-muted-foreground"
              >
                {c}
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

function WorkingNow({ doing, projectId }: { doing: Doing[]; projectId: string }) {
  const threads = useThreads(projectId)
  const shown = doing.slice(0, SHOWN_NOW)
  const rest = doing.slice(SHOWN_NOW)
  const threadName = (part: string) => threads.find((t) => t.id === part)?.name
  return (
    <div className="flex min-h-0 flex-col overflow-hidden rounded-lg bg-background p-1">
      {shown.map((d) => (
        <div key={d.who} className="flex gap-2.5 rounded-md p-2">
          <PersonAvatar id={d.who} className="size-6 shrink-0" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate">
              <span className="font-medium">{d.who === ME.id ? 'You' : firstName(d.who)}</span>
              {threadName(d.part) && (
                <span className="text-muted-foreground"> in {threadName(d.part)}</span>
              )}
            </p>
            <p className="truncate">{d.text}</p>
          </div>
        </div>
      ))}
      {rest.length > 0 && (
        <div className="flex h-8 items-center gap-2 px-2 text-sm text-muted-foreground">
          <Faces ids={rest.map((d) => d.who)} />
          {rest.length} more
        </div>
      )}
      {!doing.length && (
        <p className="p-2 text-sm text-muted-foreground">No one is working here right now.</p>
      )}
    </div>
  )
}
