import {
  useRef,
  type ComponentProps,
  type FocusEvent,
  type MouseEvent,
  type ReactNode
} from 'react'
import { toast } from 'sonner'
import {
  Archive,
  LayoutGrid,
  Link2,
  MessageCircle,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Search
} from 'lucide-react'
import { WhyspaceMark } from '@/components/brand/logo'
import { platform } from '@/lib/platform'
import { AccountMenuContent } from '@/components/app/account-menu'
import { ProjectMark } from '@/components/app/project-mark'
import { NewMenu } from '@/app/new-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Sidebar, SidebarContent } from '@/components/ui/sidebar'
import { ME, MY_PROJECTS, change, useDataVersion } from '@/lib/workspace'
import { updateProject } from '@/lib/data'
import { PersonAvatar } from '@/components/app/person'
import { linkTo, navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { usePanelWidth } from '@/lib/use-panel-width'
import { ProjectNavList } from './sidebar'
import { ChatsPanel } from './chats'
import { lastChat } from './chats-model'
import { DuetAvatar } from './duet-avatar'
import { DuetPanel } from './duet-page'
import { lastDuetChat } from './duet-state'
import { PROJECT_TABS } from '@/lib/project-tabs'
import { RailPeekLayer, closePeek, enterPeek, leavePeek, usePeekKey } from './rail-peek'
import { setPanelCollapsed, usePanelCollapsed } from './rail-state'
import { FoldPanelButton } from './fold-panel'
import { setPinned, usePinned, usePinnedFilter } from './pins'

// Clicking the open project again brings back its folded panel.
const unfold = () => setPanelCollapsed(false)

// The sidebar, rail version: built for many projects with many threads.
// A thin rail, in the order people use it: Today, Duet, All projects, then your pinned projects. Chats sits at the
// bottom above your photo. Search lives in the bar across the top (components/app/title-bar.tsx), and there's no
// logo in the rail. Counts on the tabs are hidden for now (Keller, Nov 19: people couldn't tell what they counted).
// The panel beside the rail shows in a project (that project), in the Duet tab (your chats with your Duet) and in
// Chats (the chat list). It sits inside the paper sheet on a faint tint (globals.css, [data-rail-panel]).
// While no panel is open, hovering a tab that has one floats that panel over the page, and clicking the tab opens it
// for good in the same spot. While one is open, every tab shows only its name. Settings opens over the page.
// The rail is --rail-w wide (tiles --rail-tile, styles/globals.css); AppShell shrinks the sidebar to that everywhere else.
// `at` lets the design system page show the rail on a given page.
export function RailSidebar({ at }: { at?: string[] } = {}) {
  const here = useRoute()
  const route = at ?? here
  const { current, setNewProjectOpen, setSearchOpen } = useStore()
  useDataVersion()
  const projects = MY_PROJECTS
  const pinnedOnly = usePinnedFilter()
  const openId = route[0] === 'p' ? route[1] : null
  const open = projects.find((p) => p.id === openId)
  // Only pinned projects sit in the rail. An unpinned project you open from All projects shows at the end while it's open.
  const inRail = pinnedOnly(projects)
  if (open && !inRail.includes(open)) inRail.push(open)
  const duet = route[0] === 'duet'
  const chats = route[0] === 'chats'
  const folded = usePanelCollapsed()
  const panel = (!!open && !folded) || duet || chats
  // The floating panel is as wide as the panel it previews (the sidebar's width, less the rail).
  const [sidebarWidth] = usePanelWidth('sidebar', 256)
  const peekWidth = Math.max(200, sidebarWidth - 52)
  // Floating panels only while no panel is open; otherwise a tab shows its name.
  const float = (content: ReactNode) => (panel ? undefined : content)
  const railRef = useRef<HTMLElement>(null)

  return (
    // z-30 keeps the rail above the page's own layers (sticky rows, the calendar's now line).
    <Sidebar className="z-30">
      <SidebarContent className="flex-row gap-0 overflow-visible">
        <div className="relative z-10 w-(--rail-w) shrink-0">
          <nav ref={railRef} aria-label="Rail" className={RAIL}>
            {/* The web app has no title bar, so it keeps the Whyspace mark on top and search in the rail
                (Keller, Nov 20). The desktop app shows no mark and keeps search in its title bar. */}
            {!platform.titleBar && (
              <>
                <div className="mt-(--sheet-gap) flex h-9 w-full shrink-0 items-center justify-center">
                  <WhyspaceMark className="w-[22px]" />
                </div>
                <div className="mx-1.5 my-1 h-px shrink-0 bg-sidebar-border" />
              </>
            )}
            <div data-rail-zone className="flex min-h-0 flex-col gap-(--rail-gap)">
              {!platform.titleBar && (
                <RailButton label="Search" hint="⌘K" onClick={() => setSearchOpen(true)}>
                  <Search className="size-4" />
                </RailButton>
              )}
              <RailButton
                label="Today"
                active={route[0] === 'today' || route.length === 0}
                onClick={() => navigate('/today')}
              >
                <DateGlyph day={new Date().getDate()} />
              </RailButton>
              {/* Your Duet's own face, a painted pebble like the project tiles. It opens on the chat you had open. */}
              <RailButton
                label="Duet"
                active={duet}
                peekWidth={peekWidth}
                panel={float(<DuetPanel route={route} />)}
                onClick={() => navigate(lastDuetChat() ? `/duet/${lastDuetChat()}` : '/duet')}
              >
                <DuetAvatar owner={ME.id} className="size-[30px]" />
              </RailButton>
              <RailButton
                label="All projects"
                active={route[0] === 'projects'}
                onClick={() => navigate('/projects')}
              >
                <LayoutGrid className="size-4" />
              </RailButton>
              <div className="mx-1.5 my-1 h-px shrink-0 bg-sidebar-border" />
              <div
                data-rail-projects
                className="-mx-(--rail-pad) flex min-h-0 flex-col gap-(--rail-gap) overflow-y-auto px-(--rail-pad)"
              >
                {inRail.map((p) => (
                  <RailButton
                    key={p.id}
                    data-rail-project
                    label={p.name}
                    active={p.id === openId}
                    peekWidth={peekWidth}
                    panel={float(<ProjectPanel id={p.id} name={p.name} route={route} />)}
                    onClick={() => {
                      if (p.id === openId) unfold()
                      navigate(`/p/${p.id}/home`)
                    }}
                  >
                    {/* A painted tile (Nov 14), its icon 18px. */}
                    <ProjectMark project={p.id} look="tile" className="size-[30px]" />
                  </RailButton>
                ))}
                {/* Starting a project is for members of the workspace. */}
                {!current?.limited && (
                  <RailButton label="New project" onClick={() => setNewProjectOpen(true)}>
                    <Plus className="size-4 text-muted-foreground" />
                  </RailButton>
                )}
              </div>
            </div>
            <div className="flex-1" />
            {/* Chat is secondary (most teams keep Slack), so it sits low, above your photo, out of the way of the work. */}
            <RailButton
              label="Chats"
              active={chats}
              className="mt-1"
              peekWidth={peekWidth}
              panel={float(<ChatsPanel route={route} />)}
              onClick={() => navigate(lastChat() ? `/chats/${lastChat()}` : '/chats')}
            >
              <MessageCircle className="size-4" />
            </RailButton>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <RailButton
                    label={current?.name ?? 'Account'}
                    tip={false}
                    className="mt-1 rounded-full"
                  >
                    <PersonAvatar id={ME.id} className="size-8" />
                  </RailButton>
                }
              />
              <AccountMenuContent side="right" align="end" />
            </DropdownMenu>
          </nav>
          <RailPeekLayer rail={railRef} />
        </div>

        {/* The panel only exists inside a project, in the Duet tab and in Chats. Other pages get the rail alone. */}
        {/* Only a project panel folds; the Duet and Chats lists always show. */}
        {panel && (
          <div data-rail-panel className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 overflow-y-auto">
              {open ? (
                <ProjectPanel id={open.id} name={open.name} route={route} />
              ) : duet ? (
                <DuetPanel route={route} />
              ) : (
                <ChatsPanel route={route} />
              )}
            </div>
          </div>
        )}
      </SidebarContent>
    </Sidebar>
  )
}

