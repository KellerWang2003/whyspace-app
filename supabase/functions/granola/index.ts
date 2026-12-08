// Granola in Whyspace: signing in to Granola for someone, and reading their new meetings for their
// Bobbin (Keller, Dec 7). Granola can't add a connector itself, so Whyspace reads from Granola's MCP
// server, on any Granola plan. Nothing here writes to Granola or keeps a meeting's words.
//
//   POST { action: 'start', back? }
//     -> { url }  Granola's page to sign in and allow Whyspace. Granola sends people back to
//        app.whyspace.app/granola, which finishes (or hands it to the desktop app).
//   POST { action: 'finish', code, state }
//     -> { result: 'connected' | 'wrong' | 'expired', account?, back? }
//        Only the person who started can finish. Their Granola sign-in is kept for this function
//        alone (private.granola_links), renewed when it ends.
//   POST { action: 'meetings' }
//     -> { meetings: [{ id, title, at, people, summary, notes, ready }] } or { meetings: [], why }
//        Their meetings since they connected that their Bobbin hasn't read, oldest first, a few at
//        a time. The duet function's meetings job calls it with the person's own sign-in; ready is
//        false for a meeting with no summary yet. why: not-connected, broken (Granola stopped taking
//        the sign-in: Settings asks them to reconnect).
//
// Disconnecting needs no Granola: the app calls disconnect_granola, and Whyspace forgets the sign-in.
// Deployed with verify_jwt off: the function checks the sign-in itself.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import {
  SOMETHING_WRONG,
  claimsOf,
  corsHeaders,
  noSession,
  readBody,
  refusal,
  reply,
  secretKey
} from '../_shared/http.ts'
import { Granola, type Listed, type Meeting, SignedOut, listed, meetings } from './mcp.ts'
import { authorizeUrl, readState, renew, trade } from './oauth.ts'
import { open, seal } from './sealed.ts'

type Call = {
  admin: SupabaseClient
  /** The signed-in person's profile. */
  profile: string
  body: Record<string, unknown>
}

// A page in Whyspace to go back to: an address inside the app, or the desktop app.
function backOf(value: unknown): string {
  if (value === 'desktop') return 'desktop'
  if (typeof value === 'string' && /^\/[A-Za-z0-9/_-]{0,200}$/.test(value)) return value
  return '/settings/connectors'
}

// start ----------------------------------------------------------------------------------------

async function start({ admin, profile, body }: Call): Promise<Response> {
  return reply(200, { url: await authorizeUrl(admin, profile, backOf(body.back)) })
}

// finish ---------------------------------------------------------------------------------------

async function finish({ admin, profile, body }: Call): Promise<Response> {
  if (typeof body.state !== 'string' || typeof body.code !== 'string' || !body.code) {
    return reply(400, { error: 'This link is missing what Granola sent back.' })
  }
  const state = await readState(body.state)
  if (state === 'expired') return reply(200, { result: 'expired' })
  if (!state) return reply(400, { error: "This link didn't come from Whyspace." })
  // Someone else's link, opened while signed in to Whyspace as you: it isn't yours to finish.
  if (state.p !== profile) return reply(200, { result: 'wrong', back: state.b })

  const tokens = await trade(admin, body.code, body.state)
  if (tokens === 'refused') return reply(200, { result: 'expired', back: state.b })
  let account = tokens.account
  if (!account) {
    // Granola sent no ID token: its MCP server says whose meetings these are.
    try {
      const granola = new Granola(tokens.access)
      await granola.open()
      const text = await granola.call('search_meetings', { limit: 1 })
      account = /connected_user_email="([^"]*)"/.exec(text)?.[1] ?? null
      await granola.close()
    } catch (e) {
      console.error("Reading the Granola account's email failed", e)
    }
  }
  const { error } = await admin.rpc('granola_connect', {
    p_profile: profile,
    p_account: account,
    p_client_id: tokens.client,
    // Sealed: the database never keeps a token it could be read from (sealed.ts).
    p_access_token: await seal(tokens.access, secretKey()),
    p_refresh_token: tokens.refresh ? await seal(tokens.refresh, secretKey()) : null,
    p_expires_at: tokens.expires
  })
  if (error) return refusal(error, 'granola_connect')
  return reply(200, { result: 'connected', account, back: state.b })
}

// meetings -------------------------------------------------------------------------------------

type Link = {
  client_id: string
  access_token: string
  refresh_token: string | null
  expires_at: string | null
  reads_from: string
  broken: boolean
  read: string[]
}

// At most this many meetings a look, so one look stays well inside the duet function's time. The
// rest wait for the next look, ten minutes later.
const PER_LOOK = 4
// Meetings older than this aren't read, however long ago someone connected.
const LOOK_BACK_DAYS = 7

/** A sign-in that works now: renewed when it's about to end. 'broken' when Granola won't renew it. */
async function freshToken(
  admin: SupabaseClient,
  profile: string,
  link: Link
): Promise<string | 'broken'> {
  const ending = link.expires_at ? Date.parse(link.expires_at) - Date.now() < 60_000 : false
  if (!ending) return link.access_token
  return renewNow(admin, profile, link)
}

