import { useState, useSyncExternalStore, type DragEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  Archive,
  ChevronRight,
  LayoutGrid,
  Link2,
  MessageCircle,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Plus,
  Search
} from 'lucide-react'
import { WhyspaceMark } from '@/components/brand/logo'
import { AccountMenuContent } from '@/components/app/account-menu'
import { ProjectMark } from '@/components/app/project-mark'
import { PersonAvatar } from '@/components/app/person'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Sidebar, SidebarContent } from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { updateProject } from '@/lib/data'
import { platform } from '@/lib/platform'
import { PROJECT_TABS } from '@/lib/project-tabs'
import { linkTo, navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ME, MY_PROJECTS, change, useDataVersion } from '@/lib/workspace'
import { ChatsPanel } from './chats'
import { lastChat } from './chats-model'
import { DuetAvatar } from './duet-avatar'
import { DuetPanel } from './duet-page'
import { lastDuetChat } from './duet-state'
import { pigmentOf } from './hifi-model'
import { setNavExpanded, useNavLayout } from './nav-state'
import { setPinned, usePinned, usePinnedFilter } from './pins'
import { NewThreadDialog, ThreadIcon, ThreadMenu } from './thread-ui'
import { moveThread, useHidden, useThreads } from './threads'

// The main nav (Keller, Nov 21, IA refresh): one wide column with words instead of the rail and its panel.
// Search sits on top (⌘K), then Today, Duet and Chats, then your projects. A project's row is its Home and its
// threads sit right under it, so the nav has two levels you can pick: the project, or one of its threads.
// Decisions and artifacts are no longer pages here: they live in each page's Library (app/library.tsx).
// In the Duet tab and Chats, their own lists open in a panel beside the nav.
export function MainNav() {
  const route = useRoute()
  const { current, setNewProjectOpen, setSearchOpen } = useStore()
  useDataVersion()
  const pinnedOnly = usePinnedFilter()
  const openId = route[0] === 'p' ? route[1] : null
  const projects = pinnedOnly(MY_PROJECTS)
  const open = MY_PROJECTS.find((p) => p.id === openId)
  if (open && !projects.includes(open)) projects.push(open)
  const duet = route[0] === 'duet'
  const chats = route[0] === 'chats'
  const { panel, compact } = useNavLayout()

  return (
    <Sidebar className="z-30">
      <SidebarContent className="flex-row gap-0 overflow-hidden">
        {compact ? (
          <CompactNav projects={projects} route={route} />
        ) : (
          <nav aria-label="Main" className="flex w-(--nav-w) shrink-0 flex-col px-2 pb-2">
            {/* The desktop app's window buttons and its sidebar, back and forward buttons sit in this strip
              (components/app/title-bar.tsx). The web app shows the mark there instead, and beside a list
              the button that shrinks the nav back to its icons. */}
            <div data-title-bar className="flex h-(--titlebar-h) shrink-0 items-center px-2.5">
              {!platform.titleBar && <WhyspaceMark className="w-[20px]" />}
              {!platform.titleBar && panel && (
                <button
                  type="button"
                  onClick={() => setNavExpanded(false)}
                  aria-label="Show only icons"
                  title="Show only icons"
                  className="ml-auto flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                >
                  <PanelLeftClose className="size-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-(--nav-row-h) shrink-0 items-center gap-2.5 rounded-lg bg-background/60 px-2.5 text-sm text-muted-foreground outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            >
              <Search className="size-4" />
              <span className="flex-1 text-left">Search</span>
              <kbd className="font-sans text-xs opacity-80">⌘K</kbd>
            </button>

            <div className="mt-3 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
              <NavRow
                icon={<DateGlyph day={new Date().getDate()} />}
                label="Today"
                active={route[0] === 'today' || route.length === 0}
                onClick={() => navigate('/today')}
              />
              <NavRow
                icon={<DuetAvatar owner={ME.id} className="size-5" />}
                label="Duet"
                active={duet}
                onClick={() => navigate(lastDuetChat() ? `/duet/${lastDuetChat()}` : '/duet')}
              />
              <NavRow
                icon={<MessageCircle className="size-4" />}
                label="Chats"
                active={chats}
                onClick={() => navigate(lastChat() ? `/chats/${lastChat()}` : '/chats')}
              />

              <div className="mt-5 mb-1 flex h-7 shrink-0 items-center pr-1 pl-2.5 text-xs text-muted-foreground">
                <button
                  type="button"
                  onClick={() => navigate('/projects')}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                    route[0] === 'projects' && 'text-foreground'
                  )}
                  title="All projects"
                >
                  Projects
                  <LayoutGrid className="size-3" />
                </button>
                {/* Starting a project is for members of the workspace. */}
                {!current?.limited && (
                  <button
                    type="button"
                    onClick={() => setNewProjectOpen(true)}
                    aria-label="New project"
                    className="ml-auto flex size-6 items-center justify-center rounded-md outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                  >
                    <Plus className="size-3.5" />
                  </button>
                )}
              </div>
              {projects.map((p) => (
                <ProjectGroup key={p.id} id={p.id} name={p.name} route={route} />
              ))}
              {projects.length === 0 && (
                <p className="px-2.5 py-1 text-sm text-muted-foreground">No projects yet.</p>
              )}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="mt-2 flex h-10 shrink-0 items-center gap-2.5 rounded-lg px-2 text-sm outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:bg-foreground/5"
                  />
                }
              >
                <PersonAvatar id={ME.id} className="size-6" />
                <span className="min-w-0 flex-1 truncate text-left">{ME.name || 'Account'}</span>
              </DropdownMenuTrigger>
              <AccountMenuContent side="top" align="start" />
            </DropdownMenu>
          </nav>
        )}
        {/* The Duet tab and Chats keep their list in a panel of its own beside the nav, inside the sheet on a
            faint tint (globals.css, [data-rail-panel]), as before (Keller, Nov 21). */}
        {(duet || chats) && (
          <div data-rail-panel className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Beside the icons, the desktop app's window buttons sit over the panel's top. */}
            {platform.titleBar && compact && (
              <div data-title-bar className="h-(--titlebar-h) shrink-0" />
            )}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {duet ? <DuetPanel route={route} /> : <ChatsPanel route={route} />}
            </div>
          </div>
        )}
      </SidebarContent>
    </Sidebar>
  )
}

