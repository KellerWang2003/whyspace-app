import type { ReactNode } from 'react'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'
import { useRoomForFloatingTrigger, useRoomForTitleBarButtons } from './title-bar-room'

// The Duet tab and Chats (Keller, Nov 21, IA refresh, option A): the main nav stays as it is, and their list is the
// left column inside the page, on the paper, with a hairline between it and the conversation. In a narrow window
// only the conversation shows. ⌘B (or the title bar's button) hides the main nav; the list stays.
export function WithList({ list, children }: { list: ReactNode; children: ReactNode }) {
  const narrow = useIsMobile()
  const roomForButtons = useRoomForTitleBarButtons()
  if (narrow) return children
  return (
    <div className="flex min-h-0 flex-1">
      <div
        data-list-column
        className={cn(
          'flex min-h-0 shrink-0 flex-col border-r',
          roomForButtons ? 'w-(--list-column-roomy-w)' : 'w-(--list-column-w)'
        )}
      >
        {list}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

// The list's header: its name, then its buttons. It is the page's top bar: as tall as the conversation's header, it
// moves the desktop window, and while the nav is hidden it leaves room for the window's buttons (or, on the web, the
// nav's floating toggle).
export function ListHeader({ title, children }: { title: string; children?: ReactNode }) {
  const roomForButtons = useRoomForTitleBarButtons()
  const roomForTrigger = useRoomForFloatingTrigger()
  return (
    <div
      data-title-bar
      data-page-bar
      className={cn(
        'flex h-(--content-bar-h) shrink-0 items-center gap-1 border-b pr-3 pl-4',
        roomForButtons && 'pl-(--titlebar-controls-w)',
        roomForTrigger && 'pl-13'
      )}
    >
      <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
      {children}
    </div>
  )
}
