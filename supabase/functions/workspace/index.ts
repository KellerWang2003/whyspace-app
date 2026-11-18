// What a workspace does that sends an email: inviting people, handing the
// workspace over and deleting it.
//
// The Resend key lives here, on Supabase's servers. The app never has it, so
// the app can't send email itself: it asks this function, signed in.
//
//   POST { action: 'invite', workspace_id, emails, project_id? }
//     -> { results: [{ email, status: 'sent' | 'added' | 'failed', error? }] }
//        Each address gets an invite email: to the whole workspace, as a
//        member, or to one project, with limited access. Someone who already
//        has limited access is added to the project instead, with no email.
//   POST { action: 'hand-over', workspace_id, profile_id }
//     -> { ok, emailed }
//        The owner makes someone else the owner. They get an email.
//   POST { action: 'delete', workspace_id }
//     -> { ok, emailed }
//        The owner deletes the workspace and its files. Everyone in it gets an email.
//
// Everything the person does runs as them, so the database's rules decide who
// may. The secret key is only for looking up who to email, giving an invite its
// code and clearing a deleted workspace's files.
//
// Deployed with verify_jwt off: the function checks the sign-in itself.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { sendEmail, sendEmails, type Sent } from '../_shared/email.ts'
import {
  SOMETHING_WRONG,
  claimsOf,
  corsHeaders,
  isUuid,
  noSession,
  publishableKey,
  readBody,
  reason,
  refusal,
  reply,
  secretKey
} from '../_shared/http.ts'
import { type Already, deletedEmail, invitedEmail, ownerEmail } from './emails.ts'

type Person = { id: string; name: string; email: string; user_id: string | null }

type Call = {
  /** The signed-in person's own client: the access rules apply. */
  me: SupabaseClient
  /** The server's client. Only for lookups, invite codes and files. */
  admin: SupabaseClient
  userId: string
  body: Record<string, unknown>
}

async function profileOfUser(admin: SupabaseClient, userId: string): Promise<Person | null> {
  const { data } = await admin
    .from('profiles')
    .select('id, name, email, user_id')
    .eq('user_id', userId)
    .maybeSingle<Person>()
  return data
}

async function profileById(admin: SupabaseClient, id: string): Promise<Person | null> {
  const { data } = await admin
    .from('profiles')
    .select('id, name, email, user_id')
    .eq('id', id)
    .maybeSingle<Person>()
  return data
}

async function workspaceById(
  admin: SupabaseClient,
  id: string
): Promise<{ id: string; name: string; owner_id: string | null } | null> {
  const { data } = await admin
    .from('workspaces')
    .select('id, name, owner_id')
    .eq('id', id)
    .maybeSingle<{ id: string; name: string; owner_id: string | null }>()
  return data
}

/**
 * Who is already in the workspace, or in the project for an invite to one project,
 * for the invite's faces: the inviter first, then the others. Only names: the email
 * shows them to someone who will see them once they're in.
 */
async function alreadyThere(
  admin: SupabaseClient,
  workspaceId: string,
  projectId: string | null,
  inviter: Person
): Promise<Already | undefined> {
  const members = await admin
    .from('workspace_members')
    .select('profile_id')
    .eq('workspace_id', workspaceId)
    .is('left_at', null)
  if (members.error) {
    console.error("listing the workspace's members failed", members.error)
    return undefined
  }
  let ids = (members.data ?? []).map((m) => m.profile_id as string)
  if (projectId) {
    const inProject = await admin
      .from('project_members')
      .select('profile_id')
      .eq('project_id', projectId)
    if (inProject.error) {
      console.error("listing the project's people failed", inProject.error)
      return undefined
    }
    const there = new Set((inProject.data ?? []).map((m) => m.profile_id as string))
    ids = ids.filter((id) => there.has(id))
  }
  if (!ids.length) return undefined
  const others = ids.filter((id) => id !== inviter.id)
  const { data } = others.length
    ? await admin.from('profiles').select('id, name').in('id', others.slice(0, 3))
    : { data: [] }
  const names = [
    ...(ids.includes(inviter.id) ? [inviter.name] : []),
    ...((data ?? []) as { name: string }[]).map((p) => p.name)
  ].filter((name) => name?.trim())
  return names.length ? { names, total: ids.length } : undefined
}

// ---- Invite people by email ---------------------------------------------------

