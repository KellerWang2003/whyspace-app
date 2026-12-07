import { platform } from './platform'

// Granola sends people back to app.whyspace.app/granola after they sign in there
// (screens/granola-return.tsx), with a code and the note Whyspace sent. Read once: the address doesn't
// change while the page is open.
export type GranolaReturn = {
  code: string | null
  state: string | null
  // They said no on Granola, or something went wrong there.
  cancelled: boolean
}

export const GRANOLA_RETURN_PATH = '/granola'

export function granolaReturn(): GranolaReturn | null {
  if (platform.kind !== 'web') return null
  if (window.location.pathname.replace(/\/+$/, '') !== GRANOLA_RETURN_PATH) return null
  const q = new URLSearchParams(window.location.search)
  const short = (key: string, max: number): string | null => {
    const v = q.get(key)
    return v && v.length <= max ? v : null
  }
  return {
    code: short('code', 2000),
    state: short('state', 2000),
    cancelled: q.has('error')
  }
}

// Where it started, from the note Granola brought back: a page in the web app, or 'desktop'. Only
// for the way back: the granola Edge Function checks the note before it does anything with it.
export function granolaBackFrom(state: string | null): string {
  try {
    const body = (state ?? '').split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
    const b = JSON.parse(atob(body)).b
    if (b === 'desktop' || (typeof b === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(b))) return b
  } catch {
    // no note: Settings
  }
  return '/settings/connectors'
}

// Started in the desktop app: this page hands what Granola sent to the desktop app with a whyspace://
// link (screens/open-in-app.tsx), and the desktop app finishes as the person signed in there
// (app/app-links.ts).
export function granolaAppLink(returned: GranolaReturn): string | null {
  if (granolaBackFrom(returned.state) !== 'desktop') return null
  const out = new URLSearchParams()
  if (returned.cancelled || !returned.code || !returned.state) out.set('cancelled', '1')
  else {
    out.set('code', returned.code)
    out.set('state', returned.state)
  }
  return `whyspace://granola?${out}`
}

// What Granola's answer means, the same on the page Granola comes back to and in the desktop app.
export function describeGranola(result: string): {
  title: string
  text: string | null
  done: boolean
} {
  switch (result) {
    case 'connected':
      return { title: 'Granola is connected', text: null, done: true }
    case 'wrong':
      return {
        title: 'This was started from another account',
        text: 'Sign in as the person who pressed Connect, or start again from here.',
        done: false
      }
    default:
      return { title: 'That took too long', text: null, done: false }
  }
}
