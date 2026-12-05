import type { CSSProperties, ReactNode } from 'react'
import { Sidebar, SidebarContent, SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { Bloom } from '@/components/brand/bloom'
import { WhyspaceMark } from '@/components/brand/logo'
import { TitleBarControls } from '@/components/app/title-bar'
import { DockedPanel } from '@/components/app/docked-panel'
import { MAIN_COLUMN, PageWithSide, SIDE_CARD, SideColumn } from '@/app/project-side'
import { useLibrary } from '@/app/library-state'
import { usePanelWidth } from '@/lib/use-panel-width'
import { useIsMobile } from '@/hooks/use-mobile'
import { platform } from '@/lib/platform'
import { useRoute } from '@/lib/router'
import { cn } from '@/lib/utils'

/* Opening Whyspace (Keller, Dec 2): the page you're opening, as a painted skeleton, while your workspace loads. It's
   the same for every project, one placeholder where each piece of content lands with typical counts (4 pinned
   projects, 4 updated artifacts, 4 knots, 1 event, 3 cards in Who's on what), so nothing jumps when the page arrives.
   Every word and control is painted, the nav's too; only the logo, the sheet and the trays and cards that hold things
   show at once. It's laid out with the page's own parts (the sidebar, PageWithSide, the table), so it lines up. Once
   loaded the wash lifts off and the page settles in (App.tsx). */

// A line of words: as tall as the text's x-height, round at the ends.
function Line({ className }: { className?: string }) {
  return <Skeleton className={cn('h-2.5 rounded-full', className)} />
}
const Dot = ({ className }: { className?: string }) => (
  <Skeleton className={cn('size-5 shrink-0 rounded-full', className)} />
)
const Icon = ({ className }: { className?: string }) => (
  <Skeleton className={cn('size-4 shrink-0 rounded-sm', className)} />
)

// `route` shows another page's skeleton than the one in the address (the Components page).
export function OpeningSkeleton({
  label = 'Opening Whyspace',
  route
}: {
  label?: string
  route?: string[]
}) {
  const address = useRoute()
  const [first, , third] = route ?? address
  const page =
    first === 'p' ? (
      third === undefined || third === 'home' || third === 't' ? (
        <ProjectFrame library>
          <HomePage thread={third === 't'} />
        </ProjectFrame>
      ) : (
        <ProjectFrame>
          <ListPage />
        </ProjectFrame>
      )
    ) : first === 'projects' ? (
      <ProjectsPage />
    ) : first === 'chats' || first === 'duet' ? (
      <ChatsPage />
    ) : !first || first === 'today' || first === 'settings' ? (
      <TodayPage />
    ) : (
      <ListPage />
    )
  return (
    <Bloom className="isolate h-svh overflow-hidden bg-sidebar">
      <span role="status" className="sr-only">
        {label}
      </span>
      <div aria-hidden className="contents">
        <Shell active={first || 'today'}>{page}</Shell>
      </div>
    </Bloom>
  )
}

/* ---------- the shell ---------- */

function Shell({ active, children }: { active: string; children: ReactNode }) {
  const [navWidth] = usePanelWidth('nav', 232)
  // In a narrow window the nav is a sheet and its toggle floats top left over a strip (app-shell.tsx).
  const narrow = useIsMobile()
  return (
    <SidebarProvider
      className="h-svh overflow-hidden"
      style={{ '--nav-w': `${navWidth}px`, '--sidebar-width': `${navWidth}px` } as CSSProperties}
    >
      <Nav active={active} />
      <SidebarInset className="relative min-h-0 min-w-0 overflow-hidden">
        {platform.titleBar && (
          <div data-title-bar className="absolute inset-x-0 top-0 h-(--titlebar-h)" />
        )}
        {narrow && (
          <div className="absolute top-1.5 left-3 z-20 flex size-8 items-center justify-center">
            <Icon />
          </div>
        )}
        <div
          className={cn(
            '@container/page relative flex min-h-0 flex-1 flex-col overflow-hidden',
            narrow && 'pt-10'
          )}
        >
          {children}
        </div>
      </SidebarInset>
      <TitleBarControls />
    </SidebarProvider>
  )
}

// The main nav's rows where app/main-nav.tsx draws them. The page you're opening keeps its row's paper pill.
function Nav({ active }: { active: string }) {
  const row = (on: boolean, words: string, icon: ReactNode = <Icon />) => (
    <div
      className={cn(
        'flex h-(--nav-row-h) shrink-0 items-center gap-2.5 rounded-lg px-2.5',
        on && 'bg-background'
      )}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">{icon}</span>
      <Line className={words} />
    </div>
  )
  // Only the words are painted; icons and tiles arrive with the page.
  const tile = null
  return (
    <Sidebar className="z-30">
      <SidebarContent className="flex-row gap-0">
        <div className="flex w-(--nav-w) shrink-0 flex-col px-2 pb-2">
          <div data-title-bar className="flex h-(--titlebar-h) shrink-0 items-center px-2.5">
            {!platform.titleBar && <WhyspaceMark className="w-[20px]" />}
          </div>
          <div className="h-(--nav-row-h) shrink-0 rounded-lg bg-background/60" />
          <div className="mt-3 flex min-h-0 flex-1 flex-col gap-0.5">
            {row(active === 'today' || active === 'settings', 'w-12', null)}
            {row(active === 'duet', 'w-14', null)}
            {row(active === 'projects', 'w-20', null)}
            <div className="mt-5 mb-1 h-7 shrink-0" />
            {row(false, 'w-20', tile)}
            {row(false, 'w-14', tile)}
            {row(false, 'w-24', tile)}
            {row(false, 'w-16', tile)}
          </div>
          <div className="mt-2 shrink-0">{row(active === 'chats', 'w-12', null)}</div>
          <div className="mx-2 mt-2 h-px shrink-0 bg-border" />
          <div className="pt-2">
            <div className="flex h-11 items-center gap-2.5 px-2">
              <Skeleton className="size-6 shrink-0 rounded-full" />
              <Line className="w-16" />
            </div>
          </div>
        </div>
      </SidebarContent>
    </Sidebar>
  )
}

/* ---------- a project ---------- */

// The project's bar (app/project-header.tsx) and, while it's open, the Decisions and artifacts panel.
function ProjectFrame({ library, children }: { library?: boolean; children: ReactNode }) {
  const { open, full } = useLibrary()
  const docked = library && open
  return (
    <div className="flex min-h-0 flex-1">
      {!(docked && full) && (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-(--content-bar-h) shrink-0 items-center gap-2.5 border-b border-border pr-4 pl-5">
            <span className="size-5 shrink-0" />
            <Line className="w-16" />
          </div>
          <div className="@container/page flex min-h-0 flex-1 flex-col">{children}</div>
        </div>
      )}
      {docked && (
        <DockedPanel
          id="library"
          label="Decisions and artifacts"
          className={full ? 'flex-1' : 'w-(--panel-w)'}
        >
          <LibraryPanel />
        </DockedPanel>
      )}
    </div>
  )
}

function LibraryPanel() {
  return (
    <>
      <div className="flex h-(--content-bar-h) shrink-0 items-center gap-4 border-b border-border px-4">
        <Line className="w-16" />
        <Line className="w-16" />
        <Line className="w-14" />
      </div>
      <div className="flex flex-col gap-6 p-4">
        <div className="flex flex-col gap-3 rounded-card bg-tray p-4">
          <Line className="h-3 w-28" />
          <Line className="w-full" />
          <Line className="w-full" />
          <Line className="w-4/5" />
          <Line className="w-2/5" />
        </div>
        <div className="flex flex-col gap-1">
          {['w-3/4', 'w-1/2', 'w-2/3', 'w-3/5'].map((w, i) => (
            <div key={i} className="flex items-center gap-3 px-2 py-2.5">
              <Skeleton className="size-2.5 shrink-0 rounded-full" />
              <Line className={w} />
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

// Home and a thread (app/home.tsx): Latest updates and the knots, Events and Who's on what beside them. A thread has
// no Events.
function HomePage({ thread }: { thread?: boolean }) {
  return (
    <PageWithSide
      side={
        <>
          {!thread && <EventsCard />}
          <WhosOnWhat />
        </>
      }
    >
      <section className="flex flex-col gap-3">
        <div className="flex min-h-8 items-center gap-3">
          <Line className="h-3 w-28" />
        </div>
        <div className="flex flex-col gap-1 rounded-tray bg-tray p-(--tray-pad)">
          <div className="flex flex-col gap-5 overflow-hidden rounded-tray-inner bg-paper py-5">
            <div className="flex gap-4 px-5">
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex min-h-8 min-w-0 flex-1 items-center">
                <Line className="h-3 w-full max-w-xl" />
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:pl-12">
              <div className="h-2 mx-5" />
              <div className="flex gap-2 overflow-hidden px-5">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex w-40 shrink-0 flex-col rounded-xl bg-muted">
                    <div className="h-20 p-2.5 pb-0">
                      <Skeleton className="size-full rounded-lg" />
                    </div>
                    <div className="h-8" />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="h-9" />
        </div>
      </section>
      <section className="flex flex-col gap-3">
        {/* Like the page's: the heading, then the views and New knot, which wrap under it when the column is narrow. */}
        <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
          <Line className="h-3 w-12" />
          <div className="flex flex-1 items-center gap-2 *:shrink-0">
            <div className="flex h-8 items-center rounded-lg bg-muted px-3">
              <Line className="w-14" />
            </div>
            <div className="h-8 w-30" />
            <div className="h-8 w-28" />
            <div className="size-8" />
            <div className="ml-auto h-8 w-24" />
          </div>
        </div>
        <KnotsTable />
      </section>
    </PageWithSide>
  )
}

// The knots' table (app/task-list.tsx), with its own columns.
function KnotsTable() {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10 pl-4" />
          <TableHead className="w-28 @4xl:w-36"></TableHead>
          <TableHead />
          <TableHead className="w-28 @4xl:w-32"></TableHead>
          <TableHead className="w-24 @4xl:w-44"></TableHead>
          <TableHead className="w-24 pr-4 @4xl:w-28"></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {[0, 1, 2, 3].map((i) => (
          <TableRow key={i}>
            {/* The row's one line starts at its left edge (Keller, Dec 3). */}
            <TableCell colSpan={6} className="pl-4">
              <div className="flex h-5 items-center">
                <Line className={['w-56', 'w-44', 'w-52', 'w-36'][i]} />
              </div>
            </TableCell>
          </TableRow>
        ))}
        <TableRow>
          <TableCell colSpan={6} className="pl-4">
            <div className="h-2" />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )
}

// Events (app/coming-up.tsx): one day, one event.
function EventsCard() {
  return (
    <section className={cn('flex flex-col gap-3', SIDE_CARD)}>
      <div className="flex h-8 items-center">
        <Line className="h-3 w-14" />
      </div>
      <div className="flex flex-col gap-1">
        <div className="h-2" />
        <div className="flex items-center gap-3 px-2 py-1.5">
          <Line className="w-32" />
        </div>
      </div>
    </section>
  )
}

// Who's on what (app/people-cards.tsx): a card per person, their face and name, then their small tiles.
function WhosOnWhat() {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex h-8 items-center px-1">
        <Line className="h-3 w-24" />
      </div>
      <div className="flex flex-col gap-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="flex flex-col gap-2.5 overflow-hidden rounded-person-card border bg-paper p-(--person-card-pad)"
          >
            <span className="flex items-center gap-2.5 px-1">
              <Skeleton className="size-7 shrink-0 rounded-full" />
              <Line className="w-24" />
            </span>
            <span className="-mr-(--person-card-pad) flex gap-2">
              {[0, 1].map((j) => (
                <span
                  key={j}
                  className="flex w-46 shrink-0 flex-col rounded-card border bg-paper p-(--artifact-card-pad)"
                >
                  <Skeleton className="h-(--artifact-preview-h-strip) rounded-artifact-preview" />
                  <span className="flex h-8 items-center px-1.5">
                    <Line className="w-2/3" />
                  </span>
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

/* ---------- other pages ---------- */

// Today (app/today.tsx): its title, the card that needs you, what was handled, and the side column.
function TodayPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col @5xl/page:flex-row">
      <div className="min-w-0 flex-1">
        <div className={cn('relative gap-12', MAIN_COLUMN)}>
          <div className="flex flex-col gap-3 py-1">
            <Line className="h-5 w-24" />
            <div className="h-2.5" />
          </div>
          <section className="flex flex-col gap-5">
            <div className="flex h-8 items-center">
              <Line className="h-3 w-20" />
            </div>
            <div className="rounded-tray bg-tray p-(--tray-pad)">
              <div className="flex flex-col gap-4 rounded-tray-inner bg-paper p-5">
                <div className="h-5" />
                <Line className="h-3.5 w-3/4" />
                <Line className="w-full" />
                <Line className="w-1/2" />
                <div className="h-10" />
              </div>
            </div>
          </section>
          <section className="flex flex-col gap-5">
            <div className="flex h-8 items-center">
              <Line className="h-3 w-16" />
            </div>
            <div className="flex flex-col">
              {['w-3/5', 'w-1/2', 'w-2/3', 'w-2/5'].map((w, i) => (
                <div key={i} className="flex items-center gap-3 px-2 py-2.5">
                  <div className="size-5 shrink-0" />
                  <Line className={w} />
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
      <SideColumn>
        <EventsCard />
        <WhosOnWhat />
      </SideColumn>
    </div>
  )
}

// All projects (screens/projects.tsx): the title and New project, then three cards with their covers.
function ProjectsPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-6 sm:px-8 sm:pt-12 sm:pb-8">
      <div className="flex items-end justify-between gap-4">
        <Line className="h-5 w-36" />
        <Skeleton className="h-9 w-32 rounded-lg" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] items-start gap-6">
        {[0, 1, 2].map((i) => (
          <Card key={i} className="min-w-0 gap-0 overflow-hidden py-0 shadow-none">
            <Skeleton className="h-44 rounded-none" />
            <div className="flex flex-col gap-3 p-5">
              <div className="flex flex-col gap-2 pb-1">
                <Line className="h-3.5 w-32" />
                <div className="h-2" />
              </div>
              <Line className="w-2/3" />
              <div className="h-8" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}

// Chats and your Bobbin (app/chats.tsx, app/duet-page.tsx): the list on the left, a conversation beside it.
function ChatsPage() {
  const narrow = useIsMobile()
  const [width] = usePanelWidth('list-column', 0)
  return (
    <div className="flex min-h-0 flex-1">
      {!narrow && (
        <div
          style={width ? ({ '--list-column-w': `${width}px` } as CSSProperties) : undefined}
          className="flex min-h-0 w-(--list-column-w) shrink-0 flex-col border-r"
        >
          <div className="flex h-(--content-bar-h) shrink-0 items-center border-b pr-3 pl-4">
            <Line className="w-12" />
          </div>
          <ChatList className="p-2" />
        </div>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex h-(--content-bar-h) shrink-0 items-center gap-2.5 border-b px-5">
          <Dot />
          <Line className="w-24" />
        </div>
        <Conversation />
      </div>
    </div>
  )
}

/** The rows of a list of chats, painted. Chats and your Bobbin's chats show it while they load. */
export function ChatList({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="mx-2 my-2 h-2" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-2.5 px-2 py-2">
          <Skeleton className="size-6 shrink-0 rounded-full" />
          <span className="flex min-h-7 min-w-0 flex-1 items-center">
            <Line className={['w-20', 'w-24', 'w-16', 'w-28', 'w-20'][i % 5]} />
          </span>
        </div>
      ))}
    </div>
  )
}

/** A conversation, painted: a few messages, theirs and yours. */
export function Conversation() {
  const msg = (lines: string[], i: number) => (
    <div key={i} className="flex gap-3">
      <Skeleton className="size-7 shrink-0 rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
        <div className="h-2" />
        {lines.map((w, j) => (
          <Line key={j} className={w} />
        ))}
      </div>
    </div>
  )
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 p-6 sm:p-8">
      {[['w-3/4', 'w-1/2'], ['w-2/3'], ['w-4/5', 'w-3/5'], ['w-1/2']].map(msg)}
    </div>
  )
}

// Any other page: a title and a list.
function ListPage() {
  return (
    <div className={cn('gap-8', MAIN_COLUMN)}>
      <Line className="h-5 w-40" />
      <div className="flex flex-col gap-1 rounded-tray bg-tray p-(--tray-pad)">
        {['w-3/5', 'w-1/2', 'w-2/3', 'w-2/5', 'w-1/2'].map((w, i) => (
          <div key={i} className="flex items-center gap-3 rounded-tray-inner bg-paper px-4 py-4">
            <div className="size-2.5 shrink-0" />
            <Line className={w} />
          </div>
        ))}
      </div>
    </div>
  )
}