// Today's icon: a calendar page with the date, drawn like a Lucide icon (24 grid, round joins) so its line
// weight matches the other rail icons; the date is set in the page below the binding line.
function DateGlyph({ day }: { day: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="lucide size-4"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M3 9h18M8 2v4M16 2v4" />
      <text
        x="12"
        y="19.25"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontSize="9"
        fontWeight="600"
        className="tabular-nums"
      >
        {day}
      </text>
    </svg>
  )
}

const RAIL =
  'absolute inset-y-0 left-0 flex w-(--rail-w) flex-col gap-(--rail-gap) overflow-hidden bg-sidebar px-(--rail-pad) py-2'

// The open tab is a paper tile with its icon in full ink (globals.css). The other icons stay quiet gray until
// hovered, and hover is a faint gray, so a hovered tab never reads as the open one.
const TAB =
  'group/tab relative flex h-(--rail-tile) w-full shrink-0 items-center rounded-lg text-left text-sidebar-foreground outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring'
const ICON_QUIET =
  'text-muted-foreground group-hover/tab:text-sidebar-foreground group-focus-visible/tab:text-sidebar-foreground group-data-popup-open/tab:text-sidebar-foreground group-data-peeking/tab:text-sidebar-foreground'

// A rail tab. Hover shows its name, or the panel it opens (`panel`, given only while no panel is open).
function RailButton({
  label,
  hint,
  active,
  panel,
  peekWidth,
  tip = true,
  className,
  children,
  onClick,
  ...props
}: {
  label: string
  hint?: string
  active?: boolean
  panel?: ReactNode
  peekWidth?: number
  tip?: boolean
  children: ReactNode
} & ComponentProps<'button'>) {
  const peeking = usePeekKey() === label && !!panel
  // A mouse click doesn't leave focus in the rail, so a dialog closing later doesn't hand focus back to it.
  const click = (e: MouseEvent<HTMLButtonElement>) => {
    closePeek()
    if (e.detail > 0) e.currentTarget.blur()
    onClick?.(e)
  }
  // The rail's one peek (rail-peek.tsx): the floating panel, or the name.
  const peek =
    panel || tip
      ? (el: HTMLElement) =>
          enterPeek({
            key: label,
            el,
            kind: panel ? 'panel' : 'tip',
            width: peekWidth,
            content: panel ?? (
              <>
                {label}
                {hint && <span className="ml-1.5 opacity-60">{hint}</span>}
              </>
            )
          })
      : null
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      data-peeking={peeking || undefined}
      className={cn(TAB, className)}
      onClick={click}
      onPointerEnter={
        peek
          ? (e) => {
              if (e.pointerType === 'mouse') peek(e.currentTarget)
            }
          : undefined
      }
      onPointerLeave={peek ? leavePeek : undefined}
      onFocus={
        peek
          ? (e: FocusEvent<HTMLButtonElement>) => {
              if (e.currentTarget.matches(':focus-visible')) peek(e.currentTarget)
            }
          : undefined
      }
      onBlur={peek ? leavePeek : undefined}
      {...props}
    >
      <span
        data-rail-icon
        className={cn(
          'relative flex size-(--rail-tile) shrink-0 items-center justify-center',
          !active && ICON_QUIET
        )}
      >
        {children}
      </span>
    </button>
  )
}

