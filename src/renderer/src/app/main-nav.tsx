import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
  type ReactNode
} from 'react'
import { toast } from 'sonner'
import {
  Archive,
  ArchiveRestore,
  LayoutGrid,
  Link2,
  MessageCircle,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  RefreshCw
} from 'lucide-react'
import { WhyspaceMark } from '@/components/brand/logo'
import { useUpdateReady, useUpdates } from '@/lib/use-updates'
import { AccountMenuContent } from '@/components/app/account-menu'
import { NavConnectApps } from './connect-apps-card'
import { ProjectMark } from '@/components/app/project-mark'
import { PersonAvatar } from '@/components/app/person'
import { CountBadge } from '@/components/app/count-badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Sidebar, SidebarContent, useSidebar } from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { platform } from '@/lib/platform'
import { linkTo, navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ME, MY_PROJECTS, PROJECTS, useDataVersion } from '@/lib/workspace'
import { lastChat, useUnread } from './chats-model'
import { DuetAvatar } from './duet-avatar'
import { lastDuetChat } from './duet-state'
import { inPinOrder, orderPinned, setPinned, usePinned, usePinnedFilter } from './pins'
import { NewThreadDialog } from './thread-ui'
import { peek, usePeeking } from './nav-peek'
import { archiveProject, bringBackProject } from './project-archive'
import { ActiveNav } from './active-nav'
import { useNavVersion } from './nav-version'

// The main nav (Keller, Nov 21, IA refresh): one wide column with words instead of the rail and its panel.
// Search sits on top (⌘K), then Today, Duet and Chats, then your projects. A project's row is its Home; its threads
// are a menu in the project's bar (app/project-header.tsx).
// Decisions and artifacts are no longer pages here: they live in each page's Library (app/library.tsx).
// The nav is the same on every page. The Duet tab's and Chats' own lists sit inside their pages (app/list-column.tsx).

export function MainNav() {
  // Active projects is the main nav; Settings › Navigation switches back to the classic one (app/nav-version.ts,
  // Keller, Dec 5).
  return useNavVersion() === 'classic' ? <ClassicNav /> : <ActiveNav />
}

