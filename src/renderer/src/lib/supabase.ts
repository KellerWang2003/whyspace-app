import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { platform } from './platform'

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

// A password reset link from the email opens the web app with the result in the address:
// #access_token=…&type=recovery when it works, or #error_code=otp_expired&… when it was used or has
// expired. Read here, before the client below takes the tokens out of the address. App.tsx then
// shows "Choose a new password", or the reset screen to send a new link.
function readResetLink(): 'open' | 'expired' | null {
  if (platform.kind !== 'web') return null
  const params = new URLSearchParams(window.location.hash.slice(1))
  if (params.get('type') === 'recovery' && params.get('access_token')) return 'open'
  if (params.get('error_code') || params.get('error_description')) {
    // Takes the error out of the address, so it doesn't read as a page link (lib/router.ts).
    history.replaceState(history.state, '', window.location.pathname + window.location.search)
    return 'expired'
  }
  return null
}

export const resetLink = readResetLink()

/** An address on this Supabase project, for the few pages anyone may read without signing in. */
export const projectUrl = (path: string): string => `${url.replace(/\/+$/, '')}${path}`

export const supabase = createClient<Database>(
  configProblem ? 'http://localhost' : url,
  configProblem ? 'not-configured' : publishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Only the web app opens from a link: a password reset link signs in there to choose a new
      // password. The desktop app never does, so it ignores its address.
      detectSessionInUrl: platform.kind === 'web'
    }
  }
)
