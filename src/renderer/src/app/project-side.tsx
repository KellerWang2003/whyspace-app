import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

// The side column (Keller, Nov 21, IA refresh: Home follows Today). Today and a project's Home put Events and Who's on
// what in one column at the far right of the page, each in a soft card; a thread page puts only Who's on what there
// (Keller, Dec 5). The page goes by its own
// width, not the window's or whether a panel is open (Keller, Nov 23): the column stays at the right while the page
// has room for it beside the main content, and moves under it only once the page is narrow. The `page` container is
// the space a page gets: the window less the nav (components/app/app-shell.tsx), and on a project page less the
// Library too (app/content-bar.tsx). `@5xl/page:` (64rem) reads "the page is wide enough for the side column".

// The main column beside it: the same padding on Today, a project's Home and a thread page, so the title lines up
// with the side cards. Each page sets its own gap between sections. Today keeps a centered max width; a project's
// pages fill the width beside the side column (Keller, Nov 23).
const COLUMN_PAD = 'p-6 sm:px-12 sm:pt-12 sm:pb-16'
export const MAIN_COLUMN = cn('mx-auto flex w-full max-w-4xl flex-col', COLUMN_PAD)
export const PROJECT_COLUMN = cn('flex w-full flex-col', COLUMN_PAD)

// A side column card: the faintest gray on the paper. --side-bg lets avatar rings cut out against it.
export const SIDE_CARD =
  'rounded-card bg-[color-mix(in_oklab,var(--foreground)_2%,var(--background))] p-5 [--side-bg:color-mix(in_oklab,var(--foreground)_2%,var(--background))]'

// One side card with its header: a title, an optional count and an action at the right.
export function SideCard({
  title,
  count,
  action,
  children,
  className
}: {
  title: string
  count?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-label={title} className={cn('flex flex-col gap-5', SIDE_CARD, className)}>
      <div className="flex h-8 items-center gap-2">
        <h2 className="type-section">{title}</h2>
        {count !== undefined && (
          <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
        )}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  )
}

// The column itself: at the right of a wide page, under the page on a narrow one. The page scrolls as one, so its
// scroll bar sits at the window's right edge, never between the main column and the side (Keller, Dec 11); the column
// stays put at the top while the page scrolls, and scrolls on its own only when it's taller than the window.
// `paired`: a project's Home keeps its shape on a narrow page, as when the Decisions and artifacts panel is open
// (Keller, Dec 8): its cards sit straight under the page's content, lined up with it, in two columns, the groups it's
// given (SideGroup) side by side.
export function SideColumn({ children, paired }: { children: ReactNode; paired?: boolean }) {
  return (
    <aside
      aria-label="Events and people"
      className={cn(
        'flex shrink-0 flex-col gap-3 @5xl/page:sticky @5xl/page:top-0 @5xl/page:max-h-full @5xl/page:w-84 @5xl/page:overflow-y-auto',
        paired
          ? 'px-6 pb-6 sm:-mt-8 sm:flex-row sm:items-start sm:px-12 sm:pb-16 @5xl/page:mt-0 @5xl/page:flex-col @5xl/page:items-stretch @5xl/page:px-5 @5xl/page:py-12'
          : 'border-t p-6 sm:px-5 sm:py-12 @5xl/page:border-t-0'
      )}
    >
      {children}
    </aside>
  )
}

// One of a paired column's two groups: a column of its own on a narrow page, and nothing of its own beside the page,
// where its cards join the column in the order they ask for (`@5xl/page:order-*` on each card).
export function SideGroup({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-3 sm:flex-1 @5xl/page:contents">{children}</div>
}

// A project or thread page with the side column. `children` is the page's main content, filling the width on the left.
// `corner`: a small card floating at the page's bottom right, over the foot of the side column (a new project's
// start, app/project-start.tsx, Keller, Nov 24). The side column, and the whole page once it's narrow, leave room
// under their last item, so what's under the card can still scroll up clear of it.
export function PageWithSide({
  side,
  corner,
  paired,
  children
}: {
  side: ReactNode
  corner?: ReactNode
  // Its side is two SideGroups, side by side under the page when it's narrow.
  paired?: boolean
  children: ReactNode
}) {
  // The room to leave for the card: its height, or 0 while it shows nothing.
  const [room, setRoom] = useState(0)
  const measure = (el: HTMLElement | null) => {
    if (!el) return
    const ro = new ResizeObserver(() => setRoom(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto @5xl/page:flex-row @5xl/page:items-start">
        <div className="min-w-0 shrink-0 @5xl/page:flex-1 @5xl/page:shrink">
          {/* The thread cards and knots size themselves to this column, not the window. */}
          <div className={cn('@container gap-8', PROJECT_COLUMN)}>{children}</div>
        </div>
        <SideColumn paired={paired}>
          {side}
          {room > 0 && (
            <div
              aria-hidden
              className="order-last hidden shrink-0 @5xl/page:block"
              style={{ height: room }}
            />
          )}
        </SideColumn>
        {room > 0 && (
          <div aria-hidden className="shrink-0 @5xl/page:hidden" style={{ height: room }} />
        )}
      </div>
      {corner && (
        <div ref={measure} className="absolute right-5 bottom-5 z-10">
          {corner}
        </div>
      )}
    </div>
  )
}
