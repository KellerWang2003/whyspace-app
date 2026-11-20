import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, PanelLeft, Search } from 'lucide-react'
import { WhyspaceMark } from '@/components/brand/logo'
import { setPanelCollapsed, usePanelCollapsed } from '@/app/rail-state'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { platform } from '@/lib/platform'
import { useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { MY_PROJECTS, useDataVersion } from '@/lib/workspace'

// The desktop app's own title bar on a Mac, like Cursor's: a --titlebar-h strip of the layer across the top,
// with the window's close, minimize and zoom buttons at its left (placed by src/main/index.ts). Dragging the
// strip moves the window. The web app and other systems keep their own title bar, so this draws nothing there.
// It sits over every screen, signed in or not; the app's pages add their buttons with TitleBarControls.
export function TitleBar() {
  if (!platform.titleBar) return null
  return <div data-title-bar aria-hidden className="fixed inset-x-0 top-0 z-40 h-(--titlebar-h)" />
}

// The app's buttons in the bar, right of the window's: fold the project's panel, back and forward.
// The panel only folds in your projects, so elsewhere its button stays in place, dimmed, and the arrows never move.
// On the desktop app this replaces the fold button in the panel's header (app/fold-panel.tsx).
export function TitleBarControls() {
  const route = useRoute()
  const folded = usePanelCollapsed()
  useDataVersion()
  const foldable = route[0] === 'p' && MY_PROJECTS.some((p) => p.id === route[1])
  const { back, forward } = useHistorySteps()
  if (!platform.titleBar) return null
  return (
    <div
      data-title-bar
      className="fixed top-0 left-(--titlebar-inset) z-50 flex h-(--titlebar-h) items-center gap-1"
    >
      <BarButton
        label={folded ? 'Show sidebar' : 'Hide sidebar'}
        disabled={!foldable}
        onClick={() => setPanelCollapsed(!folded)}
      >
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

// Search, in the middle of the bar across the top of every app page (Keller, Nov 19: out of the rail). On a Mac
// it sits in the desktop app's title bar; the web app gets the same strip, with the Whyspace mark at its left,
// since the desktop app shows no logo. ⌘K opens it too (app/search.tsx).
export function TopBar() {
  const { setSearchOpen } = useStore()
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 h-(--titlebar-h)">
      {!platform.titleBar && (
        <div className="absolute inset-y-0 left-0 flex w-(--rail-w) items-center justify-center">
          <WhyspaceMark className="w-[22px]" />
        </div>
      )}
      <button
        type="button"
        data-no-drag
        onClick={() => setSearchOpen(true)}
        className="pointer-events-auto absolute top-1/2 left-1/2 flex h-(--search-bar-h) w-(--titlebar-search-w) -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-[var(--hifi-button-radius)] bg-foreground/5 px-(--search-bar-pad) text-sm text-muted-foreground outline-none hover:bg-foreground/8 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      >
        <Search className="size-3.5" />
        <span>Search</span>
        <kbd className="ml-auto font-sans text-xs opacity-80">⌘K</kbd>
      </button>
    </div>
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
