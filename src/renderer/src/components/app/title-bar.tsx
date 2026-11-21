import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, PanelLeft } from 'lucide-react'
import { useSidebar } from '@/components/ui/sidebar'
import { setNavExpanded, useNavLayout } from '@/app/nav-state'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { platform } from '@/lib/platform'

// The desktop app's own title bar on a Mac, like Cursor's: a --titlebar-h strip of the layer across the top,
// with the window's close, minimize and zoom buttons at its left (placed by src/main/index.ts). Dragging the
// strip moves the window. The web app and other systems keep their own title bar, so this draws nothing there.
// It sits over every screen, signed in or not; the app's pages add their buttons with TitleBarControls.
export function TitleBar() {
  if (!platform.titleBar) return null
  return (
    <div
      data-title-bar
      data-title-bar-strip
      aria-hidden
      className="fixed inset-x-0 top-0 z-40 h-(--titlebar-h)"
    />
  )
}

// The app's buttons in the bar, right of the window's: hide or show the sidebar, back and forward. They sit in the
// main nav's top strip (app/main-nav.tsx), and stay there over the page while the nav is hidden.
export function TitleBarControls() {
  const { state, toggleSidebar } = useSidebar()
  const { panel, compact } = useNavLayout()
  const { back, forward } = useHistorySteps()
  if (!platform.titleBar) return null
  // Beside the Duet tab's or Chats' list, the button grows the icons back to the full nav, and shrinks it again.
  const sidebar =
    state === 'collapsed'
      ? { label: 'Show sidebar', onClick: toggleSidebar }
      : compact
        ? { label: 'Show the full sidebar', onClick: () => setNavExpanded(true) }
        : panel
          ? { label: 'Show only icons', onClick: () => setNavExpanded(false) }
          : { label: 'Hide sidebar', onClick: toggleSidebar }
  return (
    <div
      data-title-bar
      className="fixed top-0 left-(--titlebar-inset) z-50 flex h-(--titlebar-h) items-center gap-1"
    >
      <BarButton label={sidebar.label} onClick={sidebar.onClick}>
        <PanelLeft />
      </BarButton>
      <BarButton label="Back" disabled={!back} onClick={() => history.back()}>
        <ArrowLeft />
      </BarButton>
      <BarButton label="Forward" disabled={!forward} onClick={() => history.forward()}>
        <ArrowRight />
      </BarButton>
    </div>
  )
}

function BarButton({
  label,
  hint,
  disabled,
  onClick,
  children
}: {
  label: string
  hint?: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring disabled:pointer-events-none disabled:opacity-40 [&>svg]:size-4"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {label}
        {hint && <span className="ml-1.5 opacity-60">{hint}</span>}
      </TooltipContent>
    </Tooltip>
  )
}

// Whether there's a page to go back or forward to. Every page has a link (lib/router.ts), so moving between
// pages adds to the window's history. Chromium's Navigation API says what's on either side.
type Steps = { canGoBack: boolean; canGoForward: boolean }
function read() {
  const nav = (window as { navigation?: Steps }).navigation
  return { back: nav?.canGoBack ?? true, forward: nav?.canGoForward ?? true }
}
function useHistorySteps() {
  const [steps, setSteps] = useState(read)
  useEffect(() => {
    const update = () => setSteps(read())
    window.addEventListener('hashchange', update)
    window.addEventListener('popstate', update)
    return () => {
      window.removeEventListener('hashchange', update)
      window.removeEventListener('popstate', update)
    }
  }, [])
  return steps
}
