import {
  Fragment,
  useCallback,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
  useImperativeHandle,
  useSyncExternalStore,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type RefObject,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUpRight,
  ChevronDown,
  Pin,
  ChevronUp,
  House,
  LayoutGrid,
  ListTodo,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreHorizontal,
  Plus,
  Search,
  Shapes,
  Split
} from 'lucide-react'
import { WhyspaceMark } from '@/components/brand/logo'
import { ProjectMark } from '@/components/app/project-mark'
import { PersonAvatar } from '@/components/app/person'
import { Sidebar, SidebarContent } from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useIsMobile } from '@/hooks/use-mobile'
import { platform } from '@/lib/platform'
import { navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ME, MY_PROJECTS, useDataVersion, type Project } from '@/lib/workspace'
import { lastChat, useUnread } from './chats-model'
import { DuetAvatar } from './duet-avatar'
import { lastDuetChat } from './duet-state'
import { AccountFooter, DateGlyph, NAV_ROW, NavRow, ProjectMenu } from './main-nav'
import {
  NewThreadDialog,
  SUGGESTED_THREADS,
  ThreadIcon,
  ThreadMenu,
  ThreadRenameRow
} from './thread-ui'
import { pigmentOf } from './hifi-model'
import { inPinOrder, orderPinned, setPinned } from './pins'
import { moveThread, useThreads } from './threads'
import { useAllTasks } from './work'
import { BoardNeeds, BoardPeople, BoardSince, BoardToday } from './board-card'
import {
  hasSeen,
  markSeen,
  RANK,
  TOUR,
  tourStep,
  useOnboarding,
  useSeen,
  useTipTurn
} from './onboarding'
import { Hint } from './onboarding-hint'
import { Appear, useLoop } from './tour-loops'
import { OverviewExamples } from './overview-examples'
import {
  MARK_HEX,
  MARK_HUE,
  projectHex,
  projectWash,
  useProjectIcon
} from '@/components/app/project-icon'
import { mixHex } from '@/components/brand/tint'
import { Paint } from '@/components/brand/paint'
import { PaintedFill } from '@/components/brand/painted-fill'
import { handPath } from '@/components/brand/hand'
import {
  activeProjects,
  agentWorking,
  myThreads,
  pinnedProjects,
  peopleIn,
  splitThreads,
  workState
} from './active-model'

// The active-projects nav (Keller, Dec 3, a demo the debug tab switches on). Today, Bobbin and Chats sit on a paper
// tray a level above the projects. Below it, each of your active projects is a column of its threads, yours first;
// swipe sideways or tap a dot to switch. Swiping past the first project (or its dot) opens Active projects: your
// active projects side by side across the window as cards, with what changed since you looked, the threads, and
// who's working on what.

export function ActiveNav() {
  useDataVersion()
  const route = useRoute()
  // The nav's pages are your pinned projects (Keller, Dec 10): working in a project doesn't give it a page. The
  // ones you're working in show only in Active projects, beside the pinned ones.
  const pinned = pinnedProjects()
  const board = activeProjects()
  // A project you open that isn't pinned, from All projects or a card in Active projects say, visits (Keller,
  // Dec 10): it gets a page after the pinned ones, its dot past the divider, with a Pin button, until you leave it
  // by a swipe or anything else.
  const visitId = route[0] === 'p' ? route[1] : undefined
  const visiting =
    visitId && !pinned.some((p) => p.id === visitId)
      ? MY_PROJECTS.find((p) => p.id === visitId && !p.archived)
      : undefined
  const projects = visiting ? [...pinned, visiting] : pinned
  // With one project there's nothing to switch between (Keller, Dec 6, the onboarding plan): no dots, and a swipe
  // doesn't reach the overview, unless you're working in another project that Active projects would show.
  const single = projects.length < 2 && board.length < 2
  const { current, setNewProjectOpen } = useStore()
  // The expanded view draws over the whole window, outside the shell that sets the nav's width, so it takes it along.
  const navRef = useRef<HTMLElement>(null)
  // The nav itself, as a value too: on a phone it's a drawer, drawn anew each time it opens while this stays
  // mounted, so everything that measures or watches it starts again with the new one.
  const [navEl, setNavEl] = useState<HTMLElement | null>(null)
  const navMount = useCallback((el: HTMLElement | null) => {
    navRef.current = el
    setNavEl(el)
  }, [])
  const [navW, setNavW] = useState('')
  // The window's frame, where the nav's backdrop goes.
  const [shell, setShell] = useState<HTMLElement | null>(null)
  const onProject = route[0] === 'p' ? route[1] : undefined
  const routeKey = route.join('/')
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
  // comes in at the top, and the tray opens down to the dots to list every project. Swiping back runs it in reverse.
  // All of it follows the swipe, so a slow swipe scrubs it.
  //
  // How it moves (Keller, Dec 4, one rebuild): the pager is the one engine, holding one position, and everything
  // here is drawn from that position by `drawNav`. A frame only moves and fades things that are layers of their
  // own; heights, sizes and attributes change only once the pages come to rest.
  const pageRef = useRef(shown)
  useEffect(() => {
    pageRef.current = shown
  }, [shown])
  const pager = useRef<PagerApi>(null)
  const ring = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const dots = useRef<HTMLDivElement>(null)
  const layout = useRef<NavLayout | null>(null)
  const pageOrder = [...projects, ...board].map((p) => p.id).join()
  // The overview's first visit fills it with made-up projects until its tip is put away (Keller, Dec 6,
  // app/overview-examples.tsx). Not on a phone, like the swipe tips.
  const phone = useIsMobile()
  const firstVisit = !useSeen('overview') && !phone
  // Read once as the nav opens, again when the window, the nav or the projects change, and never while a frame is
  // drawn. Resizing the window or dragging the nav's edge reads it again before that frame is painted, so the page
  // and the cards never show at the size they had before.
  useLayoutEffect(() => {
    const nav = navRef.current
    const shell = frameOf(nav)
    const cardRow = boardRef.current?.querySelector<HTMLElement>('[data-card-row]')
    const read = (): void => {
      // The cards sit beside the nav in the same frame, not once React has heard its new width.
      if (nav) boardRef.current?.style.setProperty('--nav-w', `${nav.offsetWidth}px`)
      layout.current = measureLayout(
        navRef.current,
        boardRef.current,
        panel.current,
        ring.current,
        dots.current
      )
      pager.current?.redraw()
    }
    read()
    const ro = new ResizeObserver(read)
    if (shell) ro.observe(shell)
    if (nav) ro.observe(nav)
    // Where the row of cards is scrolled to, for where each card comes in the next time the page slides aside.
    const onScroll = (): void => {
      if (layout.current && cardRow) layout.current.scroll = cardRow.scrollLeft
    }
    cardRow?.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      ro.disconnect()
      cardRow?.removeEventListener('scroll', onScroll)
    }
    // The page is drawn anew for every page you open, so it's found again each time. Putting your pinned projects
    // in a new order moves their dots, so they're read again then too, and your own cards are once they take the
    // place of the overview's examples.
  }, [navEl, navW, pageOrder, routeKey, firstVisit])
  const draw = useCallback((pos: number, into: number, free: number): Frame => {
    // The page can be drawn anew without a new link, as a project you just made finishes loading: its frame is read
    // again, or the swipe would move the one that's gone and leave the new one in the way.
    if (layout.current && !layout.current.sheet.isConnected)
      layout.current = measureLayout(
        navRef.current,
        boardRef.current,
        panel.current,
        ring.current,
        dots.current
      )
    return layout.current ? drawNav(layout.current, pos, into, free) : []
  }, [])
  const ringOf = useCallback(() => layout.current?.ring ?? null, [])
  // Leaving the demo puts the page back as it was. While it's on, the nav doesn't cut its pages off at its edge
  // (Keller, Dec 4): the page beside it covers them (globals.css, `data-bleed`).
  useEffect(() => {
    const nav = navRef.current
    const box = nav?.closest<HTMLElement>('[data-slot="sidebar-container"]')
    box?.setAttribute('data-bleed', '')
    return () => {
      box?.removeAttribute('data-bleed')
      landed.set(false)
      headed.set(false)
      const sheet = frameOf(nav)?.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')
      if (sheet) sheet.style.willChange = sheet.style.zIndex = sheet.style.transform = ''
    }
  }, [navEl])
  // The cards are drawn ahead of time, hidden, so a swipe never waits for them; they take the nav's width along.
  useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const frame = nav.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')
    const ro = new ResizeObserver(() => {
      setNavW(`${nav.offsetWidth}px`)
      setShell(frame)
    })
    ro.observe(nav)
    return () => ro.disconnect()
  }, [navEl])
  // Turn to a project's page, from the overview too (which closes it, in reverse).
  const turnTo = (i: number) => {
    setPage(i)
    pager.current?.go(i + 1)
  }
  const close = () => {
    if ((pager.current?.into() ?? 0) === 0) return
    headed.set(false)
    pager.current?.leave(pageRef.current + 1)
  }
  // Turning to another project's page, by a swipe or a dot, opens that project on the page too: where you last were
  // in it, or its Home (Keller, Dec 4). Coming back to the page you were on, or following a project you opened
  // elsewhere, leaves the page as it is. So does switching while you're on a page above the projects (Today, Chats,
  // All projects, Settings): you stay there, and only the nav's card changes (Keller, Dec 7).
  const projectsRef = useRef(projects)
  useEffect(() => {
    projectsRef.current = projects
  })
  const open = useCallback((i: number) => {
    const p = projectsRef.current[i]
    // It goes by the page's link, not by the nav's page: a dot sets the nav's page before the turn opens anything.
    if (!p) return
    const now = window.location.hash.replace(/^#/, '')
    if (!now.startsWith('/p/') || now.startsWith(`/p/${p.id}/`)) return
    // A project that isn't one of the pages, opened from a card in Active projects say, stays open.
    if (!projectsRef.current.some((x) => now.startsWith(`/p/${x.id}/`))) return
    navigate(lastIn.get(p.id) ?? `/p/${p.id}/home`)
  }, [])
  // Once the pages come to rest: Active projects takes clicks only once you're in it, and the page you're on is
  // marked. Nothing of this changes while they move.
  // The backdrop takes the color of the page a swipe or a dot is headed for, the moment it's decided, and goes back
  // to the gray in Active projects. Otherwise it follows the page you're on.
  const [aim, setAim] = useState<{ at: number | null; from: number } | null>(null)
  const tintAt = aim && aim.from === shown ? aim.at : shown
  const aimAt = useCallback(
    (k: number) => setAim({ at: k > 0 ? k - 1 : null, from: pageRef.current }),
    []
  )
  const onRest = useCallback(
    (k: number) => {
      aimAt(k)
      const there = k === 0
      landed.set(there)
      headed.set(there)
      if (boardRef.current) boardRef.current.inert = !there
      // The project pages wait beside the nav, see-through, over the board's cards: while you're in Active
      // projects they're cut off at the nav's edge, so the cards take their own clicks and scrolls.
      const pages = navRef.current?.querySelector<HTMLElement>('[data-pager]')
      if (pages) pages.style.overflowX = there ? 'clip' : ''
      if (panel.current) {
        panel.current.inert = !there
        panel.current.style.pointerEvents = there ? 'auto' : ''
      }
      if (!there) {
        open(k - 1)
        setPage(k - 1)
      }
    },
    [open, aimAt, setPage]
  )
  // The page switches the moment a swipe or a dot decides where the pages go, not once they come to rest. Coming
  // out of Active projects, it opens once the page has slid back, since opening draws the page anew.
  const onAim = useCallback(
    (k: number) => {
      // Switching projects, or heading for the overview, is what the swipe tips teach, so they're done.
      if (k === 0) {
        markSeen('swipe-1')
        markSeen('swipe-2')
      } else if (k - 1 !== pageRef.current) markSeen('swipe-1')
      aimAt(k)
      headed.set(k === 0)
      // The project's page opens two frames later, once the turn is playing: drawing a whole page the moment you
      // let go held up the turn's first frames, and Safari showed it as a stutter (Keller, Dec 6).
      if (k > 0 && (pager.current?.into() ?? 0) === 0)
        requestAnimationFrame(() => requestAnimationFrame(() => open(k - 1)))
    },
    [open, aimAt]
  )
  // Anything else you open from the nav (Today, Bobbin, Chats, a thread) closes Active projects, which sits over
  // the page, so the page you opened shows. A project you opened turns to its own page instead.
  const lastRoute = useRef(routeKey)
  useEffect(() => {
    if (routeKey.startsWith('p/')) lastIn.set(routeKey.split('/')[1], `/${routeKey}`)
    if (lastRoute.current === routeKey) return
    lastRoute.current = routeKey
    close()
  }, [routeKey])

  return (
    <Sidebar className="z-30">
      {shell && createPortal(<NavBackdrop projects={projects} at={tintAt} />, shell)}
      <SidebarContent className="flex-row gap-0 overflow-visible">
        <nav
          ref={navMount}
          aria-label="Main"
          className="flex w-full shrink-0 flex-col px-2 pb-2 md:w-(--nav-w)"
        >
          <TitleStrip />
          <PinnedTray route={route} panel={panel} />
          <div data-pages className="mt-2 flex min-h-0 flex-1 flex-col">
            {projects.length ? (
              <Pager
                api={pager}
                projects={projects}
                first={single ? 1 : 0}
                page={shown}
                follow={onProject}
                draw={draw}
                ring={ringOf}
                onRest={onRest}
                onAim={onAim}
                onFollow={setPage}
                render={(p) => (
                  <ProjectColumn
                    visiting={p.id === visiting?.id}
                    project={p}
                    route={route}
                    showMore={!!more[p.id]}
                    onMore={() => toggleMore(p.id)}
                  />
                )}
              />
            ) : MY_PROJECTS.some((p) => !p.archived) || current?.limited ? (
              <p className="px-3.5 py-1 text-sm text-muted-foreground">
                Pin a project to keep it here.
              </p>
            ) : (
              // No projects yet: the space they'd take offers the first (Keller, Dec 6).
              <div className="flex flex-col px-(--nav-tray-pad)">
                <button
                  type="button"
                  onClick={() => setNewProjectOpen(true)}
                  className={pageRow('text-muted-foreground')}
                >
                  <span className="flex size-5 shrink-0 items-center justify-center">
                    <Plus className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">New project</span>
                </button>
              </div>
            )}
            {!single && (
              <PageDots
                row={dots}
                projects={projects}
                page={shown}
                onPage={turnTo}
                redraw={() => pager.current?.redraw()}
                onOverview={() => {
                  if (headed.get()) return close()
                  pager.current?.go(0)
                }}
              />
            )}
            {!single && <SwipeTips nav={navEl} pager={pager} count={pinned.length} />}
          </div>
          <div className="px-(--nav-tray-pad)">
            <AccountFooter />
          </div>
        </nav>
      </SidebarContent>
      <PullRing ref={ring} />
      <Board
        ref={boardRef}
        host={navEl?.closest<HTMLElement>('[data-slot=sidebar-wrapper]') ?? null}
        projects={board}
        navW={navW}
        examples={firstVisit}
        onClose={close}
      />
      <OverviewIntro on={firstVisit} nav={navEl} board={boardRef} />
    </Sidebar>
  )
}