function ClassicNav() {
  const route = useRoute()
  const { current, setNewProjectOpen, setSearchOpen } = useStore()
  useDataVersion()
  const pinnedOnly = usePinnedFilter()
  // Only your pinned projects (Keller, Nov 21), in the order you dragged them into (Keller, Nov 23); every
  // project is one click away in All projects.
  const pinned = inPinOrder(pinnedOnly(MY_PROJECTS))
  const reorder = usePinDrag(pinned.map((p) => p.id))
  const projects = reorder.order.flatMap((id) => pinned.find((p) => p.id === id) ?? [])
  const duet = route[0] === 'duet'
  const web = platform.kind === 'web'
  const chats = route[0] === 'chats'
  // Unread messages across your chats, live (Realtime): the same counts as each chat's row in Chats.
  const unread = Object.values(useUnread()).reduce((a, n) => a + n, 0)
  // While the nav is hidden it can peek in over the page (app/nav-peek.ts).
  const { state, isMobile } = useSidebar()
  const peeking = usePeeking() && state === 'collapsed' && !isMobile
  useEffect(() => {
    if (state === 'expanded' || isMobile) peek.close()
  }, [state, isMobile])
  useEffect(() => {
    if (!peeking) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && peek.close()
    window.addEventListener('keydown', onKey)
    window.addEventListener('hashchange', peek.close)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', peek.close)
    }
  }, [peeking])

  return (
    <Sidebar
      className="z-30"
      data-peek={peeking ? '' : undefined}
      onPointerEnter={(e) => peeking && e.pointerType === 'mouse' && peek.keep()}
      onPointerLeave={(e) => peeking && e.pointerType === 'mouse' && peek.leave()}
      onFocus={() => peeking && peek.keep()}
    >
      <SidebarContent className="flex-row gap-0">
        <nav aria-label="Main" className="flex w-(--nav-w) shrink-0 flex-col px-2 pb-2">
          {/* The desktop app's window buttons and its sidebar, back and forward buttons sit in this strip
              (components/app/title-bar.tsx). The web app shows the mark there instead. */}
          <div data-title-bar className="flex h-(--titlebar-h) shrink-0 items-center px-2.5">
            {/* While it peeks, the web app's floating toggle sits here instead. */}
            {!platform.titleBar && !peeking && <WhyspaceMark className="w-[20px]" />}
            {/* On the web, Search is an icon at the right of the mark's row (Keller, Dec 3). ⌘K still opens it. */}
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
          {!web && (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-(--nav-row-h) shrink-0 items-center gap-2.5 rounded-lg bg-background/60 px-2.5 text-sm text-muted-foreground outline-none hover:bg-background focus-ring"
            >
              <Search className="size-4" />
              <span className="flex-1 text-left">Search</span>
              <kbd className="font-sans text-xs opacity-80">⌘K</kbd>
            </button>
          )}
          <div
            className={cn('flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto', !web && 'mt-3')}
          >
            <NavRow
              icon={<DateGlyph day={new Date().getDate()} />}
              label="Today"
              active={route[0] === 'today' || route.length === 0}
              onClick={() => navigate('/today')}
            />
            <NavRow
              icon={<DuetAvatar owner={ME.id} hop className="size-5" />}
              label="Bobbin"
              active={duet}
              onClick={() => navigate(lastDuetChat() ? `/duet/${lastDuetChat()}` : '/duet')}
            />

            <NavRow
              icon={<LayoutGrid className="size-4" />}
              label="All projects"
              active={route[0] === 'projects'}
              onClick={() => navigate('/projects')}
            />

            <div className="mt-5 mb-1 flex h-7 shrink-0 items-center pr-1 pl-2.5 text-xs text-muted-foreground">
              <span>Pinned projects</span>
              {/* Starting a project is for members of the workspace. */}
              {!current?.limited && (
                <button
                  type="button"
                  onClick={() => setNewProjectOpen(true)}
                  aria-label="New project"
                  className="ml-auto flex size-6 items-center justify-center rounded-md outline-none hover:bg-foreground/5 hover:text-foreground focus-ring"
                >
                  <Plus className="size-3.5" />
                </button>
              )}
            </div>
            <div
              className="flex flex-col gap-0.5"
              data-dragging={reorder.dragging ? '' : undefined}
              onDragOver={reorder.over}
              onDrop={reorder.drop}
            >
              {projects.map((p) => (
                <ProjectGroup
                  key={p.id}
                  id={p.id}
                  name={p.name}
                  route={route}
                  dragging={reorder.dragging === p.id}
                  onDragStart={(e) => reorder.start(e, p.id)}
                  onDragEnd={reorder.end}
                />
              ))}
            </div>
            {projects.length === 0 && (
              <p className="px-2.5 py-1 text-sm text-muted-foreground">
                Pin a project to keep it here.
              </p>
            )}
          </div>
          {/* Chats sits at the bottom, above you (Keller, Nov 21), with how many messages wait for you. */}
          <div className="mt-2 shrink-0">
            <NavRow
              icon={<MessageCircle className="size-4" />}
              label="Chats"
              active={chats}
              count={unread}
              onClick={() => navigate(lastChat() ? `/chats/${lastChat()}` : '/chats')}
            />
          </div>
          <AccountFooter />
        </nav>
      </SidebarContent>
    </Sidebar>
  )
}

