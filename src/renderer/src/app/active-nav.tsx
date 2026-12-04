import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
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
  Search,
  X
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
  const [listing, setListing] = useState(false)
  const [wide, setWide] = useState(false)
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

  // Pulling past the first project (Keller, Dec 4): the nav grows with your fingers and pushes the page's edge, its
  // rows staying at their width so the new room is empty. A ring at the page's edge fills up to the point where
  // letting go expands it; the cards are then thrown in. Short of it, the nav slides back.
  const ring = useRef<HTMLDivElement>(null)
  const [thrown, setThrown] = useState(false)
  const showPull = useCallback((px: number) => {
    const shell = navRef.current?.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')
    const r = ring.current
    if (!shell || !r) return
    const room = px <= PULL_FAR ? px : PULL_FAR + (px - PULL_FAR) * 0.3
    shell.style.setProperty('--sidebar-duration', '0ms')
    shell.style.setProperty('--sidebar-width', `calc(var(--nav-w) + ${room}px)`)
    r.style.setProperty('--pull', String(Math.min(1, px / PULL_FAR)))
    r.dataset.ready = String(px >= PULL_FAR)
  }, [])
  const endPull = useCallback((px: number) => {
    const shell = navRef.current?.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')
    if (ring.current) {
      ring.current.style.setProperty('--pull', '0')
      ring.current.dataset.ready = 'false'
    }
    if (!shell) return
    if (px < PULL_FAR) {
      shell.style.removeProperty('--sidebar-duration')
      shell.style.setProperty('--sidebar-width', 'var(--nav-w)')
      return
    }
    setNavW(navRef.current ? `${navRef.current.offsetWidth}px` : '')
    setThrown(true)
    setWide(true)
    // Under the cards, the nav goes back to its width at once.
    requestAnimationFrame(() => {
      shell.style.setProperty('--sidebar-width', 'var(--nav-w)')
      requestAnimationFrame(() => shell.style.removeProperty('--sidebar-duration'))
    })
  }, [])

  return (
    <Sidebar className="z-30">
      <SidebarContent className="flex-row gap-0">
        <nav
          ref={navRef}
          aria-label="Main"
          className="flex w-(--nav-w) shrink-0 flex-col px-2 pb-2"
        >
          <TitleStrip />
          <PinnedTray route={route} />
          <div className="mt-3.5 flex min-h-0 flex-1 flex-col">
            {listing ? (
              <AllProjects
                active={projects}
                onPick={(id) => {
                  const at = projects.findIndex((p) => p.id === id)
                  if (at >= 0) setPage(at)
                  setListing(false)
                  navigate(`/p/${id}/home`)
                }}
              />
            ) : projects.length ? (
              <Pager
                projects={projects}
                page={shown}
                onPage={setPage}
                follow={onProject}
                onPull={showPull}
                onPullEnd={endPull}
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
            <Switcher
              projects={projects}
              page={listing ? -1 : shown}
              listing={listing}
              onPage={(i) => {
                setListing(false)
                setPage(i)
              }}
              onList={() => setListing((on) => !on)}
              onExpand={() => {
                setNavW(navRef.current ? `${navRef.current.offsetWidth}px` : '')
                setThrown(false)
                setWide(true)
              }}
            />
          </div>
          <AccountFooter />
        </nav>
      </SidebarContent>
      <PullRing ref={ring} />
      {wide && (
        <Board
          projects={projects}
          navW={navW}
          thrown={thrown}
          route={route}
          more={more}
          onMore={toggleMore}
          onClose={() => setWide(false)}
          onAll={() => {
            setWide(false)
            setListing(true)
          }}
        />
      )}
    </Sidebar>
  )
}

// Fills as you pull the nav wider, at the page's edge in the room the pull opens; full means letting go expands it.
function PullRing({ ref }: { ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      aria-hidden
      data-ready="false"
      style={{ opacity: 'min(1, calc(var(--pull, 0) * 4))' }}
      className="group/ring pointer-events-none absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center text-muted-foreground transition-[color] data-[ready=true]:text-foreground"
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
    </div>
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

// Search (desktop), Today, Bobbin and Chats on paper: the level above your projects.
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
    </div>
  )
}

// The swipe between projects follows your fingers. Let go past this share of the nav's width (or flick) and it
// turns to that project; short of it, it slides back. How long the trackpad stays still counts as letting go.
const TURN_SHARE = 0.3
const FLICK = 28
const LET_GO_MS = 120
// How far you pull the nav past the first project before letting go expands it into cards.
const PULL_FAR = 120

// The projects, one page each, side by side: swipe with two fingers, or tap a mark below. Opening a project
// elsewhere turns to its page.
function Pager({
  projects,
  page,
  onPage,
  follow,
  render,
  onPull,
  onPullEnd
}: {
  projects: Project[]
  page: number
  onPage: (i: number) => void
  follow?: string
  render: (p: Project) => ReactNode
  /** Swiping on past the first project pulls the nav wider by this much; letting go says how far it got. */
  onPull: (px: number) => void
  onPullEnd: (px: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const pageRef = useRef(page)
  const count = projects.length
  // Where the strip sits: on its page, moved by how far your fingers have dragged it.
  const place = useCallback((drag: number, slide: boolean) => {
    const el = strip.current
    if (!el) return
    el.dataset.slide = slide ? 'true' : 'false'
    el.style.transform = `translateX(calc(${-pageRef.current * 100}% - ${drag}px))`
  }, [])
  useEffect(() => {
    pageRef.current = page
    place(0, true)
  }, [page, place])
  // A trackpad swipe moves the strip with your fingers. Once they lift, the swipe coasts on by itself: that part
  // is ignored, and the strip settles on the nearer project. Touch and mouse use the marks below.
  useEffect(() => {
    const el = box.current
    if (!el) return
    let drag = 0
    let pulling = false
    let held = false
    let coasting = false
    let peak = 0
    let fading = 0
    let last = 0
    let lastSize = 0
    let quiet: number | undefined
    const letGo = (): void => {
      if (!held) return
      held = false
      coasting = true
      if (pulling) {
        pulling = false
        const far = -drag
        drag = 0
        place(0, false)
        return onPullEnd(far)
      }
      const far =
        Math.abs(drag) > el.clientWidth * TURN_SHARE ||
        (Math.abs(drag) > el.clientWidth * 0.06 && peak >= FLICK)
      const next = far
        ? Math.min(count - 1, Math.max(0, pageRef.current + Math.sign(drag)))
        : pageRef.current
      drag = 0
      if (next !== pageRef.current) {
        pageRef.current = next
        onPage(next)
      }
      place(0, true)
    }
    const onWheel = (e: WheelEvent): void => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      const size = Math.abs(e.deltaX)
      // A new swipe: after a pause, or a push that grows again while the last one is still coasting.
      const fresh = e.timeStamp - last > LET_GO_MS || (coasting && size > lastSize * 2 && size > 12)
      const prev = lastSize
      last = e.timeStamp
      lastSize = size
      window.clearTimeout(quiet)
      quiet = window.setTimeout(() => {
        letGo()
        coasting = false
      }, LET_GO_MS)
      if (fresh) {
        coasting = false
        held = true
        drag = 0
        peak = 0
        fading = 0
      }
      if (coasting) return
      peak = Math.max(peak, size)
      // Steadily smaller pushes, well under the fastest one: the fingers have lifted.
      fading = size <= prev && size < peak * 0.5 ? fading + 1 : 0
      if (fading >= 3 && peak > 8) return letGo()
      drag = Math.max(-el.clientWidth * 1.5, Math.min(el.clientWidth, drag + e.deltaX))
      // Past the first project the nav itself gets pulled wider; past the last it gives, but only a little.
      if (drag < 0 && pageRef.current === 0) {
        pulling = true
        place(0, false)
        return onPull(-drag)
      }
      if (pulling) {
        pulling = false
        onPull(0)
      }
      place(drag > 0 && pageRef.current === count - 1 ? drag * 0.25 : drag, false)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      window.clearTimeout(quiet)
    }
  }, [count, onPage, onPull, onPullEnd, place])
  useEffect(() => {
    const at = projects.findIndex((p) => p.id === follow)
    if (at >= 0) onPage(at)
    // Only when you open another project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow])
  return (
    <div ref={box} className="flex min-h-0 flex-1 overflow-hidden">
      <div
        ref={strip}
        className="flex w-full min-w-0 data-[slide=true]:transition-transform data-[slide=true]:duration-300 data-[slide=true]:ease-out"
      >
        {projects.map((p) => (
          <section
            key={p.id}
            aria-label={p.name}
            className="w-full shrink-0 overflow-y-auto [scrollbar-width:none]"
          >
            {render(p)}
          </section>
        ))}
      </div>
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

// The marks of your active projects, then every project and Expand.
function Switcher({
  projects,
  page,
  listing,
  onPage,
  onList,
  onExpand
}: {
  projects: Project[]
  page: number
  listing: boolean
  onPage: (i: number) => void
  onList: () => void
  onExpand: () => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const mark = strip.current?.children[page] as HTMLElement | undefined
    mark?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [page])
  const square =
    'flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring aria-[pressed=true]:bg-background aria-[pressed=true]:text-foreground'
  return (
    <div className="mt-1 flex h-11 shrink-0 items-center gap-0.5">
      <div
        ref={strip}
        className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto [scrollbar-width:none]"
      >
        {projects.map((p, i) => (
          <Tooltip key={p.id}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={p.name}
                  aria-current={i === page ? 'true' : undefined}
                  onClick={() => onPage(i)}
                  className={cn(square, 'aria-[current=true]:bg-background')}
                />
              }
            >
              <ProjectMark project={p.id} look="tile" className="size-5" />
            </TooltipTrigger>
            <TooltipContent side="top">{p.name}</TooltipContent>
          </Tooltip>
        ))}
      </div>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label="All projects"
              aria-pressed={listing}
              onClick={onList}
              className={square}
            />
          }
        >
          {listing ? <X className="size-4" /> : <LayoutGrid className="size-4" />}
        </TooltipTrigger>
        <TooltipContent side="top">All projects</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <button type="button" aria-label="Expand" onClick={onExpand} className={square} />
          }
        >
          <Maximize2 className="size-4" />
        </TooltipTrigger>
        <TooltipContent side="top">Expand</TooltipContent>
      </Tooltip>
    </div>
  )
}

// Every project you're in, active ones first, with a box to find one.
function AllProjects({ active, onPick }: { active: Project[]; onPick: (id: string) => void }) {
  const [find, setFind] = useState('')
  const has = (p: Project) => p.name.toLowerCase().includes(find.trim().toLowerCase())
  const activeIds = new Set(active.map((p) => p.id))
  const others = MY_PROJECTS.filter((p) => !p.archived && !activeIds.has(p.id))
  const group = (label: string, list: Project[]) =>
    list.filter(has).length > 0 && (
      <>
        <p className="px-2.5 pt-2.5 pb-1 type-caption text-muted-foreground">{label}</p>
        {list.filter(has).map((p) => (
          <button key={p.id} type="button" onClick={() => onPick(p.id)} className={NAV_ROW}>
            <ProjectMark project={p.id} look="tile" className="size-5" />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
          </button>
        ))}
      </>
    )
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <label className="mx-0.5 mb-1 flex h-(--nav-row-h) shrink-0 items-center gap-2 rounded-lg border bg-background px-2.5 text-muted-foreground focus-within:border-ring">
        <Search className="size-4" />
        <input
          autoFocus
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Find a project"
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
        />
      </label>
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {group('Active', active)}
        {group('Other projects', others)}
        {!active.filter(has).length && !others.filter(has).length && (
          <p className="px-2.5 py-2 text-sm text-muted-foreground">No project by that name.</p>
        )}
      </div>
    </div>
  )
}

// Expanded: your active projects side by side across the window, as cards with the same rows so they line up.
function Board({
  projects,
  navW,
  thrown,
  route,
  more,
  onMore,
  onClose,
  onAll
}: {
  projects: Project[]
  navW: string
  /** Opened by pulling: the cards are thrown in rather than sliding in. */
  thrown: boolean
  route: string[]
  more: Record<string, boolean>
  onMore: (id: string) => void
  onClose: () => void
  onAll: () => void
}) {
  const cards = useRef<HTMLDivElement>(null)
  // While the cards fly in, the row doesn't clip them.
  const [landing, setLanding] = useState(thrown)
  useEffect(() => {
    if (!landing) return
    const t = window.setTimeout(() => setLanding(false), THROW_MS + projects.length * THROW_GAP_MS)
    return () => window.clearTimeout(t)
  }, [landing, projects.length])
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
      style={navW ? ({ '--nav-w': navW } as CSSProperties) : undefined}
      className="fixed inset-0 z-40 flex bg-sidebar text-sidebar-foreground"
    >
      <div className="flex w-(--nav-w) shrink-0 flex-col px-2 pb-2">
        <TitleStrip />
        <PinnedTray route={route} />
        <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                cards.current
                  ?.querySelector(`[data-card="${p.id}"]`)
                  ?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })
              }
              className={NAV_ROW}
            >
              <ProjectMark project={p.id} look="tile" className="size-5" />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
            </button>
          ))}
          <button type="button" onClick={onAll} className={cn(NAV_ROW, 'text-muted-foreground')}>
            <span className="flex size-5 shrink-0 items-center justify-center">
              <LayoutGrid className="size-4" />
            </span>
            <span className="min-w-0 flex-1 truncate">All projects</span>
          </button>
        </div>
        <AccountFooter />
      </div>
      <div className="flex min-w-0 flex-1 flex-col pr-2 pb-2">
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
        <div
          ref={cards}
          data-landing={landing || undefined}
          className="flex min-h-0 flex-1 snap-x gap-2 overflow-x-auto data-landing:overflow-visible"
        >
          {projects.map((p, i) => (
            <ProjectCard
              key={p.id}
              project={p}
              route={route}
              index={i}
              thrown={thrown}
              showMore={!!more[p.id]}
              onMore={() => onMore(p.id)}
            />
          ))}
          {!projects.length && (
            <p className="p-4 text-sm text-muted-foreground">Pin a project to see it here.</p>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

// One project, expanded. Every card has the same rows at the same heights: what changed since you looked, the
// threads, and who's working on what (two people; the rest fold into faces).
const SHOWN_NOW = 2
const THROW_MS = 620
const THROW_GAP_MS = 85
function ProjectCard({
  project,
  route,
  index,
  thrown,
  showMore,
  onMore
}: {
  project: Project
  route: string[]
  index: number
  thrown: boolean
  showMore: boolean
  onMore: () => void
}) {
  const tasks = useAllTasks()
  const now = workingNow(project.id, tasks)
  const go = (path: string) => navigate(path)
  // Thrown in from the left, one after another, landing with a little bounce.
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = card.current
    if (!thrown || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const at = el.getBoundingClientRect()
    el.animate(
      [
        {
          transform: `translate(${-at.left - at.width * 0.4}px, ${48 + index * 24}px) rotate(${index * 3 - 12}deg) scale(0.88)`,
          opacity: 0
        },
        { opacity: 1, offset: 0.3 },
        { transform: 'none', opacity: 1 }
      ],
      {
        duration: THROW_MS,
        delay: index * THROW_GAP_MS,
        easing: 'cubic-bezier(.22,1.25,.36,1)',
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
      style={thrown ? undefined : { animationDelay: `${index * 40}ms`, animationFillMode: 'both' }}
      className={cn(
        'grid min-w-(--active-card-w) flex-1 basis-(--active-card-w) snap-start grid-rows-[auto_auto_var(--active-since-h)_auto_minmax(0,1fr)_auto_var(--active-now-h)] rounded-sheet bg-(--panel-tint) px-3 pb-3',
        !thrown && 'animate-in duration-300 fade-in slide-in-from-left-6'
      )}
    >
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
