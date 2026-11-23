import { useRef, type CSSProperties, type ReactNode } from 'react'
import { ResizeHandle } from '@/components/app/resize-handle'
import { usePanelWidth } from '@/lib/use-panel-width'
import { cn } from '@/lib/utils'

// A panel docked at a page's right (the Library, Done for you, a chat's Context): it takes room from the page and
// never covers it. Drag its left edge to make it wider or narrower (Keller, Nov 23); double-click the edge to go back
// to its usual width. The width is kept per panel, per browser. Until it's dragged it takes its theme width
// (`widthVar`). The panel's class reads it as `w-(--panel-w)`, or `lg:w-(--panel-w)` for one that only docks when wide.
export function DockedPanel({
  id,
  label,
  widthVar = '--library-w',
  className,
  handleClassName,
  children
}: {
  // Names the kept width: "library", "done", "chat-context".
  id: string
  label: string
  widthVar?: string
  className?: string
  // Where the drag edge shows ("hidden lg:block" for a panel that docks only when wide).
  handleClassName?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const [width, setWidth] = usePanelWidth(`docked.${id}`, 0)
  return (
    <aside
      ref={ref}
      aria-label={label}
      style={{ '--panel-w': width ? `${width}px` : `var(${widthVar})` } as CSSProperties}
      className={cn('relative flex shrink-0 flex-col border-l border-border', className)}
    >
      <ResizeHandle
        edge="left"
        getWidth={() => ref.current?.getBoundingClientRect().width ?? width}
        onWidth={setWidth}
        min={300}
        max={720}
        onReset={() => setWidth(0)}
        className={handleClassName}
      />
      {children}
    </aside>
  )
}
