import { platform } from './platform'

// Google sends people back to app.whyspace.app/drive after they choose an account and allow Whyspace there
// (screens/drive-return.tsx), with a code and the note Whyspace sent. Read once: the address doesn't change while the
// page is open.
export type DriveReturn = {
  code: string | null
  state: string | null
  // They said no on Google's page, or something went wrong there.
  cancelled: boolean
}

export const DRIVE_RETURN_PATH = '/drive'

export function driveReturn(): DriveReturn | null {
  if (platform.kind !== 'web') return null
  if (window.location.pathname.replace(/\/+$/, '') !== DRIVE_RETURN_PATH) return null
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

// Where it started, from the note Google brought back: a page in the web app, or 'desktop'. Only for the way back:
// the drive Edge Function checks the note before it does anything with it.
export function driveBackFrom(state: string | null): string {
  try {
    const body = (state ?? '').split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
    const b = JSON.parse(atob(body)).b
    if (b === 'desktop' || (typeof b === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(b))) return b
  } catch {
    // no note: Settings
  }
  return '/settings/connectors'
}

// Started in the desktop app: this page hands what Google sent to the desktop app with a whyspace:// link
// (screens/open-in-app.tsx), and the desktop app finishes as the person signed in there (app/app-links.ts).
export function driveAppLink(returned: DriveReturn): string | null {
  if (driveBackFrom(returned.state) !== 'desktop') return null
  const out = new URLSearchParams()
  if (returned.cancelled || !returned.code || !returned.state) out.set('cancelled', '1')
  else {
    out.set('code', returned.code)
    out.set('state', returned.state)
  }
  return `whyspace://drive?${out}`
}

// Google's picker runs on its own page (screens/drive-pick.tsx), which says what happened on this channel when the web
// app opened it (both are app.whyspace.app), and with a whyspace://drive-picked link when the desktop app did.
export const DRIVE_CHANNEL = 'whyspace-drive'
export type DriveSaid = { kind: 'picked' | 'cancelled'; code: string }
