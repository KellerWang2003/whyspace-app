import { createContext, useContext, useId, useState, type ReactNode } from 'react'
import { cx } from '../lib/cx'

// The design system's Tabs, in two looks:
//   Segmented (the default): text, with a soft ink tile on the open tab.
//   Line: text, with a hand-drawn Forest marker under the open tab.
// <Tabs value={tab} onValueChange={setTab}>
//   <TabsList variant="line" aria-label="…"><TabsTrigger value="a">A</TabsTrigger>…</TabsList>
//   <TabsContent value="a">…</TabsContent>
// </Tabs>
// Arrow keys, Home and End move between tabs, and the tab you land on opens.

type TabsState = { value: string; select: (value: string) => void; id: string }
const TabsContext = createContext<TabsState | null>(null)
const ListContext = createContext<'default' | 'line'>('default')

function useTabs(): TabsState {
  const tabs = useContext(TabsContext)
  if (!tabs) throw new Error('TabsList, TabsTrigger and TabsContent go inside Tabs.')
  return tabs
}

// The ids of a tab and the panel it opens. Values can hold spaces, so they're encoded.
const tabId = (id: string, value: string): string => `${id}-tab-${encodeURIComponent(value)}`
const panelId = (id: string, value: string): string => `${id}-panel-${encodeURIComponent(value)}`

type TabsProps = {
  // Controlled: the open tab, and what to do when someone opens another.
  value?: string
  onValueChange?: (value: string) => void
  // Uncontrolled: the tab that starts open.
  defaultValue?: string
  className?: string
  children: ReactNode
}

export default function Tabs({
  value,
  onValueChange,
  defaultValue = '',
  className,
  children
}: TabsProps): React.JSX.Element {
  const [own, setOwn] = useState(defaultValue)
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const current = value ?? own
  const select = (next: string): void => {
    if (value === undefined) setOwn(next)
    onValueChange?.(next)
  }
  return (
    <TabsContext.Provider value={{ value: current, select, id }}>
      <div className={cx('tabs', className)}>{children}</div>
    </TabsContext.Provider>
  )
}

type ListProps = {
  variant?: 'default' | 'line'
  className?: string
  'aria-label'?: string
  children: ReactNode
}

export function TabsList({
  variant = 'default',
  className,
  children,
  ...aria
}: ListProps): React.JSX.Element {
  // Moves focus to the next tab that isn't disabled and opens it.
  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')
    )
    const at = tabs.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'ArrowRight'
        ? tabs[(at + 1) % tabs.length]
        : event.key === 'ArrowLeft'
          ? tabs[(at - 1 + tabs.length) % tabs.length]
          : event.key === 'Home'
            ? tabs[0]
            : event.key === 'End'
              ? tabs[tabs.length - 1]
              : undefined
    if (!next) return
    event.preventDefault()
    next.focus()
    next.click()
  }

  return (
    <ListContext.Provider value={variant}>
      <div
        role="tablist"
        className={cx('tabs-list', className)}
        data-variant={variant}
        onKeyDown={onKeyDown}
        {...aria}
      >
        {children}
      </div>
    </ListContext.Provider>
  )
}

type TriggerProps = {
  value: string
  // A number after the label, like "Decisions 4".
  count?: number
  disabled?: boolean
  children: ReactNode
}

export function TabsTrigger({ value, count, disabled, children }: TriggerProps): React.JSX.Element {
  const tabs = useTabs()
  const variant = useContext(ListContext)
  const open = tabs.value === value
  const filter = `${tabs.id}-marker-${encodeURIComponent(value)}`
  return (
    <button
      type="button"
      role="tab"
      id={tabId(tabs.id, value)}
      aria-selected={open}
      aria-controls={panelId(tabs.id, value)}
      tabIndex={open ? 0 : -1}
      disabled={disabled}
      className="tabs-trigger"
      data-state={open ? 'active' : 'inactive'}
      onClick={() => tabs.select(value)}
    >
      {children}
      {count !== undefined && <span className="tabs-count">{count}</span>}
      {variant === 'line' && (
        // The open tab's marker: a short stroke, roughened by the filter so it reads as drawn
        // by hand. The same drawing as the prototype's.
        <svg
          className="tabs-marker"
          viewBox="0 0 120 10"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <filter id={filter} x="-5%" y="-60%" width="110%" height="220%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={4} />
            <feDisplacementMap in="SourceGraphic" scale={2.2} />
          </filter>
          <path
            d="M4 6.2C24 4.4 50 5.6 74 4.5S106 5.4 116 4.1"
            fill="none"
            stroke="currentColor"
            strokeWidth={3.6}
            strokeLinecap="round"
            filter={`url(#${filter})`}
          />
        </svg>
      )}
    </button>
  )
}

// What a tab opens. Only the open tab's content renders.
export function TabsContent({
  value,
  className,
  children
}: {
  value: string
  className?: string
  children: ReactNode
}): React.JSX.Element | null {
  const tabs = useTabs()
  if (tabs.value !== value) return null
  return (
    <div
      role="tabpanel"
      id={panelId(tabs.id, value)}
      aria-labelledby={tabId(tabs.id, value)}
      className={className}
    >
      {children}
    </div>
  )
}
