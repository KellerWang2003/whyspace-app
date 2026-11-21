import { useSidebar } from '@/components/ui/sidebar'
import { platform } from '@/lib/platform'

// While the nav is hidden, the window's buttons and the title bar's own sit over the left end of a page's top bar.
export function useRoomForTitleBarButtons() {
  const { state, isMobile } = useSidebar()
  return platform.titleBar && !isMobile && state === 'collapsed'
}

// In the web app there are no window buttons: while the nav is hidden, its floating toggle (app-shell.tsx) sits over
// the left end of a page's top bar instead, so the bar starts after it.
export function useRoomForFloatingTrigger() {
  const { state, isMobile } = useSidebar()
  return !platform.titleBar && !isMobile && state === 'collapsed'
}
