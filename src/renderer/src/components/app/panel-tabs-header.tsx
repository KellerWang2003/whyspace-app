import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

// The top row of a side panel beside a page (Keller, Nov 21): the panel's line tabs are its header, with any extra
// buttons (search) and the X at the right of the same row, a hairline under it. No title row above. Chat's Context
// panel set the look; the Library uses it too, so they stay alike. It moves the desktop window, like a page's top bar.
export function PanelTabsHeader<T extends string>({
  tabs,
  value,
  onValue,
  actions,
  onClose,
  closeLabel = 'Close',
  dense = false
}: {
  tabs: { value: T; label: string }[]
  value: T
  onValue: (value: T) => void
  actions?: ReactNode
  onClose: () => void
  closeLabel?: string
  // Tighter tabs, for a panel with many (Done for you's five), so they fit beside its buttons.
  dense?: boolean
}) {
  return (
    <header
      data-title-bar
      className="flex h-(--content-bar-h) shrink-0 items-center gap-2 border-b pr-1 pl-4"
    >
      <Tabs
        value={value}
        onValueChange={(v) => onValue(v as T)}
        className="min-w-0 flex-1 overflow-hidden"
      >
        <TabsList
          variant="line"
          className={dense ? '-ml-1' : '-ml-2'}
          data-dense={dense || undefined}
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
