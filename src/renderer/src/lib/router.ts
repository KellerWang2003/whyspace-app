import { useSyncExternalStore } from 'react'
import { platform } from './platform'

// Tiny hash router so every screen has a link you can paste: #/today, #/p/<project id>/<thread id>
function getAddress() {
  return window.location.hash.replace(/^#/, '') || '/today'
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

// Settings opens over the page you're on, like Notion's (Keller, Nov 17), so it isn't a page of
// its own. Its address is still a link you can paste (#/settings/<section>), and the page under it
// is the last page the address held, or Today when Settings is the first thing that opens.
const isSettings = (path: string) => path.split('/')[1] === 'settings'
let under = isSettings(getAddress()) ? '/today' : getAddress()

// The page showing: the address, or the page under Settings while Settings is open.
function getPage() {
  const path = getAddress()
  if (isSettings(path)) return under
  under = path
  return path
}

export function useRoute() {
  const path = useSyncExternalStore(subscribe, getPage)
  return path.split('/').filter(Boolean)
}

// What Settings has open: ['settings', <section>], or nothing while it's closed.
const getSettings = () => (isSettings(getAddress()) ? getAddress() : '')
export function useSettingsRoute() {
  const path = useSyncExternalStore(subscribe, getSettings)
  return path.split('/').filter(Boolean)
}

// The page that going back from Settings returns to, when Settings opened over it in this window.
// Closing Settings then takes that step back, so Back doesn't open Settings again. Settings opened
// from a link closes to the page under it in its place.
let backTo: string | null = null
let leaving = false
window.addEventListener('hashchange', (e) => {
  leaving = false
  if (!isSettings(getAddress())) backTo = null
  // A real move between addresses; showInstead's has no old address and keeps what it was.
  else if (e.oldURL) {
    const was = new URL(e.oldURL).hash.replace(/^#/, '') || '/today'
    backTo = isSettings(was) ? null : was
  }
})

export function closeSettings() {
  if (!isSettings(getAddress()) || leaving) return
  if (backTo && backTo === under) {
    leaving = true
    history.back()
  } else showInstead(under)
}

// The overlay's own window (screens/overlay-window.tsx) has no pages: a link followed in it opens in
// Whyspace's window instead.
let elsewhere: ((path: string) => void) | null = null
export function openLinksElsewhere(go: ((path: string) => void) | null) {
  elsewhere = go
}

export function navigate(path: string) {
  if (elsewhere) return elsewhere(path)
  window.location.hash = path
}

// Changes the page in the address without showing it yet, for a link that has done its job (a
// used invite): whatever opens next reads the new page.
export function replaceRoute(path: string) {
  history.replaceState(history.state, '', `${location.pathname}${location.search}#${path}`)
  if (!isSettings(path)) under = path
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