// What a frame of the swipe into Active projects moves. Read once (and again if the window, the nav or the projects
// change), so a frame only moves things and never makes the browser lay the page out to answer.
type NavLayout = {
  navWide: number
  room: number
  sheet: HTMLElement
  side: boolean
  ring: { el: HTMLElement; arc: SVGElement; ready: HTMLElement; label: HTMLElement } | null
  panel: HTMLElement | null
  grow: {
    row: HTMLElement
    body: HTMLElement
    fill: HTMLElement
    cap: HTMLElement
    /** The tray's height below the top of All projects at rest, and once it has grown down to the dots. */
    from: number
    full: number
    round: number
  } | null
  board: HTMLElement | null
  tops: HTMLElement[]
  cards: { el: HTMLElement; left: number; wide: number }[]
  /** How far the row of cards is scrolled. */
  scroll: number
  dots: {
    button: HTMLElement
    mark: HTMLElement
    stroke: HTMLElement
    dab: HTMLElement | null
    icon: HTMLElement | null
    ink: HTMLElement | null
    rest: number
    full: number
    dabWide: number
  }[]
  dotsWide: number
  dotButton: number
  /** The hairline between your pinned projects' dots and the rest, and how many dots come before it. */
  divider: { el: HTMLElement; at: number } | null
}
// The window's frame, around the nav and the page. On a phone the nav is a drawer drawn outside it (Base UI's
// portal), so it's found in the document instead; without it nothing was measured, the dots weren't placed and
// Active projects never showed.
function frameOf(nav: HTMLElement | null | undefined): HTMLElement | null {
  return (
    nav?.closest<HTMLElement>('[data-slot="sidebar-wrapper"]') ??
    document.querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]')
  )
}
function measureLayout(
  nav: HTMLElement | null,
  board: HTMLElement | null,
  panel: HTMLElement | null,
  ring: HTMLElement | null,
  row: HTMLElement | null
): NavLayout | null {
  const shell = frameOf(nav)
  const sheet = shell?.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')
  if (!nav || !shell || !sheet) return null
  const navWide = nav.offsetWidth
  const side = matchMedia('(min-width: 768px)').matches
  // The page is kept on a layer of its own and over the cards, so a swipe starts moving it at once, uncovering the
  // cards as it goes, instead of painting it anew every frame.
  if (side) {
    sheet.style.willChange = 'transform'
    sheet.style.zIndex = '45'
  }
  // The tray grows down to the dots to list every project (Keller, Dec 4). Everything is sized here once at its
  // full height; the paper grows by stretching from the top with its rounded bottom riding the edge, and the list
  // fades in over it.
  const tray = panel?.parentElement
  const allRow = tray?.querySelector<HTMLElement>('[data-all-row]') ?? null
  const paper = tray?.querySelector<HTMLElement>('[data-tray-paper]')
  const dotsRow = row?.closest<HTMLElement>('[data-dots]')
  const pages = nav.querySelector<HTMLElement>('[data-pages]')
  let grow: NavLayout['grow'] = null
  tray?.removeAttribute('data-layers')
  if (panel && tray && allRow && paper && dotsRow && pages) {
    const gap = parseFloat(getComputedStyle(pages).marginTop) || 0
    const top = allRow.offsetTop
    const full = Math.max(
      0,
      dotsRow.getBoundingClientRect().top - tray.getBoundingClientRect().top - top - gap
    )
    for (const el of [panel, paper]) {
      el.style.top = `${top}px`
      el.style.height = `${full}px`
    }
    const body = paper.querySelector<HTMLElement>('[data-tray-body]')
    const fill = body?.firstElementChild as HTMLElement | null
    const cap = paper.querySelector<HTMLElement>('[data-tray-cap]')
    const head = tray.querySelector<HTMLElement>('[data-tray-top]')
    if (body && fill && cap && head) {
      head.style.height = `${top}px`
      tray.setAttribute('data-layers', '')
      grow = {
        row: allRow,
        body,
        fill,
        cap,
        from: tray.offsetHeight - top,
        full,
        round: cap.offsetHeight
      }
    }
  }
  // The dots sit side by side, each as wide as how close the pages are to its own, all moved by transforms.
  const dots = [...(row?.querySelectorAll<HTMLElement>('[data-dot]') ?? [])].flatMap((button) => {
    const mark = button.querySelector<HTMLElement>('[data-dot-mark]')
    const stroke = button.querySelector<HTMLElement>('[data-dot-stroke]')
    if (!mark || !stroke) return []
    const full = mark.offsetWidth
    const dab = button.querySelector<HTMLElement>('[data-dot-dab]')
    return [
      {
        button,
        mark,
        stroke,
        dab,
        icon: button.querySelector<HTMLElement>('[data-dot-icon]'),
        dabWide: dab?.offsetWidth ?? 0,
        ink: button.querySelector<HTMLElement>('[data-dot-ink]'),
        rest: (Number(button.dataset.rest) * full) / DOT_FULL,
        full
      }
    ]
  })
  const line = row?.querySelector<HTMLElement>('[data-dot-divider]')
  const divider = line ? { el: line, at: Number(line.dataset.at) } : null
  const dotsWide =
    dots.reduce((sum, d) => sum + d.rest + DOT_GAP, 0) +
    Math.max(0, ...dots.map((d) => d.full - d.rest)) +
    (divider ? DIVIDER_ROOM : 0)
  if (row) row.style.width = `${dotsWide}px`
  // Every card keeps its own width, whatever the window's (Keller, Dec 6): the row scrolls past what doesn't fit.
  const cardRow = board?.querySelector<HTMLElement>('[data-card-row]')
  const rowBox = cardRow?.getBoundingClientRect()
  const arc = ring?.querySelector<SVGElement>('[data-ring-arc]')
  const ready = ring?.querySelector<HTMLElement>('[data-ring-ready]')
  const label = ring?.querySelector<HTMLElement>('[data-ring-label]')
  return {
    navWide,
    room: shell.clientWidth - navWide,
    sheet,
    side,
    ring: ring && arc && ready && label ? { el: ring, arc, ready, label } : null,
    panel,
    grow,
    board,
    tops: [...(board?.querySelectorAll<HTMLElement>('[data-board-top]') ?? [])],
    // Where each card sits in the window with the row unscrolled. Read off the screen, since a group with a
    // hairline beside it is its cards' offset parent.
    cards: [...(cardRow?.querySelectorAll<HTMLElement>('[data-card]') ?? [])].map((el) => ({
      el,
      left:
        (cardRow?.offsetLeft ?? 0) +
        el.getBoundingClientRect().left -
        (rowBox?.left ?? 0) +
        (cardRow?.scrollLeft ?? 0),
      wide: el.offsetWidth
    })),
    scroll: cardRow?.scrollLeft ?? 0,
    dots,
    dotsWide,
    dotButton: dots[0]?.button.offsetWidth ?? 0,
    divider
  }
}

// Everything around the pages, for where they are: `pos` in pages (0 is Active projects), how far into Active
// projects (0 on the first project, 1 there), and `free`, how much of opening has played (0 while fingers that
// started on a project hold the pages, rising to 1 over LET_GO_MS once they let go past the ring, and 1 otherwise).
// Only moves and fades, and the same things every time.
function drawNav(at: NavLayout, pos: number, into: number, free: number): Frame {
  const { navWide, room, sheet, side } = at
  const f: Frame = []
  // The page's edge moves with your fingers, as far as they've swiped, up to the point where letting go lands
  // in Active projects, and fills the ring. While your fingers stay down past it, the page only gives a little;
  // letting go takes it the whole way (Keller, Dec 4).
  const hand = Math.min(into, LAND_AT) * navWide
  const rest = into > LAND_AT ? (into - LAND_AT) / (1 - LAND_AT) : 0
  const push = hand + rest * (HOLD_GIVE + played(free, 0, SLIDE) * (room - hand - HOLD_GIVE))
  f.push([sheet, { transform: into > 0 ? `translateX(${push}px)` : '' }])
  // While you pull, the room the page leaves shows only the ring and what letting go opens, in its middle; none of
  // Active projects shows until letting go has decided to open it (Keller, Dec 4).
  if (at.ring) {
    const gone = played(free, 0, RING_OUT)
    f.push([
      at.ring.el,
      {
        opacity: into > 0 ? String(clamp((push - RING_SIZE) / RING_FADE) * (1 - gone)) : '0',
        transform: `translateY(-50%) translateX(${navWide + push / 2 - RING_SIZE / 2}px)`
      }
    ])
    f.push([at.ring.label, { opacity: String(clamp((push - RING_LABEL_AT) / RING_FADE)) }])
    f.push([at.ring.arc, { strokeDashoffset: String(1 - Math.min(1, into / LAND_AT)) }])
    f.push([at.ring.ready, { opacity: into >= LAND_AT ? '1' : '0' }])
  }
  // Once it's opening, the tray grows down over the project's page, which slides away to the right underneath,
  // and All projects gives way to the list of every project. Leaving, they follow your fingers back.
  if (at.grow) {
    const { row, body, fill, cap, from, full, round } = at.grow
    const grown = into * played(free, 0.05, 0.65)
    const h = from + (full - from) * grown
    // The paper's body is uncovered rather than stretched: its window slides up by what's still hidden and the paper
    // slides down by as much, so it stays put and only moves are composited. Stretched, its hairline sides were
    // painted at a fraction of their width and went missing (Keller, Dec 5).
    const hidden = full - Math.max(0, h - round)
    f.push([row, { opacity: String(1 - Math.min(1, grown * 2)) }])
    f.push([body, { transform: `translateY(${-hidden}px)` }])
    f.push([fill, { transform: `translateY(${hidden}px)` }])
    f.push([cap, { transform: `translateY(${h - round}px)` }])
  }
  if (at.panel) {
    const shown = into * played(free, 0.3, 0.9)
    f.push([
      at.panel,
      { opacity: String(shown), transform: shown < 1 ? `translateY(${-(1 - shown) * 8}px)` : '' }
    ])
  }
  if (at.board) {
    // Out of the way, it's see-through rather than hidden, so its cards are already painted when a swipe shows
    // them. On a phone the page doesn't move aside; the cards fade in over it instead.
    f.push([at.board, { opacity: into === 0 ? '0' : side ? '' : String(into) }])
    const apart = Math.min(1, push / room)
    // The cards keep clear of the ring at the page's edge until the ring has done its job.
    const edge = navWide + push - RING_ROOM * (1 - apart)
    // The group labels come in as the page uncovers them.
    const t = side ? Math.max(0, Math.min(1, (edge - navWide) / TITLE_IN)) : apart
    at.tops.forEach((el) => f.push([el, { opacity: String(t * played(free, 0.25, 0.75)) }]))
    at.cards.forEach(({ el, left: unscrolled, wide }, k) => {
      // Each card waits at its own place, a little short of it, and comes in as the page uncovers it: it fades
      // in and slides the last bit home with your fingers.
      // A card that only peeks in at the window's edge, or sits past it until you scroll, is fully shown once the
      // page is all the way aside.
      const left = unscrolled - at.scroll
      const need = Math.max(1, Math.min(wide * 0.7, navWide + room - left))
      // Opening, they come in one after another once it's decided.
      const from = Math.min(0.6, 0.3 + k * 0.08)
      const shown =
        (!side || apart >= 1 ? 1 : Math.max(0, Math.min(1, (edge - left) / need))) *
        played(free, from, from + 0.4)
      const shift = -CARD_SLIDE * (1 - shown)
      f.push([
        el,
        {
          transform: shift ? `translateX(${shift}px)` : '',
          opacity: shown < 1 ? String(shown) : ''
        }
      ])
    })
  }
  // The dots follow the swipe as it goes, not once it lands: each one grows and takes its color by how close the
  // pages are to its own. They stay the size they were painted at and only stretch, so their watercolor is never
  // painted again.
  const wide = at.dots.map(
    (d, k) => d.rest + (d.full - d.rest) * Math.max(0, 1 - Math.abs(pos - k))
  )
  let x =
    (at.dotsWide -
      wide.reduce((sum, v) => sum + v + DOT_GAP, 0) -
      (at.divider ? DIVIDER_ROOM : 0)) /
    2
  at.dots.forEach((d, k) => {
    if (at.divider?.at === k) {
      f.push([at.divider.el, { transform: `translateX(${x + DOT_GAP / 2}px)` }])
      x += DIVIDER_ROOM
    }
    const on = Math.max(0, 1 - Math.abs(pos - k))
    const v = wide[k]
    f.push([d.button, { transform: `translateX(${x + (v + DOT_GAP - at.dotButton) / 2}px)` }])
    f.push([d.mark, { transform: `translateX(${(at.dotButton - v) / 2}px)` }])
    f.push([
      d.stroke,
      { transform: `scaleX(${v / d.full})`, opacity: d.dab || d.icon ? String(on) : '' }
    ])
    // A project's icon grows in the middle of its place, and comes up from a little faded.
    if (d.icon) {
      f.push([
        d.icon,
        {
          transform: `translateX(${(v - d.full) / 2}px) scale(${v / d.full})`,
          opacity: String(ICON_DIM + (1 - ICON_DIM) * on)
        }
      ])
    }
    if (d.dab) {
      f.push([
        d.dab,
        {
          transform: `translateX(${(v - d.dabWide) / 2}px)`,
          opacity: String(Math.max(0, 1 - on * 2))
        }
      ])
    }
    if (d.ink) f.push([d.ink, { opacity: String(on) }])
    x += v + DOT_GAP
  })
  return f
}