// The nav as icons, beside the Duet tab's or Chats' list: the same places, each with its name on hover.
function CompactNav({
  projects,
  route
}: {
  projects: { id: string; name: string }[]
  route: string[]
}) {
  const { current, setNewProjectOpen, setSearchOpen } = useStore()
  const openId = route[0] === 'p' ? route[1] : null
  return (
    <nav
      aria-label="Main"
      className="flex w-(--rail-w) shrink-0 flex-col items-center gap-(--rail-gap) px-(--rail-pad) pb-2"
    >
      <div data-title-bar className="flex h-(--titlebar-h) shrink-0 items-center justify-center">
        {!platform.titleBar && <WhyspaceMark className="w-[20px]" />}
      </div>
      <IconButton label="Search" hint="⌘K" onClick={() => setSearchOpen(true)}>
        <Search className="size-4" />
      </IconButton>
      <IconButton
        label="Today"
        active={route[0] === 'today' || route.length === 0}
        onClick={() => navigate('/today')}
      >
        <DateGlyph day={new Date().getDate()} />
      </IconButton>
      <IconButton
        label="Duet"
        active={route[0] === 'duet'}
        onClick={() => navigate(lastDuetChat() ? `/duet/${lastDuetChat()}` : '/duet')}
      >
        <DuetAvatar owner={ME.id} className="size-6" />
      </IconButton>
      <IconButton
        label="Chats"
        active={route[0] === 'chats'}
        onClick={() => navigate(lastChat() ? `/chats/${lastChat()}` : '/chats')}
      >
        <MessageCircle className="size-4" />
      </IconButton>
      <div className="my-1 h-px w-full shrink-0 bg-sidebar-border" />
      <div className="-mx-(--rail-pad) flex min-h-0 flex-col items-center gap-(--rail-gap) overflow-y-auto px-(--rail-pad)">
        {projects.map((p) => (
          <IconButton
            key={p.id}
            label={p.name}
            active={p.id === openId}
            onClick={() => navigate(`/p/${p.id}/home`)}
          >
            <ProjectMark project={p.id} look="tile" className="size-6" />
          </IconButton>
        ))}
        {!current?.limited && (
          <IconButton label="New project" onClick={() => setNewProjectOpen(true)}>
            <Plus className="size-4" />
          </IconButton>
        )}
      </div>
      <div className="flex-1" />
      {/* The web app has no title bar, so the button that brings the words back sits here. */}
      {!platform.titleBar && (
        <IconButton label="Show the full sidebar" onClick={() => setNavExpanded(true)}>
          <PanelLeftOpen className="size-4" />
        </IconButton>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={ME.name || 'Account'}
              className="mt-1 flex size-(--rail-tile) shrink-0 items-center justify-center rounded-full outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            />
          }
        >
          <PersonAvatar id={ME.id} className="size-7" />
        </DropdownMenuTrigger>
        <AccountMenuContent side="right" align="end" />
      </DropdownMenu>
    </nav>
  )
}

function IconButton({
  label,
  hint,
  active,
  onClick,
  children
}: {
  label: string
  hint?: string
  active?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            onClick={onClick}
            className={cn(
              'flex size-(--rail-tile) shrink-0 items-center justify-center rounded-lg outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-[current=page]:bg-background aria-[current=page]:hover:bg-background',
              !active && 'text-muted-foreground hover:text-sidebar-foreground'
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="right" data-rail-tip>
        {label}
        {hint && <span className="ml-1.5 opacity-60">{hint}</span>}
      </TooltipContent>
    </Tooltip>
  )
}

// The open page is a paper row, like the open tab used to be a paper tile. Hover is a faint gray.
const NAV_ROW =
  'group/row relative flex h-(--nav-row-h) w-full shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-sidebar-foreground outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-[current=page]:bg-background aria-[current=page]:hover:bg-background'

function NavRow({
  icon,
  label,
  active,
  onClick
}: {
  icon: ReactNode
  label: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={NAV_ROW}
    >
      <span
        className={cn(
          'flex size-5 shrink-0 items-center justify-center',
          !active && 'text-muted-foreground group-hover/row:text-sidebar-foreground'
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  )
}

// Which projects have their threads showing. The open project always does. Kept per browser.
const KEY = 'whyspace.nav.folded'
let folded: string[] = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]
  } catch {
    return []
  }
})()
const listeners = new Set<() => void>()
function setFolded(id: string, fold: boolean) {
  folded = fold ? [...new Set([...folded, id])] : folded.filter((x) => x !== id)
  try {
    localStorage.setItem(KEY, JSON.stringify(folded))
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l())
}
function useFolded() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => folded
  )
}

