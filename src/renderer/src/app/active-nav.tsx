import {
  useCallback,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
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
  Columns3,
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
import { ME, firstName, useDataVersion, type Project } from '@/lib/workspace'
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
import { blobPath, handPath } from '@/components/brand/hand'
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

  // The overview (Keller, Dec 4) is a page to the left of your first project. Swiping into it pushes the page off
  // to the right, following your fingers, and a ring at the page's edge fills to the point where letting go lands
  // there; the cards then pan in. Swiping back closes it. The browser's own swiping does the following and snapping.
  const pageRef = useRef(shown)
  useEffect(() => {
    pageRef.current = shown
  }, [shown])
  const box = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const [board, setBoard] = useState<'off' | 'on' | 'closing'>('off')
  const reach = useCallback((into: number) => {
    const nav = navRef.current
    const shell = nav?.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')
    const sheet = shell?.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')
    if (!nav || !shell || !sheet) return
    // The page's edge moves with your fingers, as far as they've swiped, up to the point where letting go lands
    // in the overview (Keller, Dec 4). Past it, the rest of the swipe takes the page the whole way.
    const hand = Math.min(into, LAND_AT) * nav.offsetWidth
    const rest = into > LAND_AT ? (into - LAND_AT) / (1 - LAND_AT) : 0
    const push = hand + rest * (shell.clientWidth - nav.offsetWidth - hand)
    sheet.style.transform = into > 0 ? `translateX(${push}px)` : ''
    const r = ring.current
    if (!r) return
    r.style.setProperty('--pull', String(Math.min(1, into / LAND_AT)))
    r.style.opacity = into > 0 && into < 0.98 ? String(Math.min(1, into * 8)) : '0'
    r.style.transform = `translateY(-50%) translateX(calc(${nav.offsetWidth + push}px - 100% - 12px))`
    r.dataset.ready = String(into >= LAND_AT)
  }, [])
  // Leaving the demo puts the page back where it was.
  useEffect(() => () => reach(0), [reach])
  const open = useCallback(() => {
    setNavW(navRef.current ? `${navRef.current.offsetWidth}px` : '')
    setBoard('on')
  }, [])
  const close = useCallback((back: boolean) => {
    setBoard((b) => (b === 'on' ? 'closing' : b))
    const el = box.current
    if (back && el)
      el.scrollTo({ left: el.clientWidth * (pageRef.current + 1), behavior: 'smooth' })
  }, [])
  // Swiping back from the overview closes the cards as soon as it starts.
  const onReach = useCallback(
    (into: number) => {
      reach(into)
      // The cards come in as the page leaves, without waiting for the swipe to settle.
      if (into >= 0.99) open()
      else if (into < 0.98) setBoard((b) => (b === 'on' ? 'closing' : b))
    },
    [reach, open]
  )
  useEffect(() => {
    if (board !== 'closing') return
    const t = window.setTimeout(() => setBoard('off'), CLOSE_MS)
    return () => window.clearTimeout(t)
  }, [board])

  return (
    <Sidebar className="z-30">
      <SidebarContent className="flex-row gap-0">
        <nav
          ref={navRef}
          aria-label="Main"
          className="flex w-full shrink-0 flex-col px-2 pb-2 md:w-(--nav-w)"
        >
          <TitleStrip />
          <PinnedTray route={route} />
          <div className="mt-3.5 flex min-h-0 flex-1 flex-col">
            {projects.length ? (
              <Pager
                scroller={box}
                projects={projects}
                page={shown}
                onPage={setPage}
                follow={onProject}
                onReach={onReach}
                onLead={open}
                lead={
                  <OverviewColumn
                    projects={projects}
                    onPick={(i) => {
                      close(false)
                      setPage(i)
                    }}
                  />
                }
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
              projects={projects}
              page={shown}
              expanded={board === 'on'}
              onPage={(i) => {
                if (board !== 'off') close(false)
                setPage(i)
              }}
              onExpand={() => {
                if (board === 'on') return close(true)
                box.current?.scrollTo({ left: 0, behavior: 'smooth' })
              }}
            />
          </div>
          <AccountFooter />
        </nav>
      </SidebarContent>
      <PullRing ref={ring} />
      {board !== 'off' && (
        <Board
          projects={projects}
          navW={navW}
          closing={board === 'closing'}
          route={route}
          more={more}
          onMore={toggleMore}
          onClose={() => close(true)}
        />
      )}
    </Sidebar>
  )
}

// Rides the page's edge as you swipe into the overview and fills up; full means letting go lands there.
function PullRing({ ref }: { ref: Ref<HTMLDivElement> }) {
  // Drawn over the window, since the nav clips anything outside it.
  return createPortal(
    <div
      ref={ref}
      aria-hidden
      data-ready="false"
      className="group/ring pointer-events-none fixed top-1/2 left-0 z-40 flex size-8 items-center opacity-0 justify-center text-muted-foreground transition-[color] data-[ready=true]:text-foreground"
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
function PinnedTray({ route }: { route: string[] }) {
  const { setSearchOpen } = useStore()
  const unread = Object.values(useUnread()).reduce((a, n) => a + n, 0)
  return (
    <div className="flex shrink-0 flex-col gap-0.5 rounded-sheet bg-background p-(--nav-tray-pad)">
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
      <NavRow
        icon={<LayoutGrid className="size-4" />}
        label="All projects"
        active={route[0] === 'projects'}
        onClick={() => navigate('/projects')}
        className={TRAY_ROW}
      />
    </div>
  )
}

// Past this much of the way into the overview, letting go lands there (the browser snaps to the nearer page).
const LAND_AT = 0.5
// How long the cards take to leave.
const CLOSE_MS = 200
// A swipe glides once GLIDE_STEPS steps in a row each get a little smaller (never by more than GLIDE_EASE of the
// one before), ending at most GLIDE_DROP of the first. Steps under GLIDE_MIN px are too slow for a flick. A pause
// of GLIDE_QUIET_MS ends the glide.
const GLIDE_STEPS = 6
const GLIDE_DROP = 0.92
const GLIDE_EASE = 0.7
const GLIDE_MIN = 6
const GLIDE_QUIET_MS = 140
// What the overview is called, at the top of its page in the nav.
const OVERVIEW = 'Overview'

// The projects, one page each, side by side, with the overview before the first: swipe with two fingers, or tap a
// mark below. The browser does the swiping: it follows your fingers, stops at every page (`snap-always`), and lands
// on the nearer one when you let go. Opening a project elsewhere turns to its page.
function Pager({
  scroller,
  projects,
  page,
  onPage,
  follow,
  lead,
  onReach,
  onLead,
  render
}: {
  scroller: RefObject<HTMLDivElement | null>
  projects: Project[]
  page: number
  onPage: (i: number) => void
  follow?: string
  /** The overview's page, before the first project. */
  lead: ReactNode
  /** How far into the overview the swipe is: 0 on the first project, 1 there. */
  onReach: (into: number) => void
  /** Landed on the overview. */
  onLead: () => void
  render: (p: Project) => ReactNode
}) {
  const pageRef = useRef(page)
  // Start on the page that's showing.
  useLayoutEffect(() => {
    const el = scroller.current
    el?.scrollTo({ left: el.clientWidth * (pageRef.current + 1), behavior: 'instant' })
  }, [scroller])
  // Turn to a page picked elsewhere (a mark, a project you opened).
  useEffect(() => {
    pageRef.current = page
    const el = scroller.current
    if (!el) return
    const left = el.clientWidth * (page + 1)
    if (Math.abs(el.scrollLeft - left) > 2) el.scrollTo({ left, behavior: 'smooth' })
  }, [page, scroller])
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let last = -1
    const onScroll = (): void => {
      const into = Math.max(0, Math.min(1, 1 - el.scrollLeft / el.clientWidth))
      if (into === last) return
      last = into
      onReach(into)
    }
    const onEnd = (): void => {
      const at = Math.round(el.scrollLeft / el.clientWidth) - 1
      if (at < 0) return onLead()
      if (at !== pageRef.current) {
        pageRef.current = at
        onPage(at)
      }
    }
    // A flick turns one page (Keller, Dec 4). The browser follows your fingers while they're down, but a trackpad's
    // glide after a quick flick can sail past several pages. So when the swipe starts to glide (its steps only get
    // smaller), the pager holds still and turns to the next page in that direction itself, then lets go once the
    // glide has died away. A long, steady drag never glides, so it keeps following your fingers across pages.
    let steps: number[] = []
    let lastAt = 0
    let held = false
    const glidingTo = (dx: number): number | null => {
      if (steps.length < GLIDE_STEPS) return null
      const first = steps[0]
      const last = steps[steps.length - 1]
      if (first < GLIDE_MIN || last > first * GLIDE_DROP) return null
      // A glide slows a little each step; fingers coming to a stop drop off sharply, and stay where they are.
      for (let i = 1; i < steps.length; i++)
        if (steps[i] > steps[i - 1] || steps[i] < steps[i - 1] * GLIDE_EASE) return null
      const at = el.scrollLeft / el.clientWidth
      return (dx > 0 ? Math.ceil(at + 0.02) : Math.floor(at - 0.02)) * el.clientWidth
    }
    const onWheel = (e: WheelEvent): void => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      if (e.timeStamp - lastAt > GLIDE_QUIET_MS) {
        steps = []
        if (held) {
          held = false
          el.style.overflowX = ''
        }
      }
      lastAt = e.timeStamp
      if (held) return
      steps = [...steps, Math.abs(e.deltaX)].slice(-GLIDE_STEPS)
      const to = glidingTo(e.deltaX)
      if (to === null) return
      held = true
      const left = Math.max(0, Math.min(to, el.scrollWidth - el.clientWidth))
      el.style.overflowX = 'hidden'
      el.scrollTo({ left, behavior: 'smooth' })
      // Let go once the glide's steps have stopped coming.
      const letGo = (): void => {
        if (performance.now() - lastAt < GLIDE_QUIET_MS) {
          window.setTimeout(letGo, GLIDE_QUIET_MS)
          return
        }
        held = false
        el.style.overflowX = ''
      }
      window.setTimeout(letGo, GLIDE_QUIET_MS)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scrollend', onEnd)
    el.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scrollend', onEnd)
      el.removeEventListener('wheel', onWheel)
      el.style.overflowX = ''
    }
  }, [scroller, onPage, onReach, onLead])
  useEffect(() => {
    const at = projects.findIndex((p) => p.id === follow)
    if (at >= 0) onPage(at)
    // Only when you open another project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow])
  // The pages bleed to the nav's edges while they slide, and each page pads itself back in.
  const sheet = 'w-full shrink-0 snap-start snap-always overflow-y-auto px-2 [scrollbar-width:none]'
  return (
    <div
      ref={scroller}
      className="-mx-2 flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none]"
    >
      <section aria-label={OVERVIEW} className={sheet}>
        {lead}
      </section>
      {projects.map((p) => (
        <section key={p.id} aria-label={p.name} className={sheet}>
          {render(p)}
        </section>
      ))}
    </div>
  )
}

// The overview's page in the nav: its name where a project's name sits, and your active projects.
function OverviewColumn({
  projects,
  onPick
}: {
  projects: Project[]
  onPick: (i: number) => void
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex h-9 shrink-0 items-center gap-2.5 pr-1 pl-2.5">
        <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
          <Columns3 className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{OVERVIEW}</span>
      </div>
      {projects.map((p, i) => (
        <button key={p.id} type="button" onClick={() => onPick(i)} className={NAV_ROW}>
          <ProjectMark project={p.id} look="tile" className="size-5" />
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
        </button>
      ))}
    </div>
  )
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

// Where you are among the pages (Keller, Dec 4): a dot for the overview, then one per active project, centered
// under them, with Expand on the right. The page you're on stretches into a pill. Each page already shows its
// project's mark beside its name, so the dots stay plain. Tap one to turn there.
function PageDots({
  projects,
  page,
  expanded,
  onPage,
  onExpand
}: {
  projects: Project[]
  /** The project page showing, or -1 for the overview. */
  page: number
  expanded: boolean
  onPage: (i: number) => void
  onExpand: () => void
}) {
  const look = new URLSearchParams(location.search).get('dots') ?? 'B' // MOCK until Keller picks: ?dots=A|B|C
  const dots = [{ id: '', name: OVERVIEW }, ...projects]
  return (
    <div className="mt-1 grid h-11 shrink-0 grid-cols-[1fr_auto_1fr] items-center">
      <span />
      <div className="flex items-center">
        {dots.map((p, k) => {
          const i = k - 1
          const on = expanded ? i === -1 : i === page
          return (
            <Tooltip key={p.id || 'overview'}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={p.name}
                    aria-current={on ? 'true' : undefined}
                    onClick={() => (i < 0 ? onExpand() : onPage(i))}
                    className="group/dot flex h-6 items-center justify-center px-1 outline-none focus-ring rounded-full"
                  />
                }
              >
                <Dot look={look} project={p.id} on={on} />
              </TooltipTrigger>
              <TooltipContent side="top">{p.name}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>
      <div className="flex justify-end">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={expanded ? 'Collapse' : 'Expand'}
                aria-pressed={expanded}
                onClick={onExpand}
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring aria-[pressed=true]:bg-background aria-[pressed=true]:text-foreground"
              />
            }
          >
            {expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </TooltipTrigger>
          <TooltipContent side="top">{expanded ? 'Collapse' : 'Expand'}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}

// MOCK: A gray pill, B the project's color, C painted.
function Dot({ look, project, on }: { look: string; project: string; on: boolean }) {
  const { color } = useProjectIcon(project || 'overview')
  const hex = project ? projectHex(color) : undefined
  if (look === 'C')
    return (
      <span
        className={cn(
          'relative flex h-2 items-center transition-[width] duration-200',
          on ? 'w-5' : 'w-2'
        )}
      >
        <svg
          viewBox={on ? '0 0 40 16' : '0 0 16 16'}
          preserveAspectRatio="none"
          className={cn('absolute inset-0 size-full', !on && 'text-foreground/25')}
        >
          <defs>
            <Paint id={`dot-${project || 'o'}`} level="soft" seed={(project.length % 5) + 2} />
          </defs>
          <path
            d={
              on
                ? handPath(
                    [
                      [2, 2],
                      [38, 2],
                      [38, 14],
                      [2, 14]
                    ],
                    { seed: project.length + 1, radius: 6, wobble: 1.2 }
                  )
                : blobPath(16, project.length + 3)
            }
            fill={on && hex ? hex : 'currentColor'}
            filter={`url(#dot-${project || 'o'})`}
          />
        </svg>
        <span className={cn('sr-only')}>{on ? 'Showing' : ''}</span>
      </span>
    )
  return (
    <span
      style={look === 'B' && on && hex ? { background: hex } : undefined}
      className={cn(
        'block h-1.5 rounded-full transition-[width,background-color] duration-200',
        on ? 'w-4 bg-foreground/70' : 'w-1.5 bg-foreground/20 group-hover/dot:bg-foreground/40'
      )}
    />
  )
}

// The overview: your active projects side by side beside the nav, as cards with the same rows so they line up. They
// pan in from the nav's edge one after another, and slip back into it when it closes.
function Board({
  projects,
  navW,
  closing,
  route,
  more,
  onMore,
  onClose
}: {
  projects: Project[]
  navW: string
  closing: boolean
  route: string[]
  more: Record<string, boolean>
  onMore: (id: string) => void
  onClose: () => void
}) {
  const cards = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    window.addEventListener('hashchange', onClose)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', onClose)
    }
  }, [onClose])
  useEffect(() => {
    if (!closing || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const all = [...(cards.current?.children ?? [])] as HTMLElement[]
    all.forEach((el, i) =>
      el.animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: `translateX(${-PAN_PX}px)`, opacity: 0 }
        ],
        {
          duration: CLOSE_MS - (all.length - 1 - i) * 20,
          delay: (all.length - 1 - i) * 20,
          easing: 'ease-in',
          fill: 'forwards'
        }
      )
    )
  }, [closing])
  return createPortal(
    <div
      style={navW ? ({ '--nav-w': navW } as CSSProperties) : undefined}
      className="fixed inset-y-0 right-0 left-0 z-50 flex flex-col overflow-hidden bg-sidebar pr-2 pb-2 pl-2 text-sidebar-foreground md:left-(--nav-w) md:z-40 md:pl-0"
    >
      <div data-title-bar className="flex h-(--titlebar-h) shrink-0 items-center justify-end">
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
      <div ref={cards} className="flex min-h-0 flex-1 snap-x gap-2 overflow-x-auto">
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
// The cards pan in from the left one after another, flat.
const PAN_MS = 420
const PAN_GAP_MS = 60
const PAN_PX = 48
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
  const card = useRef<HTMLElement>(null)
  const { color } = useProjectIcon(project.id)
  useEffect(() => {
    const el = card.current
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // From the nav's edge: as far left as the card sits from it, plus a little.
    const from =
      el.getBoundingClientRect().left - (el.parentElement?.getBoundingClientRect().left ?? 0)
    el.animate(
      [
        { transform: `translateX(${-from - PAN_PX}px)`, opacity: 0 },
        { transform: 'none', opacity: 1 }
      ],
      {
        duration: PAN_MS,
        delay: index * PAN_GAP_MS,
        easing: 'cubic-bezier(.2,.8,.2,1)',
        fill: 'backwards'
      }
    )
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <section
      ref={card}
      data-card={project.id}
      aria-label={project.name}
      className="relative isolate grid overflow-hidden bg-(--panel-tint) [--muted-foreground:var(--muted-on-wash)]  min-w-(--active-card-w) flex-1 basis-(--active-card-w) snap-start grid-rows-[auto_auto_var(--active-since-h)_auto_minmax(0,1fr)_auto_var(--active-now-h)] rounded-sheet px-3 pb-3"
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
