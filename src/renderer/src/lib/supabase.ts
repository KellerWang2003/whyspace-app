import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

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

export const configProblem: string | null =
  !url || !publishableKey
    ? 'Add RENDERER_VITE_SUPABASE_URL and RENDERER_VITE_SUPABASE_PUBLISHABLE_KEY to .env.local, then restart the app. .env.example shows how.'
    : isSecretKey(publishableKey)
      ? 'That is the secret key. Put the publishable key (sb_publishable_...) in .env.local instead, and keep the secret key out of the app.'
      : null

export const supabase = createClient<Database>(
  configProblem ? 'http://localhost' : url,
  configProblem ? 'not-configured' : publishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // No sign-in links or OAuth redirects in the desktop app.
      detectSessionInUrl: false
    }
  }
)
