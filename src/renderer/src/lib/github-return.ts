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
