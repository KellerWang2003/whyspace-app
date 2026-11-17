import { PanelLeftOpen } from 'lucide-react'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode
} from 'react'
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { ResizeHandle } from '@/components/app/resize-handle'
import { usePanelWidth } from '@/lib/use-panel-width'
import { RailSidebar } from '@/app/rail-sidebar'
import { TitleBarControls } from '@/components/app/title-bar'
import { platform } from '@/lib/platform'
import { setPanelCollapsed, usePanelCollapsed } from '@/app/rail-state'
import { useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { MY_PROJECTS, useDataVersion } from '@/lib/workspace'
import { LostConnection } from '@/app/rare-states'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/hooks/use-mobile'

export type Crumb = { label: string; to?: string }

// Pages that draw their own layout: the Components screen.
const BARE = ['dev']
// Pages with a list beside the rail, besides a project.
const PANEL_PAGES = ['duet', 'chats', 'settings']
const Hosted = createContext(false)

// One sidebar for every app page. Switching tabs swaps only the page beside it, so the rail stays
// put (and stays wide under the cursor) instead of being built again with each page.
export function ShellHost({ children }: { children: ReactNode }) {
  const [first] = useRoute()
  const { current } = useStore()
  if (!current || BARE.includes(first)) return children
  return (
    <Hosted value={true}>
      <Shell>{children}</Shell>
    </Hosted>
  )
}

// A page in the app. Its crumbs name it in the window's title: "Design · Whiskr · Whyspace".
export function AppShell({
  crumbs,
  children
}: {
  crumbs: Crumb[]
  actions?: ReactNode
  children: ReactNode
}) {
  const title = [...crumbs]
    .reverse()
    .map((c) => c.label)
    .filter(Boolean)
    .concat('Whyspace')
    .join(' · ')
  useEffect(() => {
    document.title = title
  }, [title])
  const page = <Page>{children}</Page>
  // Under ShellHost the sidebar is already there. A page shown outside it brings its own.
  return useContext(Hosted) ? page : <Shell>{page}</Shell>
}

function Shell({ children }: { children: ReactNode }) {
  const [sidebarWidth, setSidebarWidth] = usePanelWidth('sidebar', 256)
  const route = useRoute()
  // Outside a project, the Duet tab, Chats and Settings (or with the project panel folded) the sidebar
  // is just the rail; inside, the rail plus the project's panel, your Duet chats, the chat list or
  // the Settings list.
  const folded = usePanelCollapsed()
  // A project you're not in (No access) has no panel: the rail shows one only for your projects.
  useDataVersion()
  const panel =
    (route[0] === 'p' && MY_PROJECTS.some((p) => p.id === route[1])) ||
    PANEL_PAGES.includes(route[0])
  // Only a project panel folds; the other lists always show.
  const railOnly = !panel || (folded && route[0] === 'p')
  // Going to or from a page with the side panel swaps the panel and the page in the same frame: the
  // sidebar's width slide stays off until a frame has been drawn at the new width. Folding the panel
  // and ⌘B still slide.
  const wrap = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const sliding = Array.from(
      wrap.current?.querySelectorAll<HTMLElement>(
        '[data-slot=sidebar-gap], [data-slot=sidebar-container]'
      ) ?? []
    )
    const slide = (on: boolean) => {
      for (const s of sliding) s.style.transition = on ? '' : 'none'
    }
    slide(false)
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => slide(true))
    })
    return () => {
      cancelAnimationFrame(frame)
      slide(true)
    }
  }, [panel])
  return (
    <SidebarProvider
      ref={wrap}
      className="h-svh overflow-hidden"
      style={
        { '--sidebar-width': railOnly ? 'var(--rail-w)' : `${sidebarWidth}px` } as CSSProperties
      }
    >
      <CloseSheetOnNavigate />
      <TitleBarControls />
      <RailSidebar />
      {!railOnly && <SidebarResizer width={sidebarWidth} onWidth={setSidebarWidth} />}
      {children}
    </SidebarProvider>
  )
}

// The paper sheet: no top bar. The sidebar toggle only shows once the sidebar is hidden (⌘B also toggles it).
function Page({ children }: { children: ReactNode }) {
  // In a narrow window the sidebar is a sheet and its toggle floats top left: keep a strip for it.
  const narrow = useIsMobile()
  return (
    <SidebarInset className="relative min-h-0 min-w-0 overflow-hidden">
      <UnfoldButton />
      <FloatingTrigger />
      <div
        className={cn('relative flex min-h-0 flex-1 flex-col overflow-y-auto', narrow && 'pt-10')}
      >
        <LostConnection />
        {children}
      </div>
    </SidebarInset>
  )
}

// The sidebar now outlives the page, so in a narrow window its sheet closes when you go somewhere.
function CloseSheetOnNavigate() {
  const { setOpenMobile } = useSidebar()
  useEffect(() => {
    const close = () => setOpenMobile(false)
    window.addEventListener('hashchange', close)
    return () => window.removeEventListener('hashchange', close)
  }, [setOpenMobile])
  return null
}

function FloatingTrigger() {
  const { state, isMobile } = useSidebar()
  if (!isMobile && state === 'expanded') return null
  // The desktop app's title bar has its own sidebar button.
  if (!isMobile && platform.titleBar) return null
  return <SidebarTrigger className="absolute top-3 left-3 z-20" />
}

// A folded project panel comes back from the page's top left corner, where the panel was.
// top-3 puts its center on the rail logo's line.
// (Clicking the open project in the rail also brings it back.)
function UnfoldButton() {
  const route = useRoute()
  const folded = usePanelCollapsed()
  const { state, isMobile } = useSidebar()
  if (route[0] !== 'p' || !folded || isMobile || state !== 'expanded') return null
  // The desktop app's title bar has the button instead.
  if (platform.titleBar) return null
  return (
    <button
      onClick={() => setPanelCollapsed(false)}
      aria-label="Expand sidebar"
      className="absolute top-3 left-2 z-20 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <PanelLeftOpen className="size-4" />
    </button>
  )
}

// Drag the sidebar's right edge to resize it; double-click resets.
function SidebarResizer({ width, onWidth }: { width: number; onWidth: (w: number) => void }) {
  const { state, isMobile } = useSidebar()
  if (isMobile || state === 'collapsed') return null
  return (
    <ResizeHandle
      edge="right"
      getWidth={() => width}
      onWidth={onWidth}
      min={200}
      max={420}
      reset={256}
      className="fixed right-auto left-[calc(var(--sidebar-width)-4px)] z-30 hidden md:block"
    />
  )
}

export function PageHeader({
  title,
  description,
  actions
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="space-y-1">
        <h1 className="type-title">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}
