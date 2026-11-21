import type { ReactNode } from 'react'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'
import { useRoomForFloatingTrigger, useRoomForTitleBarButtons } from './title-bar-room'

// The Duet tab and Chats (Keller, Nov 21, IA refresh, option A): the main nav stays as it is, and their list is the
// left column inside the page, on the paper, with a hairline between it and the conversation. In a narrow window
// only the conversation shows. ⌘B (or the title bar's button) hides the main nav; the list stays.
export function WithList({ list, children }: { list: ReactNode; children: ReactNode }) {
  const narrow = useIsMobile()
  if (narrow) return children
  return (
    <div className="flex min-h-0 flex-1">
      <div data-list-column className="flex min-h-0 w-(--list-column-w) shrink-0 flex-col border-r">
        {list}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

// The list's header: its name, then its buttons. It is the page's top bar: as tall as the conversation's header, and
// it moves the desktop window. While the nav is hidden in the desktop app the window's buttons need that strip, so the
// title drops a row below it (Keller, Nov 21) and the list keeps its width. On the web the nav's floating toggle is
// small, so the title just starts after it.
export function ListHeader({ title, children }: { title: string; children?: ReactNode }) {
  const roomForButtons = useRoomForTitleBarButtons()
  const roomForTrigger = useRoomForFloatingTrigger()
  if (roomForButtons)
    return (
      <>
        <div data-title-bar data-page-bar className="h-(--content-bar-h) shrink-0 border-b" />
        <div className="mt-2 flex h-9 shrink-0 items-center gap-1 pr-3 pl-4">
          <h2 className="min-w-0 flex-1 truncate type-section">{title}</h2>
          {children}
        </div>
      </>
    )
  return (
    <div
      data-title-bar
      data-page-bar
      className={cn(
        'flex h-(--content-bar-h) shrink-0 items-center gap-1 border-b pr-3 pl-4',
        roomForTrigger && 'pl-13'
      )}
    >
      <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
      {children}
    </div>
  )
}