// Sits in the middle of the room the page leaves as you swipe into the overview, says what letting go opens, and
// fills up; full means letting go lands there.
function PullRing({ ref }: { ref: Ref<HTMLDivElement> }) {
  // Drawn over the window, since the nav clips anything outside it. Ready (full) is a second drawing on top that
  // fades in, rather than a new color, so nothing is restyled mid-swipe. The words below are drawn twice the same
  // way.
  const words = 'absolute top-full left-1/2 mt-2 w-24 -translate-x-1/2 text-center type-caption'
  return createPortal(
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed top-1/2 left-0 z-50 flex size-8 items-center justify-center text-muted-foreground opacity-0 will-change-[transform,opacity]"
    >
      <svg viewBox="0 0 32 32" className="absolute inset-0 -rotate-90">
        <circle cx="16" cy="16" r="13" fill="none" strokeWidth="1.5" className="stroke-border" />
        <circle
          data-ring-arc
          cx="16"
          cy="16"
          r="13"
          fill="none"
          strokeWidth="1.5"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset="1"
          className="stroke-current"
        />
      </svg>
      <Maximize2 className="size-3.5" />
      <span data-ring-label className={cn(words, 'opacity-0 will-change-[opacity]')}>
        Open {OVERVIEW}
      </span>
      <span
        data-ring-ready
        className="absolute inset-0 flex items-center justify-center text-foreground opacity-0 will-change-[opacity]"
      >
        <svg viewBox="0 0 32 32" className="absolute inset-0">
          <circle cx="16" cy="16" r="13" fill="none" strokeWidth="1.5" className="stroke-current" />
        </svg>
        <Maximize2 className="size-3.5 scale-110" />
        <span className={words}>Open {OVERVIEW}</span>
      </span>
    </div>,
    document.body
  )
}

// The window's own buttons sit in this strip on the desktop app; the web app shows the mark and Search there.
function TitleStrip() {
  const { setSearchOpen } = useStore()
  // Search is an icon at the right of this strip, level with the window's buttons (Keller, Dec 4), not a row of
  // its own in the tray.
  return (
    <div data-title-bar className="flex h-(--titlebar-h) shrink-0 items-center px-3.5">
      {!platform.titleBar && <WhyspaceMark className="w-[20px]" />}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Search"
              onClick={() => setSearchOpen(true)}
              className="-mr-3.5 ml-auto text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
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
    </div>
  )
}

// Search (desktop), Today, Bobbin, Chats and All projects on see-through paper: the level above your projects. The
// row you're on is near-white paper, with the tray's inner corners, here and on a project's page alike (Keller,
// Dec 5), with a hairline edge so it stands out on the paper cards (Keller, Dec 6).
const TRAY_ROW =
  'rounded-nav-tray-inner aria-[current=page]:bg-nav-selected aria-[current=page]:inset-ring aria-[current=page]:inset-ring-foreground/12 aria-[current=page]:hover:bg-nav-selected'
// A row on a project's page. (A function, since main-nav loads this file before NAV_ROW is set.)
const pageRow = (...more: (string | false)[]): string => cn(NAV_ROW, TRAY_ROW, ...more)
function PinnedTray({ route, panel }: { route: string[]; panel: Ref<HTMLDivElement> }) {
  const unread = Object.values(useUnread()).reduce((a, n) => a + n, 0)
  const live = MY_PROJECTS.filter((p) => !p.archived)
  const pinned = inPinOrder(live.filter((p) => p.pinned))
  const rest = live.filter((p) => !p.pinned)
  return (
    // Its paper and the hairline inside its edge are drawn by the layers below once the nav has measured how it
    // grows (`data-layers`), so nothing see-through lies on top of anything else; until then the tray draws its own.
    <div className="relative z-10 flex shrink-0 flex-col gap-0.5 rounded-sheet bg-nav-tray p-(--nav-tray-pad) inset-ring inset-ring-foreground/12 data-layers:bg-transparent data-layers:inset-ring-0">
      <div
        data-tray-top
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 hidden rounded-t-sheet border-x border-t border-foreground/12 bg-nav-tray in-data-layers:block"
      />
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
      {/* The paper the tray grows by, behind its rows, from the top of All projects down. At rest it's exactly the
          tray's own bottom. */}
      <div
        data-tray-paper
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -z-10 hidden in-data-layers:block"
      >
        <div
          data-tray-body
          className="absolute inset-x-0 top-0 h-full overflow-hidden will-change-transform"
        >
          <div className="absolute inset-0 border-x border-foreground/12 bg-nav-tray will-change-transform" />
        </div>
        <div
          data-tray-cap
          className="absolute inset-x-0 top-0 h-(--sheet-radius) rounded-b-sheet border-x border-b border-foreground/12 bg-nav-tray will-change-transform"
        />
      </div>
      <div data-all-row className="will-change-[opacity]">
        <NavRow
          icon={<LayoutGrid className="size-4" />}
          label="All projects"
          active={route[0] === 'projects'}
          onClick={() => navigate('/projects')}
          className={TRAY_ROW}
        />
      </div>
      {/* In Active projects (Keller, Dec 4), All projects gives way to a divider under Chats and a quiet subhead you
          can't click, with every project listed under it, down to the dots. It fades in as the tray grows. */}
      <div
        ref={panel}
        inert
        className="pointer-events-none absolute inset-x-0 flex flex-col px-(--nav-tray-pad) pb-(--nav-tray-pad) opacity-0 will-change-[transform,opacity]"
      >
        <div className="mx-2.5 my-1.5 shrink-0 border-t" />
        {/* Your pinned projects, then the rest (Keller, Dec 4), each with a dot while your agent works in it. */}
        <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none]">
          {[
            { title: 'Pinned', list: pinned },
            { title: 'All projects', list: rest }
          ].map(
            ({ title, list }) =>
              list.length > 0 && (
                <Fragment key={title}>
                  <p className="shrink-0 px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground first:pt-0.5">
                    {title}
                  </p>
                  {list.map((p) => (
                    <NavRow
                      key={p.id}
                      icon={<ProjectMark project={p.id} look="tile" className="size-5" />}
                      label={p.name}
                      active={route[0] === 'p' && route[1] === p.id}
                      end={<AgentDot project={p.id} />}
                      onClick={() => navigate(`/p/${p.id}/home`)}
                      className={cn(TRAY_ROW, 'shrink-0')}
                    />
                  ))}
                </Fragment>
              )
          )}
        </div>
      </div>
    </div>
  )
}

// The window's backdrop, behind the nav and around the page, takes the color of the project whose page the nav is
// on (Keller, Dec 5): the gray layer turned toward the project's hue, only as much as the gray is green, with a
// soft splash of its paint in the top left corner. Turning to another project's page crossfades to its color. Each
// project's is painted the first time it shows, and kept.
const SPLASH_PIGMENT = 0.12
function NavBackdrop({ projects, at }: { projects: Project[]; at: number | null }) {
  const on = at === null ? undefined : projects[at]?.id
  const [seen, setSeen] = useState<string[]>([])
  if (on && !seen.includes(on)) setSeen([...seen, on])
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {projects
        .filter((p) => seen.includes(p.id) || p.id === on)
        .map((p) => (
          <ProjectBackdrop key={p.id} project={p.id} on={p.id === on} />
        ))}
    </div>
  )
}
function ProjectBackdrop({ project, on }: { project: string; on: boolean }) {
  const { color } = useProjectIcon(project)
  const hue = MARK_HUE[color]
  return (
    <div
      className={cn(
        'absolute inset-0 transition-opacity duration-500 ease-out',
        on ? 'opacity-100' : 'opacity-0'
      )}
      style={{
        background:
          hue === null
            ? 'var(--color-layer)'
            : `oklch(from var(--color-layer) l var(--nav-tint-chroma) ${hue})`
      }}
    >
      <div className="absolute -top-16 -left-12 h-140 w-205 mask-r-from-35% mask-b-from-30%">
        <PaintedFill
          color={mixHex(MARK_HEX[color], projectWash(color), SPLASH_PIGMENT)}
          seed={11}
          radius={60}
          wobble={10}
          bleed={50}
        />
      </div>
    </div>
  )
}