// The open project fills the panel: name with its actions, then its pages and threads.
function ProjectPanel({ id, name, route }: { id: string; name: string; route: string[] }) {
  return (
    <div className="p-2">
      <div className="mb-3 flex h-9 items-center gap-1 pr-1 pl-3">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
        <NewMenu
          project={{ id, name }}
          side="right"
          trigger={
            <button
              aria-label={`New in ${name}`}
              className="flex size-6 items-center justify-center rounded-md hover:bg-sidebar-accent"
            >
              <Plus className="size-4" />
            </button>
          }
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                aria-label={`${name} settings`}
                className="flex size-6 items-center justify-center rounded-md hover:bg-sidebar-accent"
              >
                <MoreHorizontal className="size-4" />
              </button>
            }
          />
          <DropdownMenuContent side="right" align="start" className="w-48">
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              Settings
            </DropdownMenuLabel>
            {PROJECT_TABS.map(([key, label]) => (
              <DropdownMenuItem key={key} onClick={() => navigate(`/p/${id}/settings/${key}`)}>
                {label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <PinItem id={id} />
            <DropdownMenuItem onClick={() => copyLink(id)}>
              <Link2 />
              Copy link
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => archive(id, name)}>
              <Archive />
              Archive
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <FoldPanelButton />
      </div>
      <ProjectNavList id={id} route={route} className="mx-0 translate-x-0 border-l-0 px-0" />
    </div>
  )
}

// Copies the project's link: it opens the web app on the project's Home, for anyone in the project.
// Where the browser won't copy, the toast shows the link to copy by hand.
function copyLink(id: string) {
  const link = linkTo(`/p/${id}/home`)
  const copied = navigator.clipboard?.writeText(link) ?? Promise.reject(new Error('No clipboard'))
  copied.then(
    () => toast('Link copied'),
    () => toast.error('Copying didn’t work. Copy the link from here.', { description: link })
  )
}

// Archiving takes the project out of everyone's rail and lists. Settings brings it back.
function archive(id: string, name: string) {
  navigate('/projects')
  void change(
    () => updateProject(id, { archived_at: new Date().toISOString() }),
    `${name} archived`
  )
}

function PinItem({ id }: { id: string }) {
  const pinned = usePinned(id)
  return (
    <DropdownMenuItem onClick={() => setPinned(id, !pinned)}>
      {pinned ? <PinOff /> : <Pin />}
      {pinned ? 'Unpin from rail' : 'Pin to rail'}
    </DropdownMenuItem>
  )
}
