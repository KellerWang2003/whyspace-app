import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
// Read first: the address is read (lib/links.ts) before the client below takes the tokens out of it.
import './links'
import { platform } from './platform'
import { practiceClient } from './practice'

const url = import.meta.env.RENDERER_VITE_SUPABASE_URL ?? ''
const publishableKey = import.meta.env.RENDERER_VITE_SUPABASE_PUBLISHABLE_KEY ?? ''

// The app only ever holds the publishable key. It's safe to ship because the
// access rules in the database decide what each person can see. The secret key
// can read and change everything, so it lives only on Supabase's servers.
function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  // Legacy keys are JWTs: the service_role one is secret too.
  const payload = key.split('.')[1]
  if (!payload) return false
  try {
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'
  } catch {
    return false
  }
}

// The desktop app and `npm run dev:web` read the keys from .env.local. The web app on
// app.whyspace.app reads them from the Vercel project's environment variables.
const onVercel = platform.kind === 'web' && !import.meta.env.DEV
const keys = 'RENDERER_VITE_SUPABASE_URL and RENDERER_VITE_SUPABASE_PUBLISHABLE_KEY'

export const configProblem: string | null =
  !url || !publishableKey
    ? onVercel
      ? `Add ${keys} to the Vercel project's environment variables, then deploy again.`
      : `Add ${keys} to .env.local, then restart the app. .env.example shows how.`
    : isSecretKey(publishableKey)
      ? `That is the secret key. Put the publishable key (sb_publishable_...) in ${onVercel ? "the Vercel project's environment variables" : '.env.local'} instead, and keep the secret key out of the app.`
      : null

/** An address on this Supabase project, for the few pages anyone may read without signing in. */
export const projectUrl = (path: string): string => `${url.replace(/\/+$/, '')}${path}`

export const supabase = createClient<Database>(
  configProblem ? 'http://localhost' : url,
  configProblem ? 'not-configured' : publishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Only the web app opens from a link: a link from an account email signs in there (to
      // choose a new password, or after confirming an email). The desktop app never does, so it
      // ignores its address.
      detectSessionInUrl: platform.kind === 'web',
      // A link from an account email the desktop app asked for comes back to the web app, which
      // hands its one-time code to the desktop app (app/app-links.ts). With PKCE the code only
      // signs in together with a secret this app kept when it asked, so it's no use to anyone
      // else on the way. The web app keeps signing in from the link itself.
      flowType: platform.kind === 'desktop' ? 'pkce' : 'implicit'
    }
  }
)

// In the practice account (Debug › Reset onboarding), this window's client keeps everything to itself (lib/practice.ts).
practiceClient(supabase as never)
