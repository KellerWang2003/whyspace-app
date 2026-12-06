import { platform } from './platform'

// GitHub sends people back to app.whyspace.app/github after they sign in there or add Whyspace's
// GitHub App (screens/github-return.tsx), with what it has to say in the address. Read once: the
// address doesn't change while the page is open.
export type GitHubReturn = {
  code: string | null
  state: string | null
  installationId: string | null
  setupAction: string | null
  // They said no on GitHub, or closed its page.
  cancelled: boolean
}

export const GITHUB_RETURN_PATH = '/github'

export function githubReturn(): GitHubReturn | null {
  if (platform.kind !== 'web') return null
  if (window.location.pathname.replace(/\/+$/, '') !== GITHUB_RETURN_PATH) return null
  const q = new URLSearchParams(window.location.search)
  const short = (key: string, max: number): string | null => {
    const v = q.get(key)
    return v && v.length <= max ? v : null
  }
  return {
    code: short('code', 100),
    state: short('state', 2000),
    installationId: short('installation_id', 20),
    setupAction: short('setup_action', 20),
    cancelled: q.get('error') === 'access_denied'
  }
}

// Where it started, from the note GitHub brought back: a page in the web app, or 'desktop'. Only
// for the way back: the github Edge Function checks the note before it does anything with it.
export function backFrom(state: string | null): string {
  try {
    const body = (state ?? '').split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
    const b = JSON.parse(atob(body)).b
    if (b === 'desktop' || (typeof b === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(b))) return b
  } catch {
    // no note: Settings
  }
  return '/settings/connectors'
}

// Started in the desktop app: this page doesn't finish, it hands what GitHub sent to the desktop
// app with a whyspace:// link (screens/open-in-app.tsx), and the desktop app finishes as the
// person signed in there (app/app-links.ts). Nobody has to sign in to the web app for it.
export function githubAppLink(returned: GitHubReturn): string | null {
  if (backFrom(returned.state) !== 'desktop') return null
  const out = new URLSearchParams()
  if (returned.cancelled || !returned.code || !returned.state) out.set('cancelled', '1')
  else {
    out.set('code', returned.code)
    out.set('state', returned.state)
    if (returned.installationId) out.set('installation_id', returned.installationId)
    if (returned.setupAction) out.set('setup_action', returned.setupAction)
  }
  return `whyspace://github?${out}`
}

// A sign-in for an account that doesn't have Whyspace's App yet goes on to GitHub's page to add it,
// so one Connect covers your own repos (Keller, Dec 5). Only ever a page on github.com.
export function nextOf(finish: { next?: string }): string | null {
  return finish.next?.startsWith('https://github.com/') ? finish.next : null
}

// What GitHub's answer means, the same on the page GitHub comes back to and in the desktop app.
export function describeGitHub(finish: {
  result: string
  login?: string
  account?: string | null
}): { title: string; text: string | null; done: boolean } {
  const { result, login } = finish
  switch (result) {
    case 'connected':
      return { title: 'GitHub is connected', text: null, done: true }
    // Connect adds Whyspace's GitHub App when the workspace has none yet, so this is connecting too.
    case 'installed':
      return { title: 'GitHub is connected', text: null, done: true }
    case 'requested':
      return {
        title: 'Waiting for an owner on GitHub',
        text: 'GitHub asked the account’s owners to add Whyspace.',
        done: false
      }
    case 'taken':
      return {
        title: `@${login} is already connected`,
        text: 'Someone else in Whyspace connected this GitHub account.',
        done: false
      }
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
