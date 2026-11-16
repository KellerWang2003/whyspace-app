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

export const supabase = createClient<Database>(
  configProblem ? 'http://localhost' : url,
  configProblem ? 'not-configured' : publishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // No sign-in links or OAuth redirects: a password reset uses a code from the email.
      detectSessionInUrl: false
    }
  }
)

// A client that keeps its session in memory only, for a password reset. The emailed code signs in
// here just to set the new password, so the app never opens on that session, and closing the app
// halfway through changes nothing. Made once, the first time someone resets their password.
let reset: ReturnType<typeof createClient<Database>> | undefined

export function resetClient() {
  reset ??= createClient<Database>(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'whyspace-password-reset'
    }
  })
  return reset
}