async function invite({ me, admin, userId, body }: Call): Promise<Response> {
  const workspaceId = body.workspace_id
  const projectId = body.project_id ?? null
  if (!isUuid(workspaceId)) return reply(400, { error: 'Say which workspace to invite to.' })
  if (projectId !== null && !isUuid(projectId)) return reply(400, { error: 'Pick a project.' })

  const typed = Array.isArray(body.emails) ? body.emails : []
  const emails = [
    ...new Set(
      typed
        .filter((e): e is string => typeof e === 'string')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ]
  if (!emails.length) return reply(400, { error: 'Add at least one email.' })
  if (emails.length > 20) return reply(400, { error: 'Invite up to 20 people at a time.' })

  // Read as the person: only someone in the workspace sees it, and a member, who is the only
  // one who can invite, sees every project in it.
  const { data: workspace } = await me
    .from('workspaces')
    .select('id, name')
    .eq('id', workspaceId)
    .maybeSingle<{ id: string; name: string }>()
  if (!workspace) return reply(403, { error: 'Only people in this workspace can invite to it.' })

  let projectName: string | null = null
  if (projectId) {
    const { data: project } = await me
      .from('projects')
      .select('id, name, workspace_id')
      .eq('id', projectId)
      .maybeSingle<{ id: string; name: string; workspace_id: string }>()
    if (!project || project.workspace_id !== workspace.id) {
      return reply(400, { error: "That project isn't in this workspace." })
    }
    projectName = project.name
  }

  const inviter = await profileOfUser(admin, userId)
  if (!inviter) return reply(403, { error: 'Only people in this workspace can invite to it.' })

  const already = await alreadyThere(admin, workspace.id, projectId as string | null, inviter)

  const results: { email: string; status: 'sent' | 'added' | 'failed'; error?: string }[] = []

  // One at a time, so the day's limits count every invite before the next.
  for (const email of emails) {
    const made = await me
      .rpc('create_workspace_invite', {
        p_workspace_id: workspace.id,
        p_email: email,
        p_project_id: projectId
      })
      .maybeSingle<{ invite_id: string | null; added: boolean }>()
    if (made.error || !made.data) {
      const error = made.error ? reason(made.error, 'create_workspace_invite') : SOMETHING_WRONG
      results.push({ email, status: 'failed', error })
      continue
    }
    if (made.data.added || !made.data.invite_id) {
      results.push({ email, status: 'added' })
      continue
    }

    const inviteId = made.data.invite_id
    // The code is made here and goes straight into the email. Nobody else ever gets it.
    const issued = await admin.rpc('issue_invite_code', { p_invite_id: inviteId })
    let sent: Sent = { ok: false, error: SOMETHING_WRONG }
    if (issued.error || typeof issued.data !== 'string') {
      console.error('issue_invite_code failed', issued.error)
    } else {
      sent = await sendEmail(
        invitedEmail({
          to: email,
          code: issued.data,
          inviteId,
          workspace: workspace.name,
          project: projectName,
          by: inviter.name,
          byEmail: inviter.email,
          already
        })
      )
    }

    if (!sent.ok) {
      // No email went out, so there's no invite: it doesn't sit in the list or count toward the day's limit.
      const removed = await admin.from('invites').delete().eq('id', inviteId)
      if (removed.error) console.error('removing an unsent invite failed', removed.error)
      results.push({ email, status: 'failed', error: sent.error })
      continue
    }
    results.push({ email, status: 'sent' })
  }

  return reply(200, { results })
}

// ---- The owner hands the workspace to someone else ----------------------------

async function handOver({ me, admin, userId, body }: Call): Promise<Response> {
  const workspaceId = body.workspace_id
  const profileId = body.profile_id
  if (!isUuid(workspaceId) || !isUuid(profileId)) {
    return reply(400, { error: 'Pick someone in this workspace who has signed in.' })
  }

  const handed = await me.rpc('transfer_workspace', {
    p_workspace_id: workspaceId,
    p_profile_id: profileId
  })
  if (handed.error) return refusal(handed.error, 'transfer_workspace')

  const [workspace, next, owner] = await Promise.all([
    workspaceById(admin, workspaceId),
    profileById(admin, profileId),
    profileOfUser(admin, userId)
  ])
  let emailed = false
  if (workspace && next?.user_id && owner) {
    const sent = await sendEmail(
      ownerEmail({
        to: next.email,
        workspaceId: workspace.id,
        workspace: workspace.name,
        by: owner.name,
        byEmail: owner.email
      })
    )
    emailed = sent.ok
  }

  return reply(200, { ok: true, emailed })
}

// ---- The owner deletes the workspace ------------------------------------------

const groupsOf = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size)
  )

