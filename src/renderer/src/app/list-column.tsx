import { useRef, type CSSProperties, type ReactNode } from 'react'
import { ResizeHandle } from '@/components/app/resize-handle'
import { usePanelWidth } from '@/lib/use-panel-width'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'
import { GLIDE, useRoomForFloatingTrigger, useRoomForTitleBarButtons } from './title-bar-room'

// The Duet tab and Chats (Keller, Nov 21, IA refresh, option A): the main nav stays as it is, and their list is the
// left column inside the page, on the paper, with a hairline between it and the conversation. In a narrow window
// only the conversation shows. ⌘S (or the title bar's button) hides the main nav; the list stays. Drag the list's
// right edge to resize it (Keller, Nov 23); double-click it to go back to the usual width.
export function WithList({ list, children }: { list: ReactNode; children: ReactNode }) {
  const narrow = useIsMobile()
  const column = useRef<HTMLDivElement>(null)
  const [width, setWidth] = usePanelWidth('list-column', 0)
  if (narrow) return children
  return (
    <div className="flex min-h-0 flex-1">
      <div
        ref={column}
        data-list-column
        style={width ? ({ '--list-column-w': `${width}px` } as CSSProperties) : undefined}
        className="relative flex min-h-0 w-(--list-column-w) shrink-0 flex-col border-r"
      >
        {list}
        <ResizeHandle
          edge="right"
          getWidth={() => column.current?.getBoundingClientRect().width ?? width}
          onWidth={setWidth}
          min={220}
          max={480}
          onReset={() => setWidth(0)}
        />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

// The list's header: its name, then its buttons. It is the page's top bar: as tall as the conversation's header, and
// it moves the desktop window. While the nav is hidden in the desktop app the window's buttons need that strip, so the
// title drops a row below it (Keller, Nov 21) and the list keeps its width. It slides down and back up with the nav,
// and the list makes room for it as it goes. On the web the nav's floating toggle is small, so the title just starts
// after it.
export function ListHeader({ title, children }: { title: string; children?: ReactNode }) {
  const roomForButtons = useRoomForTitleBarButtons()
  const roomForTrigger = useRoomForFloatingTrigger()
  return (
    <div className="relative shrink-0">
      <div data-title-bar data-page-bar className="h-(--content-bar-h) border-b" />
      <div
        className={cn(
          'absolute inset-x-0 top-0 flex h-(--content-bar-h) items-center gap-1 pr-3 pl-4',
          GLIDE,
          roomForButtons && 'translate-y-(--content-bar-h)',
          roomForTrigger && 'pl-13'
        )}
      >
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
        {children}
      </div>
      {/* The room the dropped title takes, growing as it slides down. */}
      <div
        aria-hidden
        className={cn(
          'transition-[height] duration-(--sidebar-duration) ease-(--sidebar-ease)',
          roomForButtons ? 'h-(--content-bar-h)' : 'h-0'
        )}
      />
    </div>
  )
}