// A project: its row opens Home, the arrow shows or hides its threads, and on hover + starts a thread and ⋯ holds
// its settings. Its threads sit under it (drag to reorder).
function ProjectGroup({ id, name, route }: { id: string; name: string; route: string[] }) {
  const inProject = route[0] === 'p' && route[1] === id
  const onHome = inProject && route[2] !== 't' && route[2] !== 'settings'
  const isFolded = useFolded().includes(id)
  const showThreads = !isFolded
  const [creating, setCreating] = useState(false)
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  // Threads you've hidden stay out of the list, unless you're on one.
  const off = useHidden(id)
  const threads = useThreads(id).filter(
    (t) => !off.includes(t.id) || (inProject && route[2] === 't' && route[3] === t.id)
  )
  const drop = (e: DragEvent, before?: string) => {
    e.preventDefault()
    const moving = e.dataTransfer.getData('whyspace/thread')
    if (moving) moveThread(id, moving, before)
    setDragging(null)
    setOver(null)
  }

  return (
    <div className="flex flex-col gap-0.5">
      <div className="group/project relative">
        <a
          href={`#/p/${id}/home`}
          aria-current={onHome ? 'page' : undefined}
          onClick={() => isFolded && setFolded(id, false)}
          className={cn(NAV_ROW, 'pr-16')}
        >
          <ProjectMark project={id} look="tile" className="size-5" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
        </a>
        <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center">
          <span className="flex items-center opacity-0 group-focus-within/project:opacity-100 group-hover/project:opacity-100 has-data-popup-open:opacity-100">
            <ProjectMenu id={id} name={name} />
            <button
              type="button"
              onClick={() => setCreating(true)}
              aria-label={`New thread in ${name}`}
              className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            >
              <Plus className="size-3.5" />
            </button>
          </span>
          {threads.length > 0 && (
            <button
              type="button"
              onClick={() => setFolded(id, showThreads)}
              aria-label={showThreads ? `Hide ${name}’s threads` : `Show ${name}’s threads`}
              aria-expanded={showThreads}
              className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            >
              <ChevronRight
                className={cn('size-3.5 transition-transform', showThreads && 'rotate-90')}
              />
            </button>
          )}
        </div>
      </div>
      {showThreads && (
        <ul aria-label={`${name} threads`} className="flex flex-col gap-0.5">
          {threads.map((t) => {
            const active = inProject && route[2] === 't' && route[3] === t.id
            return (
              <li
                key={t.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('whyspace/thread', t.id)
                  e.dataTransfer.effectAllowed = 'move'
                  setDragging(t.id)
                }}
                onDragEnd={() => {
                  setDragging(null)
                  setOver(null)
                }}
                onDragOver={(e) => {
                  if (dragging) {
                    e.preventDefault()
                    setOver(t.id)
                  }
                }}
                onDrop={(e) => drop(e, t.id)}
                className={cn(
                  'group/thread relative',
                  dragging === t.id && 'opacity-40',
                  over === t.id &&
                    dragging !== t.id &&
                    'before:absolute before:inset-x-1 before:-top-0.5 before:h-0.5 before:rounded-full before:bg-foreground'
                )}
              >
                <a
                  href={`#/p/${id}/t/${t.id}`}
                  aria-current={active ? 'page' : undefined}
                  className={cn(NAV_ROW, 'pr-8 pl-(--nav-thread-indent)')}
                >
                  <ThreadIcon thread={t} style={{ color: pigmentOf(t) }} />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                </a>
                <ThreadMenu
                  projectId={id}
                  thread={t}
                  side="right"
                  trigger={
                    <button
                      aria-label={`${t.name} options`}
                      className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/thread:opacity-100 hover:bg-foreground/5 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:opacity-100"
                    >
                      <MoreHorizontal className="size-3.5" />
                    </button>
                  }
                />
              </li>
            )
          })}
          {dragging && (
            <li
              aria-hidden
              onDragOver={(e) => {
                e.preventDefault()
                setOver('__end')
              }}
              onDrop={(e) => drop(e)}
              className={cn(
                'relative h-3',
                over === '__end' &&
                  'before:absolute before:inset-x-1 before:top-0 before:h-0.5 before:rounded-full before:bg-foreground'
              )}
            />
          )}
        </ul>
      )}
      <NewThreadDialog projectId={id} open={creating} onOpenChange={setCreating} />
    </div>
  )
}

function ProjectMenu({ id, name }: { id: string; name: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`${name} options`}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <MoreHorizontal className="size-3.5" />
          </button>
        }
      />
      <DropdownMenuContent side="right" align="start" className="w-48">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Settings</DropdownMenuLabel>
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

// Archiving takes the project out of everyone's nav and lists. Settings brings it back.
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
      {pinned ? 'Hide from the sidebar' : 'Show in the sidebar'}
    </DropdownMenuItem>
  )
}

// Today's icon: a calendar page with the date, drawn like a Lucide icon (24 grid, round joins) so its line
// weight matches the other icons; the date is set in the page below the binding line.
function DateGlyph({ day }: { day: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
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
