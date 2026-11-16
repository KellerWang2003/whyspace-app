// Getting into Whyspace before you have an account: with the code from an
// invite email, or by opening a workspace's join link.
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
//   POST { action: 'link', code }
//     -> { workspace: { name } }: what a join link is for, to show before
//        signing in. Asking to join comes after, in the workspace function.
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

  if (action === 'link') {
    if (!code) return reply(400, { error: 'Open the join link again.' })
    const { data: name, error } = await admin.rpc('join_link_name', { p_code: code })
    if (error) {
      console.error('join_link_name failed', error)
      return reply(500, { error: SOMETHING_WRONG })
    }
    if (!name) {
      return reply(404, { error: "This join link doesn't work anymore. Ask for a new one." })
    }
    return reply(200, { workspace: { name } })
  }

  if (action !== 'preview' && action !== 'accept') return reply(400, { error: 'Unknown action.' })
  if (!code) return reply(400, { error: 'Enter your invite code.' })

  const { data: invite, error: lookupError } = await admin
    .rpc('invite_preview', { p_code: code })
    .maybeSingle<Invite>()
  if (lookupError) {
    console.error('invite_preview failed', lookupError)
    return reply(500, { error: SOMETHING_WRONG })
  }
  if (!invite) {
    return reply(404, { error: "This invite code doesn't work. It may be used or expired." })
  }

  if (action === 'preview') return reply(200, { invite })

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!name && !invite.name) return reply(400, { error: 'Add your name.' })
  if (password.length < 8) {
    return reply(400, { error: 'Use at least 8 characters for your password.' })
  }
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

  let userId: string
  let createdNow = false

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
    // They signed up with this email but never confirmed it. The invite code came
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
        error: 'You already have an account with this email. Enter its password.'
      })
    }
  }

  const { data: workspaceId, error: acceptError } = await admin.rpc('accept_invite', {
    p_code: code,
    p_user_id: userId,
    p_name: name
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