async function deleteWorkspace({ me, admin, userId, body }: Call): Promise<Response> {
  const workspaceId = body.workspace_id
  if (!isUuid(workspaceId)) return reply(400, { error: 'Say which workspace to delete.' })

  // Read as the person: someone who isn't in it sees nothing here.
  const { data: workspace } = await me
    .from('workspaces')
    .select('id, name, owner_id')
    .eq('id', workspaceId)
    .maybeSingle<{ id: string; name: string; owner_id: string | null }>()
  if (!workspace) return reply(404, { error: "This workspace isn't here anymore." })

  const owner = await profileOfUser(admin, userId)
  if (!owner || workspace.owner_id !== owner.id) {
    return reply(403, { error: 'Only the owner can delete the workspace.' })
  }

  // Who to tell and which files to clear, while the workspace is still there to ask.
  const members = await admin
    .from('workspace_members')
    .select('profile_id')
    .eq('workspace_id', workspace.id)
    .is('left_at', null)
  if (members.error) console.error("listing the workspace's members failed", members.error)
  const people: Person[] = []
  for (const ids of groupsOf(
    (members.data ?? []).map((m) => m.profile_id as string),
    100
  )) {
    const { data } = await admin.from('profiles').select('id, name, email, user_id').in('id', ids)
    people.push(...((data ?? []) as Person[]))
  }
  const files = await admin.rpc('workspace_files', { p_workspace_id: workspace.id })
  if (files.error) console.error('workspace_files failed', files.error)

  // The delete itself runs as the person, so the database has the last word on who may.
  const gone = await me.from('workspaces').delete().eq('id', workspace.id).select('id')
  if (gone.error) return refusal(gone.error, 'deleting the workspace')
  if (!gone.data?.length) return reply(403, { error: 'Only the owner can delete the workspace.' })

  // The rows are gone. Now the files they pointed at.
  const byBucket = new Map<string, string[]>()
  for (const file of (files.data ?? []) as { bucket_id: string; name: string }[]) {
    byBucket.set(file.bucket_id, [...(byBucket.get(file.bucket_id) ?? []), file.name])
  }
  for (const [bucket, names] of byBucket) {
    for (const group of groupsOf(names, 100)) {
      const removed = await admin.storage.from(bucket).remove(group)
      if (removed.error) console.error(`removing files from ${bucket} failed`, removed.error)
    }
  }

  // Everyone who was in it and has signed in hears about it, the owner too.
  const sent = await sendEmails(
    people
      .filter((p) => p.user_id)
      .map((p) =>
        deletedEmail({
          to: p.email,
          workspace: workspace.name,
          by: owner.name,
          byEmail: owner.email,
          mine: p.id === owner.id
        })
      ),
    `deleted/${workspace.id}`
  )

  return reply(200, { ok: true, emailed: sent.filter((s) => s.ok).length })
}

// ---- The door -----------------------------------------------------------------

const ACTIONS = new Map<unknown, (call: Call) => Promise<Response>>([
  ['invite', invite],
  ['hand-over', handOver],
  ['delete', deleteWorkspace]
])

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, secretKey(), noSession)

  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!who.user) return reply(401, { error: 'Sign in first.' })
  // An AI tool connected to Whyspace signs in with a token of its own, which
  // names the tool. Workspaces are run by people, from the app.
  if (claimsOf(token).client_id) return reply(403, { error: 'Open Whyspace to do this.' })

  const body = await readBody(req)
  if (!body) return reply(400, { error: 'Send JSON.' })
  const action = ACTIONS.get(body.action)
  if (!action) return reply(400, { error: 'Unknown action.' })

  const me = createClient(url, publishableKey(), {
    ...noSession,
    global: { headers: { Authorization: `Bearer ${token}` } }
  })

  try {
    return await action({ me, admin, userId: who.user.id, body })
  } catch (e) {
    console.error(`${body.action} failed`, e)
    return reply(500, { error: SOMETHING_WRONG })
  }
})
