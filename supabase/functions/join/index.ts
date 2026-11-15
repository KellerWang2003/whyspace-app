// Join Whyspace with an invite code.
//
// This runs on Supabase's servers, so it is the one place that holds the
// secret key. The desktop app only ever has the publishable key.
//
//   POST { action: 'preview', code }
//     -> { invite }: the workspace, project, who sent it and the email it is for
//   POST { action: 'accept', code, name, password }
//     -> creates the account for the invite's email (or checks the password of
//        an account that already exists), then links it to the person's profile
//        and adds them to the project. The app signs in right after.
//
// Deployed with verify_jwt off: the person has no account yet, and the invite
// code is what proves they were invited.

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'

type Invite = {
  email: string
  name: string | null
  title: string | null
  has_account: boolean
  project_name: string
  workspace_name: string
  invited_by_name: string | null
  expires_at: string
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

function reply(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  })
}

// The new key (sb_secret_... / sb_publishable_...) when the project has one,
// otherwise the legacy key of the same kind.
function projectKey(newKeysVar: string, legacyVar: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(newKeysVar) ?? '{}')
    if (typeof keys.default === 'string' && keys.default) return keys.default
  } catch {
    // fall back to the legacy key
  }
  const legacy = Deno.env.get(legacyVar)
  if (!legacy) throw new Error(`Missing ${newKeysVar} and ${legacyVar}`)
  return legacy
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return reply(400, { error: 'Send JSON.' })
  }

  const action = body.action
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  if (!code) return reply(400, { error: 'Enter your invite code.' })

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(
    url,
    projectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
    noSession
  )

  const { data: invite, error: lookupError } = await admin
    .rpc('invite_preview', { p_code: code })
    .maybeSingle<Invite>()
  if (lookupError) {
    console.error('invite_preview failed', lookupError)
    return reply(500, { error: 'Something went wrong. Try again in a moment.' })
  }
  if (!invite) {
    return reply(404, { error: "This invite code doesn't work. It may be used or expired." })
  }

  if (action === 'preview') return reply(200, { invite })
  if (action !== 'accept') return reply(400, { error: 'Unknown action.' })

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!name && !invite.name) return reply(400, { error: 'Add your name.' })
  if (password.length < 8) {
    return reply(400, { error: 'Use at least 8 characters for your password.' })
  }

  let userId: string
  let createdNow = false

  const created = await admin.auth.admin.createUser({
    email: invite.email,
    password,
    email_confirm: true,
    user_metadata: { name: name || invite.name }
  })

  if (created.data.user) {
    userId = created.data.user.id
    createdNow = true
  } else if (created.error?.code === 'email_exists') {
    // They already have an account (from an invite to another project), so
    // the password they typed has to be that account's password.
    const visitor = createClient(
      url,
      projectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
      noSession
    )
    const { data: signedIn } = await visitor.auth.signInWithPassword({
      email: invite.email,
      password
    })
    if (!signedIn.user) {
      return reply(401, {
        error: 'You already have an account with this email. Enter its password.'
      })
    }
    userId = signedIn.user.id
  } else {
    console.error('createUser failed', created.error)
    return reply(400, { error: created.error?.message ?? 'Your account could not be created.' })
  }

  const { data: projectId, error: acceptError } = await admin.rpc('accept_invite', {
    p_code: code,
    p_user_id: userId,
    p_name: name
  })

  if (acceptError) {
    console.error('accept_invite failed', acceptError)
    // Don't leave an account behind that isn't linked to anyone.
    if (createdNow) await admin.auth.admin.deleteUser(userId)
    return reply(400, { error: acceptError.message })
  }

  return reply(200, { email: invite.email, project_id: projectId })
})
