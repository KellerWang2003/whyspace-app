// Where the connector finds things. None of it is secret: the connector holds no key that can
// read anything by itself. Every request it makes to Supabase carries the member's own token,
// which their AI tool sent along, so the database's access rules decide what comes back.

const read = (name: string, fallback = ''): string =>
  (process.env[name] ?? fallback).trim().replace(/\/+$/, '')

/** The Supabase project, like https://your-project-ref.supabase.co. */
export const SUPABASE_URL = read('SUPABASE_URL')
/** The publishable key (sb_publishable_...), the same one the app ships with. */
export const SUPABASE_KEY = read('SUPABASE_PUBLISHABLE_KEY')
/** The web app, for links to a decision. */
export const APP_URL = read('APP_URL', 'https://app.whyspace.app')
/** The connector's own address, where its icons are. */
export const CONNECTOR_URL = read('CONNECTOR_URL', 'https://mcp.whyspace.app')
/** Supabase's sign-in server, which gives AI tools their tokens. */
export const AUTH_SERVER = `${SUPABASE_URL}/auth/v1`

// The secret key can read and change everything, so it never belongs here either.
function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  // Legacy keys are JWTs: the service_role one is secret too.
  const payload = key.split('.')[1]
  if (!payload) return false
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()).role === 'service_role'
  } catch {
    return false
  }
}

/** What is wrong with these two settings, or null when the connector can run on them. */
export function problemWith(url: string, key: string): string | null {
  if (!url || !key)
    return "Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to the connector's Vercel project, then deploy again."
  if (isSecretKey(key))
    return 'That is the secret key. Put the publishable key (sb_publishable_...) in SUPABASE_PUBLISHABLE_KEY, and keep the secret key out of the connector.'
  if (!/^https?:\/\/[^/]+$/.test(url))
    return 'SUPABASE_URL has to be the project address alone, like https://your-project-ref.supabase.co.'
  return null
}

/** Why the connector can't run yet, or null when it's set up. */
export const configProblem: string | null = problemWith(SUPABASE_URL, SUPABASE_KEY)
