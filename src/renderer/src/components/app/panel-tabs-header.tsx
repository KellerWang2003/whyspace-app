import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useScrollFade } from '@/lib/use-scroll-fade'

// The top row of a side panel beside a page (Keller, Nov 21): the panel's line tabs are its header, with any extra
// buttons (search) and the X at the right of the same row, a hairline under it. No title row above. Chat's Context
// panel set the look; the Library uses it too, so they stay alike. It moves the desktop window, like a page's top bar.
// The tabs keep room between them; when they don't all fit, the row scrolls sideways and fades at the edge where more
// are hidden (Keller, Nov 23), and the open one scrolls into view. The row of tabs doesn't move the window: in the
// desktop app a part that moves the window swallows the wheel and the trackpad, so the row only scrolled with the
// pointer right on a tab, not in the room between them (Keller, Dec 2). The header beside the tabs still moves it.
export function PanelTabsHeader<T extends string>({
  tabs,
  value,
  onValue,
  actions,
  onClose,
  closeLabel = 'Close'
}: {
  tabs: { value: T; label: string }[]
  value: T
  onValue: (value: T) => void
  actions?: ReactNode
  onClose: () => void
  closeLabel?: string
}) {
  const fade = useScrollFade<HTMLDivElement>()
  const row = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    row.current
      ?.querySelector<HTMLElement>('[data-active]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [value])
  return (
    <header
      data-title-bar
      className="flex h-(--content-bar-h) shrink-0 items-center gap-2 border-b pr-1 pl-2"
    >
      <Tabs value={value} onValueChange={(v) => onValue(v as T)} className="min-w-0 flex-1">
        <TabsList
          variant="line"
          data-scroll
          data-no-drag
          className="scroll-fade max-w-full justify-start overflow-x-auto overflow-y-hidden"
          ref={(el: HTMLDivElement | null) => {
            row.current = el
            fade(el)
          }}
        >
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {actions}
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground"
        aria-label={closeLabel}
        onClick={onClose}
      >
        <X />
      </Button>
    </header>
  )
}
