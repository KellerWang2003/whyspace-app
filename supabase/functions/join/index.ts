// Getting into Whyspace before you have an account, with the code from an
// invite email. It's the only way in: there is no link to join with.
//
// This runs on Supabase's servers, so it can hold the secret key. The app only
// ever has the publishable key.
//
//   POST { action: 'preview', code }
//     -> { invite }: the workspace, the project if any, who sent it and the
//        email it is for
//   POST { action: 'accept', code, name, password }
//     -> makes the account for the invite's email (or checks the password of an
//        account that already exists), links it to the person's profile and
//        lets them into the workspace. The app signs in right after.
//   POST { action: 'account', code, name, password }
//     -> makes the account for the invite's email (or confirms one that was
//        started and never confirmed) and stops there: the account is theirs, so
//        they create their own workspace first and take the invite in the app
//        after (Keller, Dec 10). An email that already has an account signs in
//        instead, so this answers 409.
//
// Deployed with verify_jwt off: the person has no account yet. The invite code,
// which only ever travels in the invite email, proves they read that inbox.

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import {
  SOMETHING_WRONG,
  corsHeaders,
  noSession,
  publishableKey,
  readBody,
  refusal,
  reply,
  secretKey
} from '../_shared/http.ts'

type Invite = {
  email: string
  name: string | null
  title: string | null
  has_account: boolean
  project_name: string | null
  workspace_name: string
  invited_by_name: string | null
  expires_at: string
  workspace_id: string
  project_id: string | null
}

type Account = { user_id: string; confirmed: boolean }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const body = await readBody(req)
  if (!body) return reply(400, { error: 'Send JSON.' })

  const action = body.action
  const code = typeof body.code === 'string' ? body.code.trim().slice(0, 100) : ''

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, secretKey(), noSession)

  if (action !== 'preview' && action !== 'accept' && action !== 'account')
    return reply(400, { error: 'Unknown action.' })
  if (!code) return reply(400, { error: 'Open the link in your invite email again.' })

  const { data: invite, error: lookupError } = await admin
    .rpc('invite_preview', { p_code: code })
    .maybeSingle<Invite>()
  if (lookupError) {
    console.error('invite_preview failed', lookupError)
    return reply(500, { error: SOMETHING_WRONG })
  }
  if (!invite) {
    return reply(404, { error: "This invite doesn't work anymore. It may be used or expired." })
  }

  if (action === 'preview') return reply(200, { invite })

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (password.length > 72) {
    return reply(400, { error: 'Use a password of 72 characters or fewer.' })
  }

  const accountOf = async (): Promise<Account | null | 'error'> => {
    const { data, error } = await admin
      .rpc('account_of_email', { p_email: invite.email })
      .maybeSingle<Account>()
    if (error) {
      console.error('account_of_email failed', error)
      return 'error'
    }
    return data
  }

  let account = await accountOf()
  if (account === 'error') return reply(500, { error: SOMETHING_WRONG })

  // Someone with an account joins with its password, and gave their name when they made it.
  // Anyone else adds their name and chooses a password that's long enough.
  const theirs = !!account && account.confirmed
  if (theirs && action === 'account') {
    return reply(409, { error: 'You already have an account with this email. Sign in.' })
  }
  if (!theirs && !name && !invite.name) return reply(400, { error: 'Add your name.' })
  if (theirs && !password) return reply(400, { error: 'Enter your password.' })
  if (!theirs && password.length < 8) {
    return reply(400, { error: 'Use at least 8 characters for your password.' })
  }

  let userId: string
  let createdNow = false
  // The name on an account that's already there, for a profile it doesn't have yet.
  let saved = ''

  if (!account) {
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
      // Someone made the account between the two steps. Carry on as if it was there.
      account = await accountOf()
      if (account === 'error' || !account) return reply(500, { error: SOMETHING_WRONG })
      userId = account.user_id
    } else if (created.error?.code === 'weak_password') {
      return reply(400, { error: 'That password is too easy to guess. Choose a longer one.' })
    } else {
      console.error('createUser failed', created.error)
      return reply(400, { error: 'Your account could not be created. Try again in a moment.' })
    }
  } else {
    userId = account.user_id
  }

  if (account && !account.confirmed) {
    // They started an account with this email but never confirmed it. The invite code came
    // from that inbox, so it's confirmed now, with the password they just chose.
    const updated = await admin.auth.admin.updateUserById(account.user_id, {
      password,
      email_confirm: true,
      user_metadata: { name: name || invite.name }
    })
    if (updated.error) {
      if (updated.error.code === 'weak_password') {
        return reply(400, { error: 'That password is too easy to guess. Choose a longer one.' })
      }
      console.error('updateUserById failed', updated.error)
      return reply(400, { error: 'Your account could not be set up. Try again in a moment.' })
    }
  } else if (account) {
    // They already have an account, so the password has to be that account's.
    const visitor = createClient(url, publishableKey(), noSession)
    const { data: signedIn } = await visitor.auth.signInWithPassword({
      email: invite.email,
      password
    })
    if (!signedIn.user) {
      return reply(401, {
        error: "That password doesn't match your account."
      })
    }
    const theirName = signedIn.user.user_metadata?.name
    saved = typeof theirName === 'string' ? theirName.trim().slice(0, 80) : ''
    // The page asks someone with an account for a password only, so a name is never missing.
    if (!saved && !invite.name) saved = invite.email.split('@')[0]
  }

  // The account is made; the invite waits for them in the app.
  if (action === 'account') return reply(200, { email: invite.email })

  const { data: workspaceId, error: acceptError } = await admin.rpc('accept_invite', {
    p_code: code,
    p_user_id: userId,
    p_name: name || saved
  })

  if (acceptError) {
    // Don't leave an account behind that isn't linked to anyone.
    if (createdNow) await admin.auth.admin.deleteUser(userId)
    return refusal(acceptError, 'accept_invite')
  }

  return reply(200, {
    email: invite.email,
    workspace_id: workspaceId,
    project_id: invite.project_id
  })
})