// You, under a hairline inset like the rows: your name, and the workspace you're in under it.
export function AccountFooter() {
  const { current } = useStore()
  // A new version is downloaded and waits for a restart: a row above you that restarts into it (Keller, Dec 12,
  // look A), a Forest dot on your face, and Restart in the menu. Nothing shows while it checks or downloads.
  const updateReady = useUpdateReady()
  const update = useUpdates()
  return (
    <>
      {/* Connect apps, until you put it away (Keller, Dec 15, app/connect-apps-card.tsx). */}
      <NavConnectApps />
      {updateReady && (update.small || update.next) && (
        <UpdateRow next={update.next} onRestart={() => platform.updates.install()} />
      )}
      <div className="mx-2.5 mt-2 h-px shrink-0 bg-border" />
      <div className="pt-2">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className="flex h-11 w-full shrink-0 items-center gap-2 rounded-lg px-2 text-left outline-none hover:bg-foreground/5 focus-ring data-popup-open:bg-foreground/5"
              />
            }
          >
            <span className="relative flex shrink-0">
              <PersonAvatar id={ME.id} className="size-6" />
              {updateReady && (
                <span
                  aria-label="Update ready"
                  className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-forest ring-2 ring-layer"
                />
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm">{ME.name || 'Account'}</span>
              <span className="truncate text-xs text-muted-foreground">
                {current?.name ||
                  (current?.ownerId === ME.id
                    ? 'Owner'
                    : current?.limited
                      ? 'Limited access'
                      : 'Member')}
              </span>
            </span>
          </DropdownMenuTrigger>
          <AccountMenuContent side="top" align="start" />
        </DropdownMenu>
      </div>
    </>
  )
}

// Restart to update, as a nav row with the new version at its end. A small update (src/main/screens/) has no version
// of its own and only reloads the window, so it says Reload. Also on the Components screen (#/dev).
export function UpdateRow({ next, onRestart }: { next?: string; onRestart: () => void }) {
  return (
    <button type="button" onClick={onRestart} className={cn(NAV_ROW, 'mt-1')}>
      <RefreshCw className="size-4 text-forest" />
      <span className="min-w-0 flex-1 truncate">
        {next ? 'Restart to update' : 'Reload to update'}
      </span>
      {next && <span className="shrink-0 type-caption text-muted-foreground">{next}</span>}
    </button>
  )
}

// The open page is a paper row, like the open tab used to be a paper tile. Hover is a faint gray.
// Keyboard focus is the app's one focus ring (focus-ring, Keller, Nov 24), drawn inside the row so the scrolling list
// can't cut it off.
export const NAV_ROW =
  'group/row relative flex h-(--nav-row-h) w-full shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-sidebar-foreground outline-none hover:bg-foreground/5 focus-ring aria-[current=page]:bg-background aria-[current=page]:hover:bg-background'

// `count`: only Chats shows one (Keller, Nov 21); no other row in the nav carries a number. Nothing shows at 0.
export function NavRow({
  icon,
  label,
  active,
  count,
  end,
  onClick,
  className
}: {
  icon: ReactNode
  label: string
  active?: boolean
  count?: number
  /** Something small at the row's right end, like the dot of a project your agent is working in. */
  end?: ReactNode
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={cn(NAV_ROW, className)}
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
      {count ? <CountBadge n={count} /> : null}
      {end}
    </button>
  )
}

// Dragging a pinned project reorders the list (Keller, Nov 23), the same way knots move on the board
// (components/app/tasks.tsx): the rows make room as it passes over them, and the new order shows at once and saves
// on drop. Dropped anywhere else, or Esc, puts it back.
const PIN_DRAG = 'whyspace/pinned-project'

function usePinDrag(ids: string[]) {
  // The order while a project is held, and which one.
  const [held, setHeld] = useState<{ id: string; order: string[] } | null>(null)
  const picked = useRef<string | null>(null)
  const order = held?.order ?? ids
  const end = (): void => {
    picked.current = null
    setHeld(null)
  }
  return {
    order,
    dragging: held?.id ?? null,
    end,
    start(e: DragEvent<HTMLElement>, id: string): void {
      e.dataTransfer.setData(PIN_DRAG, id)
      e.dataTransfer.effectAllowed = 'move'
      // The row fades a frame later, so the picture that follows the pointer is the whole row.
      picked.current = id
      requestAnimationFrame(() => picked.current === id && setHeld({ id, order: ids }))
    },
    // Over another row: the held one takes its place, above it in its top half and below it in its bottom half.
    over(e: DragEvent<HTMLElement>): void {
      if (!e.dataTransfer.types.includes(PIN_DRAG)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-pin]')
      const target = row?.dataset.pin
      if (!held || !row || !target || target === held.id) return
      const box = row.getBoundingClientRect()
      const rest = held.order.filter((x) => x !== held.id)
      const at = rest.indexOf(target) + (e.clientY < box.top + box.height / 2 ? 0 : 1)
      const next = [...rest.slice(0, at), held.id, ...rest.slice(at)]
      if (next.join() !== held.order.join()) setHeld({ ...held, order: next })
    },
    drop(e: DragEvent<HTMLElement>): void {
      if (!e.dataTransfer.types.includes(PIN_DRAG)) return
      e.preventDefault()
      const next = held?.order
      end()
      if (next && next.join() !== ids.join()) orderPinned(next)
    }
  }
}

// A project: its row opens Home and stays open on any of its threads, which are a menu in the project's bar now
// (app/project-header.tsx), not rows here (Keller, Nov 21). On hover, + starts a thread and ⋯ holds its settings.
// Drag the row to move it among your pinned projects.
function ProjectGroup({
  id,
  name,
  route,
  dragging = false,
  onDragStart,
  onDragEnd
}: {
  id: string
  name: string
  route: string[]
  dragging?: boolean
  onDragStart: (e: DragEvent<HTMLElement>) => void
  onDragEnd: () => void
}) {
  const open = route[0] === 'p' && route[1] === id && route[2] !== 'settings'
  const [creating, setCreating] = useState(false)
  return (
    <div data-pin={id} className={cn('group/project relative', dragging && 'opacity-40')}>
      <a
        href={`#/p/${id}/home`}
        aria-current={open ? 'page' : undefined}
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        // While one is held, the rows passing under it don't light up and their actions stay hidden.
        className={cn(NAV_ROW, 'pr-16', !open && 'in-data-dragging:hover:bg-transparent')}
      >
        <ProjectMark project={id} look="tile" className="size-5" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
      </a>
      <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center opacity-0 group-focus-within/project:opacity-100 group-hover/project:opacity-100 has-data-popup-open:opacity-100 in-data-dragging:hidden">
        <ProjectMenu id={id} name={name} />
        <button
          type="button"
          onClick={() => setCreating(true)}
          aria-label={`New thread in ${name}`}
          className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      <NewThreadDialog projectId={id} open={creating} onOpenChange={setCreating} />
    </div>
  )
}

// A project's options: Settings (its tabs are on its page), pin, copy link, archive. The nav's row and Home's bar share it; `trigger`
// replaces the row's small ⋯, and `side` where the menu opens. Archive is for members of the workspace, and an archived
// project's Home offers Bring back in its place (app/project-archive.ts).
export function ProjectMenu({
  id,
  name,
  trigger,
  side = 'right'
}: {
  id: string
  name: string
  trigger?: ReactElement
  side?: 'right' | 'bottom'
}) {
  const member = !useStore().current?.limited
  const archived = PROJECTS.find((p) => p.id === id)?.archived ?? false
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          trigger ?? (
            <button
              type="button"
              aria-label={`${name} options`}
              className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring"
            >
              <MoreHorizontal className="size-3.5" />
            </button>
          )
        }
      />
      <DropdownMenuContent side={side} align="start" className="w-48">
        <DropdownMenuItem onClick={() => navigate(`/p/${id}/settings/general`)}>
          <Settings />
          Settings
        </DropdownMenuItem>
        <PinItem id={id} />
        <DropdownMenuItem onClick={() => copyLink(id)}>
          <Link2 />
          Copy link
        </DropdownMenuItem>
        {member &&
          (archived ? (
            <DropdownMenuItem onClick={() => bringBackProject(id, name)}>
              <ArchiveRestore />
              Bring back
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem variant="destructive" onClick={() => archiveProject(id, name)}>
              <Archive />
              Archive
            </DropdownMenuItem>
          ))}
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

function PinItem({ id }: { id: string }) {
  const pinned = usePinned(id)
  return (
    <DropdownMenuItem onClick={() => setPinned(id, !pinned)}>
      {pinned ? <PinOff /> : <Pin />}
      {pinned ? 'Unpin from sidebar' : 'Pin to sidebar'}
    </DropdownMenuItem>
  )
}

// Today's icon: a calendar page with the date, drawn like a Lucide icon (24 grid, round joins) so its line
// weight matches the other icons; the date is set in the page below the binding line.
export function DateGlyph({ day }: { day: number }) {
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
