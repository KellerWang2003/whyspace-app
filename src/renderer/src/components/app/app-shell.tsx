import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from 'react'
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { ResizeHandle } from '@/components/app/resize-handle'
import { usePanelWidth } from '@/lib/use-panel-width'
import { MainNav } from '@/app/main-nav'
import { peekTriggerProps } from '@/app/nav-peek'
import { TitleBarControls } from '@/components/app/title-bar'
import { platform } from '@/lib/platform'
import { useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { LostConnection } from '@/app/rare-states'
import { ErrorBoundary } from '@/components/app/error-boundary'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/hooks/use-mobile'

export type Crumb = { label: string; to?: string }

// Pages that draw their own layout: the Components screen.
const BARE = ['dev']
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

// The main nav (app/main-nav.tsx) beside the page, both full height (Keller, Nov 21): there's no bar across the
// window. Drag the nav's edge to resize it; ⌘S or the title bar's button hides it.
function Shell({ children }: { children: ReactNode }) {
  const [navWidth, setNavWidth] = usePanelWidth('nav', NAV_W)
  return (
    <SidebarProvider
      className="h-svh overflow-hidden"
      style={{ '--nav-w': `${navWidth}px`, '--sidebar-width': `${navWidth}px` } as CSSProperties}
    >
      <CloseSheetOnNavigate />
      <MainNav />
      <SidebarResizer width={navWidth} onWidth={setNavWidth} />
      {children}
      {/* Last on purpose: the desktop app works out which parts of the window drag from the page in order, and a
          later strip that drags (the nav's top, the page's) would swallow these buttons' clicks. */}
      <TitleBarControls />
    </SidebarProvider>
  )
}

const NAV_W = 232

// The paper sheet: no top bar. The sidebar toggle only shows once the sidebar is hidden (⌘S also toggles it).
function Page({ children }: { children: ReactNode }) {
  // In a narrow window the sidebar is a sheet and its toggle floats top left: keep a strip for it.
  const narrow = useIsMobile()
  const route = useRoute()
  // Nothing here changes with the nav: a page's top is the same shown or hidden (Keller, Nov 21). Pages without a top
  // bar start low enough to clear the window's buttons either way; only things across (bars, the sheet's gap) move.
  return (
    <SidebarInset className="relative min-h-0 min-w-0 overflow-hidden">
      {/* In the desktop app the page's top moves the window, like the nav's top strip. It comes first, so
          everything you can click in the page (after it) stays clickable (globals.css). */}
      {platform.titleBar && (
        <div data-title-bar aria-hidden className="absolute inset-x-0 top-0 h-(--titlebar-h)" />
      )}
      <FloatingTrigger />
      {/* The `page` container: a page lays itself out by the room it has here, not by the window
          (app/project-side.tsx). */}
      <div
        data-page-scroll
        className={cn(
          '@container/page relative flex min-h-0 flex-1 flex-col overflow-y-auto',
          narrow && 'pt-10'
        )}
      >
        <LostConnection />
        {/* A page that breaks shows "Something went wrong" here, and the nav stays. */}
        <ErrorBoundary resetKey={route.join('/')}>{children}</ErrorBoundary>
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
  // The desktop app's title bar has its own sidebar button.
  if (!isMobile && platform.titleBar) return null
  const hidden = !isMobile && state === 'expanded'
  // Centered on a page's top bar (--content-bar-h), which starts after it (app/title-bar-room.ts). It fades in and out
  // with the nav's slide rather than popping.
  return (
    <SidebarTrigger
      {...peekTriggerProps(!isMobile && state === 'collapsed')}
      inert={hidden}
      className={cn(
        'absolute top-1.5 left-3 z-20 transition-opacity duration-(--sidebar-duration) ease-(--sidebar-ease)',
        hidden && 'pointer-events-none opacity-0'
      )}
    />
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
      max={360}
      reset={NAV_W}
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
