import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

// The side column (Keller, Nov 21, IA refresh: Home follows Today). Today, a project's Home and a thread page all put
// Events and Who's on what in one column at the far right of the page, each in a soft card. While the Library is
// open on a project page, the cards move under the main content instead, one above the other.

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

// The column itself: full height at the right on wide windows with its own scroll, under the page on narrow ones.
export function SideColumn({ children }: { children: ReactNode }) {
  return (
    <aside
      aria-label="Events and people"
      className="flex shrink-0 flex-col gap-3 border-t p-6 sm:px-5 sm:py-12 xl:w-84 xl:overflow-y-auto xl:border-t-0"
    >
      {children}
    </aside>
  )
}

// A project or thread page with the side column. `children` is the page's main content, filling the width on the left.
// `stacked` (the Library is open): the side cards follow the main content instead.
// `foot`: docked at the foot of the main column (a new project's start, app/project-start.tsx). Beside the side
// column it stays in view at the bottom; stacked, it follows what's above it.
export function PageWithSide({
  stacked,
  side,
  foot,
  children
}: {
  stacked: boolean
  side: ReactNode
  foot?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto xl:flex-row xl:overflow-hidden">
      <div className="min-w-0 shrink-0 xl:flex-1 xl:shrink xl:overflow-y-auto">
        {/* The thread cards and knots size themselves to this column, not the window. */}
        <div className={cn('@container gap-8', PROJECT_COLUMN, foot && 'xl:min-h-full xl:pb-6')}>
          {children}
          {stacked && <div className="flex flex-col gap-3">{side}</div>}
          {foot && <div className="xl:sticky xl:bottom-6 xl:mt-auto">{foot}</div>}
        </div>
      </div>
      {!stacked && <SideColumn>{side}</SideColumn>}
    </div>
  )
}