async function renewNow(
  admin: SupabaseClient,
  profile: string,
  link: Link
): Promise<string | 'broken'> {
  if (!link.refresh_token) return 'broken'
  const tokens = await renew(link.client_id, link.refresh_token)
  if (tokens === 'refused') return 'broken'
  const { error } = await admin.rpc('granola_tokens_saved', {
    p_profile: profile,
    p_access_token: await seal(tokens.access, secretKey()),
    p_refresh_token: tokens.refresh ? await seal(tokens.refresh, secretKey()) : null,
    p_expires_at: tokens.expires
  })
  if (error) throw new Error(`Saving the renewed sign-in failed: ${error.message}`)
  link.access_token = tokens.access
  if (tokens.refresh) link.refresh_token = tokens.refresh
  return tokens.access
}

async function broken(admin: SupabaseClient, profile: string): Promise<Response> {
  await admin.rpc('granola_broken', { p_profile: profile })
  return reply(200, { meetings: [], why: 'broken' })
}

async function readMeetings(token: string, link: Link): Promise<Meeting[]> {
  const granola = new Granola(token)
  await granola.open()
  try {
    const from = new Date(
      Math.max(Date.parse(link.reads_from), Date.now() - LOOK_BACK_DAYS * 86_400_000)
    )
    const read = new Set(link.read)
    const found: Listed[] = []
    let cursor: string | null = null
    for (let page = 0; page < 3; page++) {
      const text = await granola.call('search_meetings', {
        from_date: from.toISOString(),
        limit: 30,
        ...(cursor ? { cursor } : {})
      })
      const list = listed(text)
      for (const m of list.meetings)
        if (!read.has(m.id) && !found.some((f) => f.id === m.id)) found.push(m)
      cursor = list.cursor
      if (!cursor) break
    }
    // Oldest first, so a backlog is read in order.
    found.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''))
    const next = found.slice(0, PER_LOOK)
    if (!next.length) return []
    const text = await granola.call('get_meetings', {
      meeting_ids: next.map((m) => m.id),
      attachments: 'none'
    })
    return meetings(text)
  } finally {
    await granola.close()
  }
}

async function meetingsAction({ admin, profile }: Call): Promise<Response> {
  const { data, error } = await admin.rpc('granola_tokens', { p_profile: profile })
  if (error) return refusal(error, 'granola_tokens')
  const link = data as Link | null
  if (!link) return reply(200, { meetings: [], why: 'not-connected' })
  if (link.broken) return reply(200, { meetings: [], why: 'broken' })
  // The tokens come sealed. One that won't open was sealed with a key the project no longer has,
  // so the sign-in is as good as ended: Settings asks them to reconnect.
  const access = await open(link.access_token, secretKey())
  const refresh = link.refresh_token ? await open(link.refresh_token, secretKey()) : null
  if (access === null || (link.refresh_token && refresh === null)) return broken(admin, profile)
  link.access_token = access
  link.refresh_token = refresh

  let token = await freshToken(admin, profile, link)
  if (token === 'broken') return broken(admin, profile)
  let found: Meeting[]
  try {
    found = await readMeetings(token, link)
  } catch (e) {
    if (!(e instanceof SignedOut)) throw e
    // The sign-in ended early: renew it once and try again.
    token = await renewNow(admin, profile, link)
    if (token === 'broken') return broken(admin, profile)
    try {
      found = await readMeetings(token, link)
    } catch (again) {
      if (again instanceof SignedOut) return broken(admin, profile)
      throw again
    }
  }
  return reply(200, {
    meetings: found.map((m) => ({
      id: m.id,
      title: m.title,
      at: m.at,
      people: m.people,
      summary: m.summary.slice(0, 12000),
      notes: m.notes.slice(0, 4000),
      ready: m.summary.length > 0
    }))
  })
}

const ACTIONS = new Map<unknown, (call: Call) => Promise<Response>>([
  ['start', start],
  ['finish', finish],
  ['meetings', meetingsAction]
])

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), noSession)
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!who.user) return reply(401, { error: 'Sign in first.' })
  // An AI tool's token names the tool. Granola is connected by people, from the app, and read
  // only for their own Bobbin.
  if (claimsOf(token).client_id) return reply(403, { error: 'Open Whyspace to do this.' })

  const { data: me } = await admin
    .from('profiles')
    .select('id')
    .eq('user_id', who.user.id)
    .maybeSingle()
  if (!me) return reply(403, { error: 'Join a workspace first.' })

  const body = await readBody(req)
  if (!body) return reply(400, { error: 'Send JSON.' })
  const action = ACTIONS.get(body.action)
  if (!action) return reply(400, { error: 'Unknown action.' })

  try {
    return await action({ admin, profile: me.id, body })
  } catch (e) {
    console.error(`granola ${String(body.action)} failed`, e)
    return reply(500, { error: SOMETHING_WRONG })
  }
})