// How fresh your work in a project is (Keller, Dec 6): the dot breathes while you or your AI tools are working there
// now, and stays a still gray for the rest of the 2 hours. Nothing when the project isn't active.
function AgentDot({ project }: { project: string }) {
  const state = workState(project)
  if (!state) return null
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      <span
        aria-hidden
        className={cn(
          'size-1.5 rounded-full',
          state === 'now' ? 'breathe-dot bg-foreground' : 'bg-muted-foreground/50'
        )}
      />
      <span className="sr-only">
        {state === 'now' ? 'Working here now' : 'Worked here in the last 2 hours'}
      </span>
    </span>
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
// A flick doesn't follow your fingers (Keller, Dec 4): on the trackpad the pages never move faster than this many
// px per ms, however fast your fingers go, and a flick's turn goes the rest of the way at this speed, easing to a
// stop over the last TURN_EASE_PX, so you see the switch. Slow pans stay under your fingers.
const TURN_V = 1.2
const TURN_EASE_PX = 48
// Fingers slower than this (px per ms) are panning: a flick after a pan carries on from where the pan took the pages.
const PAN_V = 0.5
// A pause this long between wheel events starts a new swipe, unless your fingers are still holding the pages.
const NEW_SWIPE_MS = 250
// How far (px) a swipe goes before it counts as sideways or up and down. Until then none of it reaches the browser,
// since a browser only lets the page stop a swipe if it stops the swipe's first event: one let through, even with
// no move in it, hands the rest to the browser, whose sideways swipe goes back a page while the nav turns too.
const AXIS_PX = 3
// How far back your fingers' last moves count toward how fast they let go.
const SPEED_WINDOW_MS = 80
// Fingers lifting off the trackpad: the desktop app hears it (lib/platform.ts) as a wheel event with no move this
// close to it. Until it first does, and as a last resort after, fingers still for a while have let go. The web app
// can't hear a lift, so there a long rest lets go too.
const LIFT_NEAR_MS = 40
const FIRST_LIFT_MS = 600
const SAFE_LIFT_MS = 5000
const WEB_LIFT_MS = 300
// A swipe shorter than this, over at least this far, is a flick however its last moves went.
const QUICK_MS = 200
const QUICK_PX = 30
// The trackpad's glide, where Chromium doesn't mark it: at least GLIDE_STEPS moves in a row, a frame or so apart,
// each a steady share of the one before (fingers slowing down are never this even), after a fast one. A glide
// is over after a pause this long, or this long after it began. Shorter pauses can be a busy moment holding the
// glide's moves up, so they don't count.
const GLIDE_STEPS = 6
const GLIDE_FROM_PX = 4
const TRAIL_GAP_MS = 600
const TRAIL_MAX_MS = 2000
// Safari (Keller, Dec 6) sends its moves in whole px, so a glide there repeats sizes (18 18 17 16 16 16 15) and
// never shows the even steps above. There, a glide is GLIDE_STEPS_COARSE moves in a row, a frame or so apart,
// that only ever shrink or hold, and lose between COARSE_LOSS_MIN and COARSE_LOSS_MAX of their size on the way.
// Fingers in Safari jitter from move to move, and fingers that hold their pace don't lose any.
const COARSE_WHEEL =
  typeof navigator !== 'undefined' &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/Chrome|Chromium|Electron|CriOS/.test(navigator.userAgent)
const GLIDE_STEPS_COARSE = 6
const COARSE_LOSS_MIN = 0.07
const COARSE_LOSS_MAX = 0.5
function coarseGlideIn(moves: { t: number; d: number }[]): number {
  const n = moves.length
  if (n < GLIDE_STEPS_COARSE) return 0
  const run = moves.slice(n - GLIDE_STEPS_COARSE)
  if (Math.abs(run[0].d) < GLIDE_FROM_PX) return 0
  for (let i = 1; i < run.length; i++) {
    const gap = run[i].t - run[i - 1].t
    if (gap < 3 || gap > 50) return 0
    if (run[i].d * run[0].d <= 0 || Math.abs(run[i].d) > Math.abs(run[i - 1].d)) return 0
  }
  const kept = Math.abs(run[run.length - 1].d) / Math.abs(run[0].d)
  return kept >= 1 - COARSE_LOSS_MAX && kept <= 1 - COARSE_LOSS_MIN ? GLIDE_STEPS_COARSE : 0
}
// How many of the last moves are a glide, or 0.
function glideIn(moves: { t: number; d: number }[]): number {
  if (COARSE_WHEEL) return coarseGlideIn(moves)
  const n = moves.length
  if (n < GLIDE_STEPS + 1) return 0
  const run = moves.slice(n - GLIDE_STEPS - 1)
  if (Math.abs(run[0].d) < GLIDE_FROM_PX) return 0
  const shares: number[] = []
  for (let i = 1; i < run.length; i++) {
    const gap = run[i].t - run[i - 1].t
    const share = run[i].d / run[i - 1].d
    if (gap < 3 || gap > 50 || !(share >= 0.78 && share <= 0.995)) return 0
    shares.push(share)
  }
  return Math.max(...shares) - Math.min(...shares) <= 0.08 ? GLIDE_STEPS : 0
}
// How far the page gives past the ring while your fingers hold it. Letting go past it plays opening over
// LET_GO_MS: the page goes the rest of the way in the first SLIDE of it and the ring fades in the first RING_OUT,
// while the tray, the title and the cards come in after (drawNav).
const HOLD_GIVE = 24
const LET_GO_MS = 560
const SLIDE = 0.57
const RING_OUT = 0.3
// How much of opening has played between a and b, eased out.
function played(free: number, a: number, b: number): number {
  return 1 - (1 - clamp((free - a) / (b - a))) ** 3
}
function clamp(v: number): number {
  return Math.max(0, Math.min(1, v))
}
// What the overview is called, at the top of the window beside the nav and on its dot.
const OVERVIEW = 'Projects overview'
// The swipe tips' nudge (Keller, Dec 8): how far the pages slide toward the next one, how long one nudge takes with
// its rests, where in it each move starts and ends, how each move slows to its end, and the pause before it plays
// again once the pages are back at rest.
const NUDGE_PX = 84
const NUDGE_MS = 2200
const NUDGE_AT = [0, 0.25, 0.47, 0.6, 0.82, 1]
const NUDGE_EASE = 'cubic-bezier(0.33, 1, 0.68, 1)'
const NUDGE_AGAIN_MS = 600
// One nudge for one property: at rest, out to the peak, a moment there, back, and at rest again.
function nudgeKeys(key: keyof Look, rest: string, peak: string): Keyframe[] {
  const v = [rest, rest, peak, peak, rest, rest]
  return NUDGE_AT.map((offset, i) => ({
    [key]: v[i],
    offset,
    easing: i === 1 || i === 3 ? NUDGE_EASE : 'linear'
  }))
}
// Whether you've landed in Active projects, set once the pages come to rest. Only the page dots read it.
const landed = flag()
// Whether the pages are in or headed for Active projects, set the moment a swipe, a dot or Collapse decides where
// they go, so Collapse shows and hides with the change instead of after it plays (Keller, Dec 6).
const headed = flag()
function flag() {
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
}
// The pull ring's size, and the room the cards leave for it at the page's edge (a gap on each side).
const RING_SIZE = 32
const RING_ROOM = RING_SIZE + 24
// The ring shows once the page has left room for it, and its words once there's room for them, each over this
// many px.
const RING_FADE = 32
const RING_LABEL_AT = 56
// How far short of its place a card waits.
const CARD_SLIDE = 24
// How much of the page's way the title takes to come in.
const TITLE_IN = 200
// A page dot at its fullest is this many spacing steps wide, with this many px between dots.
const DOT_FULL = 5
const DOT_GAP = 6
// A project's dot is its icon (Keller, Dec 6): this many px wide away from its page, growing to ICON_FULL on it.
const ICON_REST = 16
const ICON_FULL = 22
const ICON_DIM = 0.8
// The hairline between your pinned projects' dots and the rest (Keller, Dec 5) has the same gap on each side as
// between two dots, so the spacing reads even.
const DIVIDER_LINE = 1
const DIVIDER_ROOM = DOT_GAP + DIVIDER_LINE

// What a frame does: for each thing it moves, where it goes and how see-through it is.
type Look = Partial<Record<'transform' | 'opacity' | 'strokeDashoffset', string>>
type Frame = [HTMLElement | SVGElement, Look][]
const CSS_NAME = {
  transform: 'transform',
  opacity: 'opacity',
  strokeDashoffset: 'stroke-dashoffset'
}
const AT_REST = { transform: 'none', opacity: '1', strokeDashoffset: '0' }
function put(frame: Frame): void {
  for (const [el, look] of frame) {
    for (const key of Object.keys(look) as (keyof Look)[]) {
      el.style.setProperty(CSS_NAME[key], look[key] ?? '')
    }
  }
}

// The projects, one page each, side by side, with Active projects before the first: swipe with two fingers, or
// tap a dot below. Opening a project elsewhere turns to its page.
function Pager({
  api,
  projects,
  first,
  page,
  follow,
  draw,
  ring,
  onRest,
  onAim,
  onFollow,
  render
}: {
  api: Ref<PagerApi>
  projects: Project[]
  /** The first page a swipe or a turn can reach: 1 keeps them on the projects, out of the overview. */
  first: number
  page: number
  follow?: string
  /** Everything around the pages, for where they are (`drawNav`). */
  draw: (pos: number, into: number, free: number) => Frame
  /** The ring, for the swipe tips' nudge toward the overview. */
  ring: () => NavLayout['ring']
  /** The pages came to rest on page k (0 is Active projects, 1 the first project). */
  onRest: (k: number) => void
  /** A swipe or a dot decided which page the pages are going to. */
  onAim: (k: number) => void
  /** You opened another project elsewhere. */
  onFollow: (i: number) => void
  render: (p: Project) => ReactNode
}) {
  const view = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const engine = useRef<ReturnType<typeof runPager> | null>(null)
  const startAt = useRef(page + 1)
  const firstRef = useRef(first)
  useEffect(() => {
    firstRef.current = first
    // Down to one project while in the overview: back out to it.
    if (first > 0 && (engine.current?.at() ?? 1) < first) engine.current?.go(first)
  }, [first])
  useLayoutEffect(() => {
    if (!view.current || !track.current) return
    const run = runPager(view.current, track.current, startAt.current, {
      draw,
      onRest,
      onAim,
      first: () => firstRef.current,
      ring
    })
    engine.current = run
    return () => {
      run.stop()
      engine.current = null
    }
  }, [draw, ring, onRest, onAim])
  useImperativeHandle(
    api,
    () => ({
      go: (k: number) => engine.current?.go(k),
      at: () => engine.current?.at() ?? startAt.current,
      into: () => engine.current?.into() ?? 0,
      leave: (k: number) => engine.current?.leave(k),
      redraw: () => engine.current?.redraw(),
      nudge: (toward: 'next' | 'overview' | null) => engine.current?.nudge(toward)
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
    if (at >= 0) onFollow(at)
    // Only when you open another project, or its page moves (a visiting project you pin joins the pinned ones).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, projects.map((p) => p.id).join()])
  // The pages aren't cut off at the nav's edges while they slide (Keller, Dec 4): the page beside the nav covers
  // them, and each one pads itself back in.
  const sheet =
    'h-full w-full shrink-0 overflow-y-auto px-2 will-change-transform [scrollbar-width:none]'
  return (
    <div ref={view} data-pager className="-mx-2 min-h-0 flex-1 touch-pan-y overflow-visible">
      <div ref={track} data-pager-track className="flex h-full will-change-transform">
        <section aria-label={OVERVIEW} className={sheet} />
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
  /** How far into Active projects the pages are: 0 on a project, 1 there. */
  into: () => number
  /** Out of Active projects to page k, unless a swipe or a turn is already taking it somewhere. */
  leave: (k: number) => void
  /** Draw everything again where the pages are, after the layout was read anew. */
  redraw: () => void
  /** The swipe tips' nudge: slide a little toward the next project or the overview and back, again and again, until
   * it's given null. */
  nudge: (toward: 'next' | 'overview' | null) => void
}

// The pager's motion (Keller, Dec 4), the one engine of the nav. It holds one position, and every frame draws the
// pages and everything around them (`draw`) from it. While your fingers are on the trackpad (or the screen), the
// pages follow them exactly, and stay there while they rest. The moment they lift, the trackpad's glide is ignored:
// a quick flick turns one page in its direction, a slow let-go settles on the nearer page, and a long drag that
// crossed pages lands where your fingers left it. A flick turns at one set speed (TURN_V), whatever your fingers
// did; otherwise one spring takes the pages there, starting at the speed your fingers had and coming to rest on the
// page without ever going past it. The browser plays the turn on its own
// (the compositor), so nothing the page does at that moment, like opening the project you turned to, can hold it up.
function runPager(
  view: HTMLElement,
  track: HTMLElement,
  start: number,
  on: {
    draw: (pos: number, into: number, free: number) => Frame
    onRest: (k: number) => void
    onAim: (k: number) => void
    /** The first page that can be reached (1 with a single project, so the overview can't be). */
    first: () => number
    /** The ring, for a nudge toward the overview. */
    ring: () => NavLayout['ring']
  }
) {
  const sections = (): HTMLElement[] => [...track.children] as HTMLElement[]
  let w = view.clientWidth || 1
  let x = start * w
  // How much of opening has played: 0 while fingers that started on a project hold the pages, 1 otherwise.
  let free = 1
  const last = (): number => Math.max(0, sections().length - 1) * w
  // With the overview out of reach, pulling past the first project only gives, like past the last one.
  const intoOf = (at: number): number => (on.first() > 0 ? 0 : Math.max(0, Math.min(1, 1 - at / w)))
  const frameAt = (at: number, fr: number): Frame => {
    const f: Frame = [[track, { transform: `translate3d(${-at}px, 0, 0)` }]]
    // A page fades as it slides away and the next fades in. Pulled toward Active projects, the first project
    // fades a little sooner, so it's gone from under the ring by the time the ring fills.
    const fade = at < w ? 2 : 1.4
    sections().forEach((c, k) => {
      const d = Math.abs(k * w - at) / w
      f.push([c, { opacity: d < 0.005 ? '' : String(Math.max(0, 1 - d * fade)) }])
    })
    return f.concat(on.draw(at / w, intoOf(at), fr))
  }
  const paint = (): void => {
    if (intoOf(x) === 0) free = 1
    put(frameAt(x, free))
  }

  // The spring: x(t) = to + (x0 + (v0 + ωx0)t)e^(−ωt), critically damped, so it never rings. Its starting speed
  // is held to what still comes to rest without passing the page. Letting go past the ring also takes the page
  // the rest of the way and plays the rest of opening, over LET_GO_MS.
  let goal = -1
  let anims: Animation[] = []
  let ride: {
    to: number
    x0: number
    b: number
    still: number
    free0: number
    turn: boolean
  } | null = null
  const offAt = (t: number, x0: number, b: number): number => (x0 + b * t) * Math.exp(-SPRING * t)
  // A flick's turn: TURN_V all the way, then slowing evenly to a stop over the last TURN_EASE_PX.
  const turnEase = (x0: number): number => Math.min(Math.abs(x0), TURN_EASE_PX)
  const turnMs = (x0: number): number => (Math.abs(x0) + turnEase(x0)) / TURN_V
  const turnOff = (ms: number, x0: number): number => {
    const ease = turnEase(x0)
    const cruise = (Math.abs(x0) - ease) / TURN_V
    const left =
      ms < cruise
        ? Math.abs(x0) - TURN_V * ms
        : ease * (1 - Math.min(1, (ms - cruise) / ((2 * ease) / TURN_V))) ** 2
    return Math.sign(x0) * left
  }
  const restsAt = (x0: number, b: number): number => {
    for (let t = 1 / 240; t < 3; t += 1 / 240) {
      const e = Math.exp(-SPRING * t)
      if (Math.abs((x0 + b * t) * e) < 0.5 && Math.abs((b - SPRING * (x0 + b * t)) * e) < 20)
        return t
    }
    return 3
  }
  const stateAt = (ms: number): { at: number; fr: number } => {
    if (!ride) return { at: x, fr: free }
    const { to, x0, b, still, free0, turn } = ride
    // Opening plays only when the pages are going to Active projects; going back, nothing of it shows.
    return {
      at: ms >= still ? to : to + (turn ? turnOff(ms, x0) : offAt(ms / 1000, x0, b)),
      fr: free0 >= 1 ? 1 : to === 0 ? free0 + (1 - free0) * Math.min(1, ms / LET_GO_MS) : free0
    }
  }
  const now = (): number => {
    const ms = anims[0]?.currentTime
    return ride && typeof ms === 'number' ? stateAt(ms).at : x
  }
  const rest = (): void => {
    goal = -1
    on.onRest(Math.round(x / w))
    if (nudgeTo) {
      clearTimeout(nudgeWait)
      nudgeWait = window.setTimeout(playNudge, NUDGE_AGAIN_MS)
    }
  }
  // Stops a turn wherever it is, leaving everything there.
  const halt = (): void => {
    if (!anims.length) return
    const ms = anims[0].currentTime
    if (typeof ms === 'number') ({ at: x, fr: free } = stateAt(ms))
    put(frameAt(x, free))
    anims.forEach((a) => a.cancel())
    anims = []
    ride = null
  }
  // The swipe tips' nudge (Keller, Dec 8): while a tip shows, the pages slide a little way and back, again and again,
  // to show what a swipe does. Toward the next project, it peeks in whole; toward the overview, the ring comes in
  // with what letting go opens, in the room the first project leaves in the nav. Your fingers or a turn stop it at
  // once, and it plays again a moment after the pages come back to rest. Like a turn, the browser plays it.
  let nudgeTo: 'next' | 'overview' | null = null
  let nudges: Animation[] = []
  let nudgeWait = 0
  const stopNudge = (): void => {
    clearTimeout(nudgeWait)
    nudges.forEach((a) => a.cancel())
    nudges = []
    view.style.clipPath = ''
  }
  const playNudge = (): void => {
    stopNudge()
    if (!nudgeTo || held || anims.length) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const k = Math.round(x / w)
    const pages = sections()
    const to = nudgeTo === 'overview' ? k - 1 : k + 1 < pages.length ? k + 1 : k - 1
    if (to < on.first() || to >= pages.length || to === k) return
    const d = Math.sign(to - k) * NUDGE_PX
    const timing = { duration: NUDGE_MS, iterations: Infinity }
    const shift = (v: number): string => `translate3d(${-(x + v)}px, 0, 0)`
    nudges.push(track.animate(nudgeKeys('transform', shift(0), shift(d)), timing))
    nudges.push(pages[to].animate(nudgeKeys('opacity', '0', '1'), timing))
    // The pages stay inside the nav's column while they peek, clear of the page beside it.
    const pad = parseFloat(getComputedStyle(pages[k]).paddingLeft) || 0
    view.style.clipPath = `inset(0 ${pad}px)`
    const ring = to === 0 ? on.ring() : null
    if (ring) {
      const left = view.getBoundingClientRect().left + pad - RING_SIZE / 2
      const at = (v: number): string => `translateY(-50%) translateX(${left + v / 2}px)`
      nudges.push(ring.el.animate(nudgeKeys('transform', at(0), at(-d)), timing))
      nudges.push(ring.el.animate(nudgeKeys('opacity', '0', '1'), timing))
      nudges.push(ring.label.animate([{ opacity: '1' }, { opacity: '1' }], timing))
      nudges.push(ring.arc.animate(nudgeKeys('strokeDashoffset', '1', '0.4'), timing))
    }
  }
  // `turn`: a flick's turn at TURN_V instead of the spring.
  const springTo = (k: number, v0: number, turn = false): void => {
    stopNudge()
    halt()
    const to = Math.max(on.first() * w, Math.min(last(), k * w))
    goal = to / w
    const x0 = x - to
    let b = v0 + SPRING * x0
    if (b * x0 < 0) b = 0
    const still = Math.abs(x0) < 0.5 ? 0 : turn ? turnMs(x0) : restsAt(x0, b) * 1000
    const free0 = free
    const ms = Math.max(still, free0 < 1 && to === 0 ? LET_GO_MS : 0)
    ride = { to, x0, b, still, free0, turn }
    // The whole turn, worked out ahead, a frame at a time, for the browser to play.
    const n = Math.max(2, Math.ceil((ms / 1000) * 60))
    const frames = ms
      ? Array.from({ length: n + 1 }, (_, i) => {
          const s = i === n ? { at: to, fr: 1 } : stateAt((ms * i) / n)
          return frameAt(s.at, s.fr)
        })
      : []
    x = to
    free = 1
    if (!frames.length) {
      ride = null
      paint()
      return rest()
    }
    const timing = { duration: ms, fill: 'forwards' as const }
    const mine: Animation[] = []
    frames[0].forEach(([el, look], j) => {
      const keys = Object.keys(look) as (keyof Look)[]
      const moving = keys.filter((key) => frames.some((f) => f[j][1][key] !== look[key]))
      // What doesn't change on the way is simply put there.
      put([
        [
          el,
          Object.fromEntries(
            keys.filter((key) => !moving.includes(key)).map((key) => [key, look[key]])
          )
        ]
      ])
      if (!moving.length) return
      const kfs = frames.map((f) =>
        Object.fromEntries(moving.map((key) => [key, f[j][1][key] || AT_REST[key]]))
      )
      mine.push(el.animate(kfs, timing))
    })
    anims = mine
    if (!mine.length) {
      ride = null
      paint()
      return rest()
    }
    mine[0].onfinish = () => {
      if (anims !== mine) return
      put(frameAt(x, free))
      mine.forEach((a) => a.cancel())
      anims = []
      ride = null
      rest()
    }
  }

  // Your fingers. Each swipe is either sideways (the pages) or up and down (the list on the page), decided by its
  // first few px and kept until it ends. Sideways, the pages stay under your fingers until they lift, however long
  // they rest (Keller, Dec 4).
  let held = false
  let axis: 'x' | 'y' | '' = ''
  // A new swipe's moves so far, while it hasn't shown which way it goes.
  let soFarX = 0
  let soFarY = 0
  let prevAt = -Infinity
  let lift = 0
  let liftFrame = 0
  // When the last swipe was ended by its fingers going still (not by a lift or a glide), and when its last move
  // came, by the event's clock and by when the page got it.
  let stillAt = -Infinity
  let lastMove = -Infinity
  let lastSeen = -Infinity
  // Whether the desktop app has told us of a lift yet, which makes the wait for still fingers a last resort.
  let heard = false
  let heardCheck = 0
  const liftWait = (): number =>
    !platform.hearsWheel ? WEB_LIFT_MS : heard ? SAFE_LIFT_MS : FIRST_LIFT_MS
  // Each move: when, how far your fingers went (d) and how far the pages went (s).
  let moves: { t: number; d: number; s: number; slow: number }[] = []
  // Whether the swipe is on the trackpad, where a flick doesn't follow your fingers.
  let byWheel = false
  // The page a swipe starts from: a flick turns one page from it (Keller, Dec 4), while a slow pan goes as many
  // pages as your fingers do, with nothing holding it back (Keller, Dec 4). Fingers back while a turn is still
  // going start from where it was going, so a second flick goes one further.
  let from = start
  // Where the pages were the last time your fingers moved them slowly. A flick carries on from there, so a pan that
  // went past a page turns one beyond it, but a long fast flick still turns only one.
  let slowAt = start
  const grab = (t: number, wheel: boolean): void => {
    stopNudge()
    halt()
    // Moves that come right after fingers seemed to go still are the same swipe, held up by a busy moment, so
    // they keep its start.
    if (!(t - lastMove < liftWait() * 2 && stillAt >= lastMove))
      from = goal >= 0 ? goal : Math.round(x / w)
    goal = -1
    held = true
    moves = []
    slowAt = x / w
    byWheel = wheel
    if (wheel) platform.watchWheel(true)
  }
  const drag = (d: number, t: number): void => {
    // Past the first or last page, they give less and less.
    const out = x < on.first() * w || x > last() ? 0.35 : 1
    const was = intoOf(x)
    // On the trackpad the pages go no faster than TURN_V; what your fingers go past it is left behind.
    const dt = moves.length ? Math.min(50, Math.max(4, t - moves[moves.length - 1].t)) : 16
    const cap = byWheel ? TURN_V * dt : Infinity
    const s = Math.max(-cap, Math.min(cap, d * out))
    x += s
    if (Math.abs(s) < PAN_V * dt) slowAt = x / w
    // A swipe that starts on a project is held back past the ring while your fingers stay down.
    if (was === 0 && intoOf(x) > 0) free = 0
    moves.push({ t, d, s, slow: slowAt })
    if (moves.length > 16) moves.shift()
    lastSeen = performance.now()
    paint()
  }
  // How a swipe ended: `glide` is how many of its last moves were the trackpad's glide rather than your fingers,
  // and `trail` keeps the rest of a glide from taking the pages again.
  const letGo = ({ glide = 0, trail: lifted = false } = {}): void => {
    if (!held) return
    held = false
    const gone = glide > 0 ? moves.splice(moves.length - glide) : []
    // The glide's moves are slow too, but they aren't your fingers panning.
    if (gone.length) slowAt = moves.at(-1)?.slow ?? from
    const back = gone.reduce((sum, m) => sum + m.s, 0)
    if (lifted)
      trail = {
        sign: Math.sign(moves.at(-1)?.d ?? back),
        rate: lastRate,
        size: lastSize,
        flat: 0,
        since: prevAt
      }
    clearTimeout(lift)
    clearTimeout(heardCheck)
    cancelAnimationFrame(liftFrame)
    platform.watchWheel(false)
    const end = moves.at(-1)?.t ?? 0
    const late = moves.filter((m) => m.t >= end - SPEED_WINDOW_MS)
    const span = late.length ? Math.max(16, end - late[0].t + 16) : 1
    let v = late.reduce((sum, m) => sum + m.d, 0) / span
    // Fingers that rested before lifting have no speed left, whatever their last moves were.
    if (performance.now() - lastSeen > SPEED_WINDOW_MS * 2) v = 0
    // A short, quick swipe is a flick too, even when a busy moment made its last moves look slow.
    const all = moves.reduce((sum, m) => sum + m.d, 0)
    if (
      v !== 0 &&
      moves.length &&
      end - moves[0].t < QUICK_MS &&
      Math.abs(all) > QUICK_PX &&
      Math.sign(all) !== -Math.sign(v)
    )
      v = Math.sign(all) * Math.max(Math.abs(v), FLICK_V)
    const at = (x - back) / w
    // A flick turns one page its way from where the swipe started, or from the page a slow pan already took the
    // pages more than a quarter past (fast moves don't count); a slow let-go settles on the nearer page, however
    // far the pan went.
    const flick = Math.abs(v) >= FLICK_V
    let k = Math.round(at)
    if (flick && v > 0) {
      k = Math.ceil(slowAt - 0.25)
      if (k <= from && slowAt > from - 0.25) k = from + 1
    } else if (flick) {
      k = Math.floor(slowAt + 0.25)
      if (k >= from && slowAt < from + 0.25) k = from - 1
    }
    const to = Math.max(on.first(), Math.min(sections().length - 1, k))
    // A flick on the trackpad turns at TURN_V; anything else springs from your fingers' speed.
    if (flick && byWheel) springTo(to, 0, true)
    else springTo(to, v * 1000)
    on.onAim(to)
  }

  // In the desktop app, every wheel event the window gets is heard here too. The one that never reaches the page as
  // a move is your fingers lifting: no move came near it.
  const offWheel = platform.onWheel(() => {
    if (!held || touch) return
    const at = performance.now()
    const before = lastSeen
    clearTimeout(heardCheck)
    heardCheck = window.setTimeout(() => {
      if (!held || at - before < LIFT_NEAR_MS || lastSeen !== before) return
      heard = true
      letGo({ trail: true })
    }, LIFT_NEAR_MS)
  })

  let gliding = false
  // After your fingers lift, the trackpad keeps sending moves that glide to a stop. Chromium marks them where it
  // can (`momentum`); where it doesn't, they're told by their shape. Until they end, they never take the pages:
  // only a pause, a move the other way or one that speeds up again (new fingers) starts the next swipe.
  let trail: { sign: number; rate: number; size: number; flat: number; since: number } | null = null
  let lastRate = 0
  let lastSize = 0
  const onWheel = (e: WheelEvent): void => {
    const glide = (e as WheelEvent & { momentum?: boolean }).momentum === true
    const dt = Math.max(4, e.timeStamp - prevAt)
    const size = Math.abs(e.deltaX)
    // Safari's moves come a frame apart, but their times jitter (6 ms, then 14), so its speeds go by a whole frame.
    const rate = size / (COARSE_WHEEL ? Math.max(8, dt) : dt)
    if (trail) {
      // A glide only ever slows down. Moves that pick up again, hold their pace or go the other way are fingers.
      // In Safari a glide holds its size for many moves in a row, and a dropped frame doubles one, so there only a
      // clear jump in speed over the glide's recent best is fingers.
      const fresh =
        !glide &&
        (dt > TRAIL_GAP_MS ||
          e.timeStamp - trail.since > TRAIL_MAX_MS ||
          Math.abs(e.deltaY) > size + 3 ||
          (size >= 2 &&
            (Math.sign(e.deltaX) !== trail.sign ||
              (COARSE_WHEEL
                ? rate > trail.rate * 1.5 + 0.25
                : (rate > trail.rate * 1.15 && size > trail.size * 1.15 + 0.5) ||
                  (size >= trail.size && trail.flat >= 2)))))
      if (!fresh) {
        trail.flat = size >= trail.size ? trail.flat + 1 : 0
        trail.rate = COARSE_WHEEL ? Math.max(rate, trail.rate * 0.85) : rate
        trail.size = size
        prevAt = e.timeStamp
        if (axis === 'x') e.preventDefault()
        return
      }
      trail = null
      axis = ''
      soFarX = soFarY = 0
    }
    lastRate = rate
    lastSize = size
    // Fingers after a glide, or after a pause, start a new swipe. While they hold the pages, a pause doesn't.
    if (!glide && (gliding || (!held && e.timeStamp - prevAt > NEW_SWIPE_MS))) {
      axis = ''
      soFarX = soFarY = 0
    }
    gliding = glide
    prevAt = e.timeStamp
    const still = e.deltaX === 0 && e.deltaY === 0
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY)
    // Sideways swipes over the nav are the nav's, never the browser's (its swipe back a page).
    let d = e.deltaX
    if (!axis) {
      // Only a glide going up and down is the list's to scroll.
      if (!glide || sideways) e.preventDefault()
      if (glide || still) return
      soFarX += e.deltaX
      soFarY += e.deltaY
      if (Math.max(Math.abs(soFarX), Math.abs(soFarY)) < AXIS_PX) return
      axis = Math.abs(soFarX) > Math.abs(soFarY) ? 'x' : 'y'
      d = soFarX
      soFarX = soFarY = 0
    }
    if (axis !== 'x') {
      // Up and down scrolls the list on the page, but a sideways move in it still never reaches the browser, nor
      // one with no move in it: that may be the first event of a new sideways swipe while the list still glides.
      if (sideways || still) e.preventDefault()
      return
    }
    e.preventDefault()
    // The glide after you let go, or fingers that lift without moving, end the swipe.
    if (glide || still) return letGo({ trail: true })
    if (!held) grab(e.timeStamp, true)
    drag(d, e.timeStamp)
    const shape = glideIn(moves)
    if (shape) return letGo({ glide: shape, trail: true })
    lastMove = e.timeStamp
    clearTimeout(lift)
    cancelAnimationFrame(liftFrame)
    // Without word of a lift, fingers still for a while have let go. After the wait, one more frame, so moves held
    // up by a busy moment arrive first and keep the swipe going.
    const wait = liftWait()
    lift = window.setTimeout(() => {
      liftFrame = requestAnimationFrame(() => {
        if (performance.now() - lastSeen < wait) return
        stillAt = lastMove
        letGo()
      })
    }, wait)
  }

  // A finger on a touch screen.
  let touch: { id: number; x: number; y: number } | null = null
  const onDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' || touch) return
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY }
    axis = ''
    soFarX = soFarY = 0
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
        grab(e.timeStamp, false)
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
    const wide = view.clientWidth
    if (!wide || wide === w) return
    const g = goal
    stopNudge()
    halt()
    x = (x / w) * wide
    w = wide
    paint()
    if (g >= 0 && !held) springTo(Math.round(g), 0)
    else if (nudgeTo && !held) nudgeWait = window.setTimeout(playNudge, NUDGE_AGAIN_MS)
  })
  resize.observe(view)
  // Sideways swipes work anywhere on the nav, so you can swipe back out of Active projects over its list too; a
  // finger on a touch screen swipes the pages themselves.
  const surface = view.closest<HTMLElement>('nav') ?? view
  surface.addEventListener('wheel', onWheel, { passive: false })
  // And while the pointer is over the nav, the page itself has no sideways overscroll, which is what a Chromium
  // browser (Chrome, Dia, Arc) swipes back a page with. Stopping the swipe's wheel events alone isn't always enough
  // there (Keller, Dec 6). Everywhere else on the page, the browser's swipe back still works.
  const noSwipeBack = (on: boolean): void => {
    for (const el of [document.documentElement, document.body])
      el.style.overscrollBehaviorX = on ? 'none' : ''
  }
  const onEnter = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') noSwipeBack(true)
  }
  const onLeave = (): void => noSwipeBack(false)
  surface.addEventListener('pointerenter', onEnter)
  surface.addEventListener('pointerleave', onLeave)
  if (surface.matches(':hover')) noSwipeBack(true)
  view.addEventListener('pointerdown', onDown)
  view.addEventListener('pointermove', onMove)
  view.addEventListener('pointerup', onUp)
  view.addEventListener('pointercancel', onUp)
  paint()

  return {
    go: (k: number): void => {
      const to = Math.max(on.first(), k)
      springTo(to, 0)
      on.onAim(to)
    },
    at: (): number => now() / w,
    into: (): number => intoOf(now()),
    /** The page shown changed elsewhere: go there, unless a swipe or a turn is already on its way. */
    follow: (k: number): void => {
      if (held || goal === k) return
      if (goal < 0 && Math.abs(x - k * w) < 0.5) return
      springTo(k, 0)
    },
    leave: (k: number): void => {
      if (held || goal >= 1 || now() / w >= 1) return
      springTo(k, 0)
    },
    redraw: (): void => {
      if (!held && !anims.length) paint()
    },
    nudge: (toward: 'next' | 'overview' | null): void => {
      if (toward === nudgeTo) return
      nudgeTo = toward
      if (toward) playNudge()
      else stopNudge()
    },
    stop: (): void => {
      stopNudge()
      halt()
      cancelAnimationFrame(liftFrame)
      clearTimeout(lift)
      clearTimeout(heardCheck)
      offWheel()
      if (held) platform.watchWheel(false)
      resize.disconnect()
      surface.removeEventListener('wheel', onWheel)
      surface.removeEventListener('pointerenter', onEnter)
      surface.removeEventListener('pointerleave', onLeave)
      noSwipeBack(false)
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
  onMore,
  visiting
}: {
  visiting?: boolean
  project: Project
  route: string[]
  showMore: boolean
  onMore: () => void
}) {
  const [creating, setCreating] = useState(false)
  const here = route[0] === 'p' && route[1] === project.id
  // Tasks, Artifacts and Decisions are the project's pages under Home (Keller, Dec 4 and Dec 10).
  const page = here && PAGES.some((p) => p.tab === route[2]) ? route[2] : null
  // Your first project's walkthrough (app/project-tour.tsx) takes Home's selected look away while it shows, so what
  // it lights stands out, and shows example threads while it's on them (Keller, Dec 9).
  useOnboarding()
  const tour = tourStep(project.id)
  const onHome = here && !page && route[2] !== 't' && route[2] !== 'settings' && tour === null
  return (
    // Inset like the tray's rows, so every icon and every label in the nav starts at the same place (Keller, Dec 5).
    // The project's section is a card like the tray above it, that fades away as it goes down (Keller, Dec 6).
    <div className="relative isolate flex min-h-full flex-col gap-0.5 p-(--nav-tray-pad)">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 rounded-sheet bg-nav-tray inset-ring inset-ring-foreground/12 mask-b-from-30% mask-b-to-85%"
      />
      {/* The name alone: the project's icon is in the row below the pages, which says which page this is
          (Keller, Dec 6). */}
      <div className="group/project flex h-9 shrink-0 items-center gap-2.5 pr-1 pl-2.5">
        <a
          href={`#/p/${project.id}/home`}
          className="min-w-0 flex-1 truncate text-sm font-medium outline-none focus-ring"
        >
          {project.name}
        </a>
        {visiting && (
          <button
            type="button"
            onClick={() => setPinned(project.id, true)}
            aria-label={`Pin ${project.name}`}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring"
          >
            <Pin className="size-3.5" />
          </button>
        )}
        <ProjectMenu id={project.id} name={project.name} />
      </div>
      <a
        href={`#/p/${project.id}/home`}
        aria-current={onHome ? 'page' : undefined}
        className={pageRow()}
      >
        <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
          <House className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate">Home</span>
      </a>
      {/* The project's tasks are a page of their own, under Home (Keller, Dec 4); Home no longer lists them. Its
          artifacts and decisions are pages under them (Keller, Dec 10), where the Decisions and artifacts panel used to
          open from the project's top bar. The walkthrough's first card lights those two. */}
      <PageRow project={project.id} page={PAGES[0]} current={page} />
      <div data-tour={`library:${project.id}`} className="flex flex-col gap-0.5">
        {PAGES.slice(1).map((p) => (
          <PageRow key={p.tab} project={project.id} page={p} current={page} />
        ))}
      </div>
      {/* Home and the pages are a group of their own; the threads sit under a small header (Keller, Dec 4), with the +
          that adds one at its right (Keller, Dec 6). */}
      {/* The walkthrough's threads card lights all of this, down to the bottom of the nav, and points at its header. */}
      <div data-tour={`threads:${project.id}`} className="mt-5 flex flex-1 flex-col gap-0.5">
        <div
          data-tour={`threads-head:${project.id}`}
          className="mb-1 flex h-7 shrink-0 items-center gap-2 pr-1 pl-2.5 text-xs text-muted-foreground"
        >
          <span className="min-w-0 flex-1 truncate">Threads</span>
          <button
            type="button"
            onClick={() => setCreating(true)}
            aria-label={`New thread in ${project.name}`}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring"
          >
            <Plus className="size-3.5" />
          </button>
        </div>
        {tour !== null && TOUR[tour] === 'threads' ? (
          <ExampleThreads />
        ) : (
          <ThreadRows all project={project} route={route} showMore={showMore} onMore={onMore} />
        )}
      </div>
      <NewThreadDialog projectId={project.id} open={creating} onOpenChange={setCreating} />
    </div>
  )
}

// The project's pages under Home, in the nav's order: Tasks, then Artifacts before Decisions, as in the old panel
// (Keller, Dec 7).
const PAGES = [
  { tab: 'tasks', label: 'Tasks', icon: ListTodo },
  { tab: 'artifacts', label: 'Artifacts', icon: Shapes },
  { tab: 'decisions', label: 'Decisions', icon: Split }
] as const

function PageRow({
  project,
  page,
  current
}: {
  project: string
  page: (typeof PAGES)[number]
  current: string | null
}) {
  const Icon = page.icon
  return (
    <a
      href={`#/p/${project}/${page.tab}`}
      aria-current={current === page.tab ? 'page' : undefined}
      data-tour={`${page.tab}:${project}`}
      className={pageRow()}
    >
      <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1 truncate">{page.label}</span>
    </a>
  )
}

// The walkthrough's example threads, coming in one by one, again and again, while its card is on threads.
function ExampleThreads() {
  const t = useLoop()
  return SUGGESTED_THREADS.map((x, i) => (
    <Appear key={x.name} t={t} at={0.15 + i * 0.2}>
      <div aria-hidden className={cn(NAV_ROW, TRAY_ROW)}>
        <span className="flex size-5 shrink-0 items-center justify-center">
          <ThreadIcon
            thread={{ icon: x.icon, part: x.name }}
            className="size-4"
            style={{ color: pigmentOf(x) }}
          />
        </span>
        <span className="min-w-0 flex-1 truncate">{x.name}</span>
      </div>
    </Appear>
  ))
}

// Your threads, with who's working in each; the others behind "N more threads". The nav's project page lists
// every thread instead (`all`, Keller, Dec 4); the Active projects cards still fold them. Each wears its color on
// its icon, as everywhere else, and on hover a ⋯ whose Rename turns the row into the editor for its name, icon and color
// (Keller, Dec 6). Drag a thread to move it among its group; the order saves as the project's (`moveThread`).
function ThreadRows({
  project,
  route,
  showMore,
  onMore,
  onGo,
  all = false
}: {
  project: Project
  route: string[]
  showMore: boolean
  onMore: () => void
  onGo?: () => void
  /** Every thread, in the project's order, with none folded away. */
  all?: boolean
}) {
  const threads = useThreads(project.id)
  const tasks = useAllTasks()
  const mine = useMemo(() => myThreads(project.id, tasks), [project.id, tasks])
  const [yours, rest] = all ? [threads, []] : splitThreads(threads, mine)
  const reorder = useThreadDrag(
    project.id,
    threads.map((t) => t.id)
  )
  const [renaming, setRenaming] = useState<string | null>(null)
  const open = (id: string) =>
    route[0] === 'p' && route[1] === project.id && route[2] === 't' && route[3] === id
  const row = (t: (typeof threads)[number], group: string, quiet?: boolean) =>
    renaming === t.id ? (
      <ThreadRenameRow
        key={t.id}
        projectId={project.id}
        thread={t}
        onDone={() => setRenaming(null)}
        className={cn(
          NAV_ROW,
          TRAY_ROW,
          'gap-2 bg-nav-selected pl-2 outline-2 -outline-offset-2 outline-ring outline-solid hover:bg-nav-selected'
        )}
      />
    ) : (
      <div
        key={t.id}
        data-thread={t.id}
        data-group={group}
        className={cn('group/thread relative', reorder.dragging === t.id && 'opacity-40')}
      >
        <a
          href={`#/p/${project.id}/t/${t.id}`}
          onClick={onGo}
          draggable
          onDragStart={(e) => reorder.start(e, t.id, group)}
          onDragEnd={reorder.end}
          aria-current={open(t.id) ? 'page' : undefined}
          // While one is held, the rows passing under it don't light up and their ⋯ stays hidden.
          className={cn(
            NAV_ROW,
            TRAY_ROW,
            quiet && 'text-muted-foreground',
            !open(t.id) && 'in-data-dragging:hover:bg-transparent'
          )}
        >
          <span className="flex size-5 shrink-0 items-center justify-center">
            <ThreadIcon thread={t} className="size-4" style={{ color: pigmentOf(t) }} />
          </span>
          <span className="min-w-0 flex-1 truncate">{t.name}</span>
          {/* Who's working here gives way to the ⋯ on hover. */}
          <span className="flex shrink-0 group-focus-within/thread:opacity-0 group-hover/thread:opacity-0 group-has-data-popup-open/thread:opacity-0 in-data-dragging:opacity-100!">
            <Faces ids={peopleIn(project.id, t.id, tasks)} />
          </span>
        </a>
        <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center opacity-0 group-focus-within/thread:opacity-100 group-hover/thread:opacity-100 has-data-popup-open:opacity-100 in-data-dragging:hidden">
          <ThreadMenu
            projectId={project.id}
            thread={t}
            move={false}
            side="right"
            onRename={() => setRenaming(t.id)}
            trigger={
              <button
                type="button"
                aria-label={`${t.name} options`}
                className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring"
              >
                <MoreHorizontal className="size-3.5" />
              </button>
            }
          />
        </div>
      </div>
    )
  const group = (name: string, list: typeof threads, quiet?: boolean) => (
    <div
      className="flex flex-col gap-0.5"
      data-dragging={reorder.group === name ? '' : undefined}
      onDragOver={reorder.over}
      onDrop={reorder.drop}
    >
      {reorder.inOrder(name, list).map((t) => row(t, name, quiet))}
    </div>
  )
  return (
    <>
      {group('yours', yours)}
      {rest.length > 0 && (
        <>
          {showMore && group('rest', rest, true)}
          <button
            type="button"
            onClick={onMore}
            aria-expanded={showMore}
            className={pageRow('text-muted-foreground')}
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

// Dragging a thread works like dragging a pinned project in the classic nav (`usePinDrag`): the rows make room as it
// passes over them, within its own group, and the new order shows at once and saves on drop. Dropped anywhere else,
// or Esc, puts it back.
const THREAD_DRAG = 'whyspace/thread'
function useThreadDrag(projectId: string, all: string[]) {
  const [held, setHeld] = useState<{
    id: string
    group: string
    from: string[]
    order: string[]
  } | null>(null)
  const picked = useRef<string | null>(null)
  const end = (): void => {
    picked.current = null
    setHeld(null)
  }
  return {
    dragging: held?.id ?? null,
    group: held?.group ?? null,
    end,
    /** A group's threads in the order the drag has made, or as they are. */
    inOrder<T extends { id: string }>(group: string, list: T[]): T[] {
      if (held?.group !== group) return list
      return held.order.flatMap((id) => list.find((t) => t.id === id) ?? [])
    },
    start(e: ReactDragEvent<HTMLElement>, id: string, group: string): void {
      e.dataTransfer.setData(THREAD_DRAG, id)
      e.dataTransfer.effectAllowed = 'move'
      const list = e.currentTarget.closest('[data-thread]')?.parentElement
      const order = [...(list?.querySelectorAll<HTMLElement>('[data-thread]') ?? [])].map(
        (el) => el.dataset.thread ?? ''
      )
      // The row fades a frame later, so the picture that follows the pointer is the whole row.
      picked.current = id
      requestAnimationFrame(
        () => picked.current === id && setHeld({ id, group, from: order, order })
      )
    },
    // Over another row of its group: the held one takes its place, above it in its top half and below it in its
    // bottom half.
    over(e: ReactDragEvent<HTMLElement>): void {
      if (!e.dataTransfer.types.includes(THREAD_DRAG)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-thread]')
      const target = row?.dataset.thread
      if (!held || !row || !target || target === held.id || row.dataset.group !== held.group) return
      const box = row.getBoundingClientRect()
      const rest = held.order.filter((x) => x !== held.id)
      const at = rest.indexOf(target) + (e.clientY < box.top + box.height / 2 ? 0 : 1)
      const next = [...rest.slice(0, at), held.id, ...rest.slice(at)]
      if (next.join() !== held.order.join()) setHeld({ ...held, order: next })
    },
    drop(e: ReactDragEvent<HTMLElement>): void {
      if (!e.dataTransfer.types.includes(THREAD_DRAG)) return
      e.preventDefault()
      const was = held
      end()
      if (!was) return
      // Saved as "before this one" in the project's whole order: the thread after it in the group, or, at the
      // group's end, the one that came after the thread now above it.
      const i = was.order.indexOf(was.id)
      const prev = was.order[i - 1]
      const others = all.filter((x) => x !== was.id)
      const before = was.order[i + 1] ?? (prev ? others[others.indexOf(prev) + 1] : undefined)
      if (was.order.join() === was.from.join() || before === all[all.indexOf(was.id) + 1]) return
      moveThread(projectId, was.id, before)
    }
  }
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
// under them. The page you're on stretches into a pill. Each page already shows its project's mark beside its name,
// so the dots stay plain. Tap one to turn there; Active projects' dot opens it, or closes it once you're there.
// There's no Expand button: onboarding teaches the way in.
// Drag a pinned project's dot to put your pinned projects in a new order (Keller picked it, Dec 4). Hold one down and
// the moment it counts as a long press, every pinned dot turns into its project's icon so you see the order you're
// making, and the one in your hand lifts, a little larger. A tap still turns the page. The order saves as the
// sidebar's does (`orderPinned`). Active projects' dot, and the projects you haven't pinned, stay where they are.
function PageDots({
  projects,
  page,
  onPage,
  onOverview,
  redraw,
  row
}: {
  projects: Project[]
  /** The project page showing. */
  page: number
  /** The dots, which the swipe moves as it goes. */
  row: RefObject<HTMLDivElement | null>
  onPage: (i: number) => void
  onOverview: () => void
  /** Put the dots back where the pages say, after a drag that left the order as it was. */
  redraw: () => void
}) {
  const dots = [{ id: '', name: OVERVIEW }, ...projects]
  const pinned = projects.filter((p) => p.pinned).map((p) => p.id)
  const drag = useDotDrag(row, pinned, redraw)
  // Landing in Active projects marks its dot once the pages come to rest, without drawing the dots again.
  useEffect(() => {
    const mark = (): void => {
      row.current?.querySelectorAll('[data-dot]').forEach((b, k) => {
        if (landed.get() ? k === 0 : k - 1 === page) b.setAttribute('aria-current', 'true')
        else b.removeAttribute('aria-current')
      })
    }
    mark()
    return landed.sub(mark)
  }, [page, row])
  // Collapse sits at the right end of the dots row while you're in Active projects (Keller, Dec 4), from the moment
  // the pages head there until the moment they head back out.
  const open = useSyncExternalStore(headed.sub, headed.get)
  return (
    <div data-dots className="relative mt-1 flex h-11 shrink-0 items-center justify-center">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Collapse"
              aria-hidden={!open}
              tabIndex={open ? undefined : -1}
              onClick={onOverview}
              className={cn(
                'absolute top-1/2 right-0 -translate-y-1/2 text-muted-foreground transition-opacity',
                !open && 'pointer-events-none opacity-0'
              )}
            />
          }
        >
          <Minimize2 />
        </TooltipTrigger>
        <TooltipContent side="top">
          Collapse
          <span className="ml-1.5 opacity-60">Esc</span>
        </TooltipContent>
      </Tooltip>
      <div ref={row} className="relative h-6">
        {/* Between your pinned projects' dots and the one you're only visiting (Keller, Dec 10). Placed with the
            dots, by drawNav and layDots. */}
        {pinned.length > 0 && projects.length > pinned.length && (
          <span
            data-dot-divider
            data-at={pinned.length + 1}
            aria-hidden
            className="pointer-events-none absolute inset-y-1.75 left-0 w-px rounded-full bg-foreground/15 will-change-transform"
          />
        )}
        {dots.map((p, k) => {
          const i = k - 1
          const pin = pinned.includes(p.id)
          const lifted = drag.icons !== null && pin
          return (
            <Tooltip key={p.id || 'overview'}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    data-dot
                    data-dot-id={p.id || undefined}
                    data-rest={p.id ? (DOT_FULL * ICON_REST) / ICON_FULL : 3}
                    aria-label={p.name}
                    aria-keyshortcuts={pin ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined}
                    onClick={() => {
                      if (drag.justDropped()) return
                      if (i < 0) onOverview()
                      else onPage(i)
                    }}
                    {...(pin ? drag.handlers(p.id) : {})}
                    className={cn(
                      'group/dot absolute top-0 left-0 h-6 w-6 rounded-full outline-none will-change-transform focus-ring',
                      pin && 'touch-none',
                      drag.held === p.id && 'z-10 cursor-grabbing'
                    )}
                  />
                }
              >
                {p.id ? (
                  <Dot project={p.id} hidden={lifted && drag.icons === 'up'} />
                ) : (
                  <CardsDot />
                )}
                {lifted && (
                  <span
                    aria-hidden
                    className={cn(
                      'pointer-events-none absolute inset-0 flex items-center justify-center transition-[opacity,scale] duration-200 ease-out starting:scale-50 starting:opacity-0',
                      drag.icons === 'down' && 'scale-50 opacity-0'
                    )}
                  >
                    <ProjectMark
                      project={p.id}
                      look="tile"
                      className={cn(
                        'transition-[width,height] duration-200 ease-out',
                        drag.held === p.id ? 'size-5.5 drop-shadow-sm' : 'size-4'
                      )}
                    />
                  </span>
                )}
              </TooltipTrigger>
              <TooltipContent side="top">{p.name}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}

// Dragging the pinned dots (PageDots). The icons are this many px while you drag, the one in your hand larger and
// lifted. Holding a dot DRAG_HOLD ms picks it up (Keller, Dec 4: the icons show as the long press is felt, before
// you move); moving it more than DRAG_SLOP px first lets it go.
const DRAG_ICON = 16
const DRAG_HELD = 22
const DRAG_LIFT = -6
const DRAG_HOLD = 300
const DRAG_SLOP = 4
const DRAG_EASE = 'cubic-bezier(0.3, 1.3, 0.5, 1)'

function useDotDrag(row: RefObject<HTMLDivElement | null>, pinned: string[], redraw: () => void) {
  /** The dot in your hand. */
  const [held, setHeld] = useState<string | null>(null)
  /** The pinned dots show their icons ('up'), or are fading back to dots ('down'). */
  const [icons, setIcons] = useState<'up' | 'down' | null>(null)
  const press = useRef<{
    id: string
    x: number
    px: number
    order: string[]
    on: boolean
    timer: number
  } | null>(null)
  const droppedAt = useRef(-Infinity)
  const now = useRef({ pinned, redraw })
  useEffect(() => {
    now.current = { pinned, redraw }
  })

  // Let go: the dots glide from where they were in your hand to their places in the new order, which the swipe
  // draws again once it's read them.
  const drop = (order: string[]): void => {
    const r = row.current
    if (!r) return
    const buttons = [...r.querySelectorAll<HTMLElement>('[data-dot]')]
    const was = new Map(buttons.map((b) => [b, b.getBoundingClientRect()]))
    buttons.forEach((b) => (b.style.transition = ''))
    setHeld(null)
    setIcons('down')
    window.setTimeout(() => setIcons(null), 200)
    if (order.join() === now.current.pinned.join()) now.current.redraw()
    else orderPinned(order)
    requestAnimationFrame(() => {
      for (const [b, from] of was) {
        if (!b.isConnected) continue
        const to = b.getBoundingClientRect()
        const dx = from.left - to.left
        const dy = from.top - to.top
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
        b.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
          duration: 240,
          easing: DRAG_EASE
        })
      }
    })
  }

  const handlers = (id: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      const r = row.current
      if (e.button !== 0 || now.current.pinned.length < 2 || !r) return
      const p = {
        id,
        x: e.clientX,
        px: e.clientX - r.getBoundingClientRect().left,
        order: now.current.pinned,
        on: false,
        timer: 0
      }
      // Held long enough: it's picked up, and the pinned dots turn into their icons where they are.
      p.timer = window.setTimeout(() => {
        if (press.current !== p || !row.current) return
        p.on = true
        setHeld(id)
        setIcons('up')
        row.current.querySelectorAll<HTMLElement>('[data-dot]').forEach((b) => {
          if (b.dataset.dotId !== id) b.style.transition = `transform 200ms ${DRAG_EASE}`
        })
        layDots(row.current, p.order, id, p.px)
      }, DRAG_HOLD)
      press.current = p
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => {
      const p = press.current
      const r = row.current
      if (!p || p.id !== id || !r) return
      const x = e.clientX - r.getBoundingClientRect().left
      if (!p.on) {
        // Moved before the long press counted: not a pickup.
        if (Math.abs(e.clientX - p.x) > DRAG_SLOP) {
          window.clearTimeout(p.timer)
          press.current = null
        }
        return
      }
      // The icon stays over the pinned ones, and takes a place as it passes the middle of the next.
      let at = layDots(r, p.order, id, p.px)
      p.px = Math.max(at[p.order[0]] - 4, Math.min(at[p.order[p.order.length - 1]] + 4, x))
      for (;;) {
        const k = p.order.indexOf(id)
        const next = p.order[k + 1]
        const prev = p.order[k - 1]
        const to = next && p.px > at[next] ? k + 1 : prev && p.px < at[prev] ? k - 1 : -1
        if (to < 0) break
        p.order = moved(p.order, k, to)
        at = layDots(r, p.order, id, p.px)
      }
      layDots(r, p.order, id, p.px)
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => end(id, e.timeStamp),
    onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => end(id, e.timeStamp),
    // Alt and an arrow moves it a place, for the keyboard.
    onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      const order = now.current.pinned
      const k = order.indexOf(id)
      const to = k + (e.key === 'ArrowLeft' ? -1 : 1)
      if (to < 0 || to >= order.length) return
      e.preventDefault()
      orderPinned(moved(order, k, to))
    }
  })
  const end = (id: string, at: number): void => {
    const p = press.current
    if (!p || p.id !== id) return
    press.current = null
    window.clearTimeout(p.timer)
    if (!p.on) return
    droppedAt.current = at
    drop(p.order)
  }
  return {
    held,
    icons,
    handlers,
    /** The click that follows letting go of a drag doesn't turn the page. */
    justDropped: () => performance.now() - droppedAt.current < 400
  }
}

// Lay the dots out for a drag: Active projects' dot and the unpinned ones as wide as the swipe last drew them, the
// pinned ones as icons in `order`, and the one in your hand at `px`. Returns the middle of each one's place.
function layDots(
  r: HTMLElement,
  order: string[],
  held: string,
  px: number
): Record<string, number> {
  const buttons = [...r.querySelectorAll<HTMLElement>('[data-dot]')]
  const btn = buttons[0]?.offsetWidth ?? 0
  const byId = new Map(buttons.map((b) => [b.dataset.dotId ?? '', b]))
  const pins = new Set(order)
  const list = [
    byId.get(''),
    ...order.map((id) => byId.get(id)),
    ...buttons.filter((b) => b.dataset.dotId && !pins.has(b.dataset.dotId))
  ].filter((b): b is HTMLElement => !!b)
  // How wide the swipe drew a dot: its mark sits (button − width) / 2 in.
  const drawn = (b: HTMLElement): number => {
    const mark = b.querySelector<HTMLElement>('[data-dot-mark]')
    const t = /translateX\((-?[\d.]+)px\)/.exec(mark?.style.transform ?? '')
    return t ? btn - 2 * Number(t[1]) : (mark?.offsetWidth ?? 0)
  }
  const wide = list.map((b) => {
    const id = b.dataset.dotId
    if (!id || !pins.has(id)) return drawn(b)
    return id === held ? DRAG_HELD : DRAG_ICON
  })
  // The hairline goes before the first dot that isn't pinned, as in the swipe.
  const line = r.querySelector<HTMLElement>('[data-dot-divider]')
  const split = line ? list.findIndex((b) => b.dataset.dotId && !pins.has(b.dataset.dotId)) : -1
  let x =
    (r.offsetWidth -
      wide.reduce((sum, v) => sum + v + DOT_GAP, 0) -
      (split > 0 ? DIVIDER_ROOM : 0)) /
    2
  const at: Record<string, number> = {}
  list.forEach((b, k) => {
    if (line && k === split) {
      line.style.transform = `translateX(${x + DOT_GAP / 2}px)`
      x += DIVIDER_ROOM
    }
    const v = wide[k]
    const id = b.dataset.dotId ?? ''
    at[id] = x + (v + DOT_GAP) / 2
    b.style.transform =
      id === held
        ? `translate(${px - btn / 2}px, ${DRAG_LIFT}px)`
        : `translateX(${x + (v + DOT_GAP - btn) / 2}px)`
    x += v + DOT_GAP
  })
  return at
}

const moved = (list: string[], from: number, to: number): string[] => {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

// Active projects' dot (Keller, Dec 4): four painted dabs in a grid. They spread out and darken as you come to its
// page. Painted once at full width; the swipe only stretches it.
function CardsDot() {
  const id = 'page-dot-cards'
  const r = (x0: number, y0: number, x1: number, y1: number, seed: number, radius = 3) =>
    handPath(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1]
      ],
      { seed, radius, wobble: 0.6 }
    )
  // A two-by-two grid of dabs, an overview of everything (Keller picked it, Dec 4).
  const bars = [
    r(3, 2, 18, 9, 3, 2),
    r(22, 2, 37, 9, 4, 2),
    r(3, 11, 18, 18, 5, 2),
    r(22, 11, 37, 18, 6, 2)
  ]
  return (
    <span
      aria-hidden
      data-dot-mark
      className="absolute top-1/2 left-0 h-2.5 w-5 -translate-y-1/2 will-change-transform"
    >
      <span
        data-dot-stroke
        className="absolute inset-0 origin-left text-foreground/25 will-change-transform group-hover/dot:text-foreground/40"
      >
        <svg viewBox="0 0 40 20" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <defs>
            <Paint id={id} level="soft" seed={4} />
          </defs>
          {bars.map((d) => (
            <path key={d} d={d} fill="currentColor" filter={`url(#${id})`} />
          ))}
        </svg>
        <span
          data-dot-ink
          className="absolute inset-0 text-foreground/60 opacity-0 will-change-[opacity]"
        >
          <svg
            viewBox="0 0 40 20"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full"
          >
            {bars.map((d) => (
              <path key={d} d={d} fill="currentColor" filter={`url(#${id})`} />
            ))}
          </svg>
        </span>
      </span>
    </span>
  )
}

// A project's page dot is its icon (Keller picked it, Dec 6): small and a little faded away from its page, growing
// as you come to it, with a stroke of its paint under it, the watercolor kit's (Keller, Dec 4). Both are drawn
// once at full size; the swipe moves, scales and fades them.
// While you drag the pinned dots, each one's lifted icon takes its place (`hidden`).
function Dot({ project, hidden }: { project: string; hidden?: boolean }) {
  const { color } = useProjectIcon(project)
  const id = `page-dot-${project}`
  const seed = (project.length % 5) + 2
  return (
    <span
      aria-hidden
      data-dot-mark
      className={cn(
        'absolute top-1/2 left-0 size-5.5 -translate-y-1/2 transition-opacity duration-150 will-change-transform',
        hidden && 'opacity-0'
      )}
    >
      <span
        data-dot-icon
        className="absolute inset-0 flex items-center justify-center will-change-transform"
      >
        <ProjectMark project={project} look="tile" className="size-5.5" />
      </span>
      <span
        data-dot-stroke
        className="absolute inset-x-0.5 -bottom-2 h-1 origin-left opacity-0 will-change-transform"
      >
        <svg
          viewBox="0 0 40 8"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <defs>
            <Paint id={id} level="soft" seed={seed} />
          </defs>
          <path
            d={handPath(
              [
                [2, 1],
                [38, 1],
                [38, 7],
                [2, 7]
              ],
              { seed, radius: 3, wobble: 0.8 }
            )}
            fill={projectHex(color)}
            filter={`url(#${id})`}
          />
        </svg>
      </span>
    </span>
  )
}

// Active projects: side by side beside the nav, as cards with the same rows so they line up.
// Where each card sits follows the swipe (`reach` in ActiveNav), so it has no motion of its own.
function Board({
  ref,
  host,
  projects,
  navW,
  examples,
  onClose
}: {
  ref: Ref<HTMLDivElement>
  // Where it's drawn: beside the nav, in the same layer, so the nav stays on top of the cards that slide under it
  // and keeps its own swipes (Keller, Dec 6). On a phone, where the nav is a drawer, over the whole page.
  host: HTMLElement | null
  projects: Project[]
  navW: string
  /** The first visit: made-up projects in place of yours (app/overview-examples.tsx). */
  examples: boolean
  onClose: () => void
}) {
  useEffect(() => {
    // An Esc that put away the first visit's tip leaves the overview open.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && onClose()
    window.addEventListener('keydown', onKey)
    window.addEventListener('hashchange', onClose)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', onClose)
    }
  }, [onClose])
  // Pinned projects, then the ones your agent is working in, each under its label on the window's top strip, in
  // line with the nav's (Keller, Dec 4). A pinned project your agent isn't in goes gray.
  const groups = [
    { label: 'Pinned projects', quiet: true, projects: projects.filter((p) => p.pinned) },
    { label: 'Active projects', quiet: false, projects: projects.filter((p) => !p.pinned) }
  ].filter((g) => !examples && g.projects.length)
  // The row runs the window's whole width, under the nav (Keller, Dec 6): a card scrolled left slides in behind the
  // nav and fades away there, and on the right it bleeds to the window's edge.
  return createPortal(
    <div
      ref={ref}
      inert
      role="region"
      aria-label={OVERVIEW}
      style={{ '--nav-w': navW || undefined, opacity: 0 } as CSSProperties}
      className="pointer-events-none fixed will-change-[opacity] inset-y-0 right-0 left-0 z-50 flex flex-col overflow-hidden bg-sidebar px-2 pb-2 text-sidebar-foreground md:z-20 md:bg-transparent md:px-0"
    >
      {/* A short hairline on the top strip between the nav's Search and the board (Keller, Dec 6). */}
      <span
        data-board-top
        aria-hidden
        className="absolute top-0 left-(--nav-w) hidden h-(--titlebar-h) items-center will-change-[opacity] md:flex"
      >
        <span className="h-4 w-px bg-foreground/12" />
      </span>
      <div
        data-card-row
        className="pointer-events-auto relative flex min-h-0 flex-1 snap-x overflow-x-auto [scrollbar-width:none] md:scroll-pl-(--nav-w) md:pr-2 md:pl-(--nav-w) md:under-nav-fade"
      >
        {groups.map((g, n) => (
          <div key={g.label} className={cn('flex flex-none flex-col', n > 0 && 'relative ml-6')}>
            {n > 0 && (
              // The hairline between the two groups, in the gap, as far in from the window's top as the cards are from its bottom.
              <span aria-hidden className="absolute top-2 bottom-0 -left-3 w-px bg-foreground/12" />
            )}
            {/* The cards scroll; the group's label stays at the row's left edge while any of its cards show, until
                the next group's label takes its place (Keller, Dec 6). */}
            <h2
              data-title-bar
              data-board-top
              className="sticky left-0 flex h-(--titlebar-h) shrink-0 items-center self-start pr-3.5 pl-3.5 type-caption text-muted-foreground will-change-[opacity]"
            >
              {g.label}
            </h2>
            <div className="flex min-h-0 flex-1 gap-2">
              {g.projects.map((p) => (
                <ProjectCard
                  key={p.id}
                  project={p}
                  index={projects.indexOf(p)}
                  quiet={g.quiet && !agentWorking(p.id)}
                />
              ))}
            </div>
          </div>
        ))}
        {examples && <OverviewExamples />}
        {!projects.length && !examples && (
          <p className="p-4 text-sm text-muted-foreground">Pin a project to see it here.</p>
        )}
      </div>
      {/* What the first visit's tip keeps lit: the whole board, right of the nav. */}
      {examples && (
        <span
          data-overview-lit
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 left-(--nav-w)"
        />
      )}
    </div>,
    host ?? document.body
  )
}

// The swipe tips (Keller, Dec 6, app/onboarding.ts), once you have two projects or more of your own: how to switch
// between them, then how to reach the overview. They show whatever else is on the page, Needs you included (Keller,
// Dec 8). Each lights the whole of the nav's pages, sits beside them, and shows the swipe while it waits: the pages
// nudge toward the next project, then toward the overview with its ring (the pager's `nudge`). Doing what they say
// ends them (onAim in ActiveNav).
function SwipeTips({
  nav,
  pager,
  count
}: {
  nav: HTMLElement | null
  pager: RefObject<PagerApi | null>
  count: number
}) {
  const phone = useIsMobile()
  const open = useSyncExternalStore(headed.sub, headed.get)
  const want = count >= 2 && !open && !phone
  const one = useTipTurn('swipe-1', want, RANK['swipe-1'])
  const two = useTipTurn('swipe-2', want && hasSeen('swipe-1'), RANK['swipe-2'])
  // The nav's pages, once they're on the page.
  const [pages, setPages] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setPages(nav?.querySelector<HTMLElement>('[data-pages]') ?? null)
    )
    return () => cancelAnimationFrame(frame)
  }, [nav])
  const toward = one ? 'next' : two ? 'overview' : null
  useEffect(() => {
    const api = pager.current
    if (!toward || !pages || !api) return
    api.nudge(toward)
    return () => api.nudge(null)
  }, [toward, pages, pager])
  if (!pages || !toward) return null
  return one ? (
    <Hint
      anchor={pages}
      side="right"
      lit="whole"
      step="1 of 2"
      // Pressing elsewhere means you're on to something else, so the second tip doesn't follow it.
      onDismiss={() => {
        markSeen('swipe-1')
        markSeen('swipe-2')
      }}
      actions={
        <Button size="sm" variant="secondary" onClick={() => markSeen('swipe-1')}>
          Next
        </Button>
      }
    >
      Swipe here to switch projects.
    </Hint>
  ) : (
    <Hint
      anchor={pages}
      side="right"
      lit="whole"
      step="2 of 2"
      onDismiss={() => markSeen('swipe-2')}
      actions={
        <Button
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          onClick={() => markSeen('swipe-2')}
        >
          Skip
        </Button>
      }
    >
      Swipe all the way left to see every project at once.
    </Hint>
  )
}

// The overview's first visit (Keller, Dec 6, app/overview-examples.tsx): made-up projects fill the board, lit, and this
// tip sits beside them in the nav's column. Got it, a press anywhere else or Esc brings in your own projects.
function OverviewIntro({
  on,
  nav,
  board
}: {
  on: boolean
  nav: HTMLElement | null
  board: RefObject<HTMLDivElement | null>
}) {
  const there = useSyncExternalStore(landed.sub, landed.get)
  const show = useTipTurn('overview', on && there, RANK.overview)
  // The examples, the board they light up, and the nav's column the tip lines up with, once they're on the page.
  const [els, setEls] = useState<{
    examples: HTMLElement | null
    lit: HTMLElement | null
    pages: HTMLElement | null
  }>()
  useEffect(() => {
    if (!show) return
    const frame = requestAnimationFrame(() =>
      setEls({
        examples: board.current?.querySelector<HTMLElement>('[data-overview-examples]') ?? null,
        lit: board.current?.querySelector<HTMLElement>('[data-overview-lit]') ?? null,
        pages: nav?.querySelector<HTMLElement>('[data-pages]') ?? null
      })
    )
    return () => cancelAnimationFrame(frame)
  }, [show, nav, board])
  if (!show || !els?.examples) return null
  const done = () => markSeen('overview')
  return (
    <Hint
      anchor={els.examples}
      nubTo={els.lit}
      span={els.pages}
      side="left"
      onDismiss={done}
      actions={
        <Button size="sm" variant="secondary" onClick={done}>
          Got it
        </Button>
      }
    >
      See what’s happening in every project you’re working on.
    </Hint>
  )
}

// One project (Keller, Dec 6): its name and the arrow into it, then what changed since you looked, what needs you,
// who's on what, and today's changes at the bottom (app/board-card.tsx).
function ProjectCard({
  project,
  index,
  quiet
}: {
  project: Project
  index: number
  quiet: boolean
}) {
  const go = (path: string) => navigate(path)
  const { color } = useProjectIcon(project.id)
  return (
    <section
      data-card={project.id}
      aria-label={project.name}
      className="relative isolate flex w-(--active-card-w) flex-none snap-start flex-col overflow-hidden rounded-sheet bg-(--panel-tint) px-3 pb-3 will-change-[transform,opacity] [--muted-foreground:var(--muted-on-wash)]"
    >
      <CardWash color={projectWash(color)} seed={index + 3} quiet={quiet} />
      {/* The project's mark and name centered on top, a step heavier, with room before what's below (Keller, Dec 6). */}
      <header className="relative flex shrink-0 flex-col items-center gap-2 px-8 pt-4 pb-5">
        <ProjectMark
          project={project.id}
          look="tile"
          className={cn('size-10', quiet && 'grayscale')}
        />
        <h2 className="max-w-full truncate type-heading [-webkit-text-stroke:var(--text-title--stroke)_currentColor]">
          {project.name}
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Open ${project.name}`}
          onClick={() => go(`/p/${project.id}/home`)}
          className="absolute top-2.5 right-0 text-muted-foreground"
        >
          <ArrowUpRight />
        </Button>
      </header>
      <BoardSince project={project} />
      <BoardNeeds project={project} />
      <BoardPeople project={project} />
      <BoardToday project={project} />
    </section>
  )
}

// The project's color painted across the top of its card, fading out by --active-tint-reach (Keller, Dec 4):
// the watercolor kit's pigment, with its blooms and grain. The quiet words on the card go darker so they
// stay readable on it, as on Latest updates.
function CardWash({ color, seed, quiet }: { color: string; seed: number; quiet: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 -z-10 h-(--active-tint-reach) mask-b-from-30%',
        quiet && 'grayscale'
      )}
    >
      <PaintedFill color={color} seed={seed} radius={20} wobble={4} bleed={30} />
    </div>
  )
}
