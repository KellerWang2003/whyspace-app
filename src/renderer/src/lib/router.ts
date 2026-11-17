import { useSyncExternalStore } from 'react'
import { platform } from './platform'

// Tiny hash router so every screen has a link you can paste: #/today, #/p/<project id>/<thread id>
function getPath() {
  return window.location.hash.replace(/^#/, '') || '/today'
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function useRoute() {
  const path = useSyncExternalStore(subscribe, getPath)
  return path.split('/').filter(Boolean)
}

export function navigate(path: string) {
  window.location.hash = path
}

// Changes the page in the address without showing it yet, for a link that has done its job (a
// used invite): whatever opens next reads the new page.
export function replaceRoute(path: string) {
  history.replaceState(history.state, '', `${location.pathname}${location.search}#${path}`)
}

// The same, shown right away: the new page takes the place of the one in the address, so going
// back doesn't open the old one again.
export function showInstead(path: string) {
  replaceRoute(path)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

// Where the web app lives. The desktop app has no address of its own, so the links it hands
// out (a page to share, the password reset email) open the web app.
export const WEB_APP_URL = 'https://app.whyspace.app'

// A page's link to paste somewhere else. Whoever opens it signs in on the web app and lands on
// the same page, if the database lets them see it.
export function linkTo(path: string): string {
  const origin = platform.kind === 'web' ? window.location.origin : WEB_APP_URL
  return `${origin}/#${path}`
}
