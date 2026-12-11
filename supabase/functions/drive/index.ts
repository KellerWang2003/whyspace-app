// Google Drive files in Whyspace (Keller, Dec 8 and 11 2026, "Add Google Drive items to Whyspace").
// Each person connects their own Google Drive. Google opens to Whyspace only the files they pick in
// Google's own picker (drive.file), and each becomes an artifact with a copy of its words, so the team
// reads it in Whyspace and their Bobbin answers from it. People edit a file in Google Docs; their
// Bobbin changes one when they press Make the change, through their own sign-in, so Drive shows them.
//
// Signed in to Whyspace:
//   POST { action: 'start', back? }  -> { url }  Google's page to choose an account and allow Whyspace.
//   POST { action: 'finish', code, state }
//     -> { result: 'connected' | 'wrong' | 'expired' | 'no_drive', account?, back? }  Only the person
//        who started can finish. no_drive: they left Drive unticked on Google's page.
//   POST { action: 'disconnect' }  -> { result: 'disconnected' }  Google forgets Whyspace too.
//   POST { action: 'pick_code', project_id, thread_id?, purpose?, artifact_id?, change_id? }
//     -> { code, url }  A one-time code for Google's picker on its own page (app.whyspace.app/drive-pick),
//        to add files (purpose add) or to select a teammate's file once (purpose select).
//   POST { action: 'pick_result', code }  -> what that pick did, for the app's toast or to try again.
//   POST { action: 'check', project_id, artifact_id? }
//     -> { looked, read, gone }  Asks Drive about a project's files when someone opens it: reads the ones
//        that changed (and new ones, which show as Reading until then), marks deleted ones, and finds out
//        what the person can do with each. Each file at most every five minutes.
//   POST { action: 'change', change_id }
//     -> { result: 'made' | 'select_once' | 'view_only' | 'no_access' | 'moved' | 'gone' | 'cant_change'
//        | 'failed' | 'reconnect' | 'dismissed' }  Makes a change their Bobbin suggested.
//
// With a picker code, from the picker's page (which may not be signed in to Whyspace, in the browser the
// desktop app opened):
//   POST { action: 'pick_open', code }  -> { pick: 'open', token, key, app_id, purpose, ... } or { pick }
//   POST { action: 'add', code, file_ids }  -> { added, again, skipped, artifacts }
//   POST { action: 'grant', code, file_id }  -> { result: 'granted' | 'other' | 'not_opened', change_id? }
//
// Deployed with verify_jwt off: the function checks the sign-in, or the code, itself.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import {
  SOMETHING_WRONG,
  claimsOf,
  corsHeaders,
  isUuid,
  noSession,
  readBody,
  refusal,
  reply,
  secretKey
} from '../_shared/http.ts'
import { plainLines, timesInCopy } from '../_shared/passage.ts'
import { sealer } from '../_shared/seal.ts'
import { type Access, fromCapabilities, fromPermissions } from './access.ts'
import { editsFor } from './docs-edit.ts'
import { Google, type Meta, NotFound, Refused, SignedOut } from './google.ts'
import { DRIVE_FILE, authorizeUrl, google, readState, renew, revoke, trade } from './oauth.ts'
import { isFileId, kept, linkOf, rowsOf, sheetRange, sheetsText, typeOf } from './text.ts'

const { seal, open } = sealer('drive')
type App = NonNullable<ReturnType<typeof google>>
const NOT_SET_UP = 'Google Drive isn’t set up in Whyspace yet.'
const RECONNECT = 'Reconnect Google Drive in Settings, then try again.'
// A file is asked about at most this often, however many people open its project.
const EVERY = 5 * 60_000
// At most this many files a look, so one look stays quick. The rest wait for the next.
const PER_LOOK = 20

type Signed = { admin: SupabaseClient; profile: string; body: Record<string, unknown> }
type Coded = { admin: SupabaseClient; body: Record<string, unknown> }

// A page in Whyspace to go back to: an address inside the app, or the desktop app.
function backOf(value: unknown): string {
  if (value === 'desktop') return 'desktop'
  if (typeof value === 'string' && /^\/[A-Za-z0-9/_-]{0,200}$/.test(value)) return value
  return '/settings/connectors'
}

async function rpc<T>(
  admin: SupabaseClient,
  name: string,
  args: Record<string, unknown>
): Promise<T> {
  const { data, error } = await admin.rpc(name, args)
  if (error) throw Object.assign(new Error(`${name}: ${error.message}`), { db: error, where: name })
  return data as T
}

/** Runs things a few at a time. */
async function each<T>(items: T[], at: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const lane = async (): Promise<void> => {
    while (next < items.length) await fn(items[next++])
  }
  await Promise.all(Array.from({ length: Math.min(at, items.length) }, lane))
}

// Sign-ins --------------------------------------------------------------------------------------------

type Link = {
  account: string | null
  access_token: string
  refresh_token: string | null
  expires_at: string | null
  broken: boolean
}

/** Someone's sign-in for this one request: renewed when it's about to end, or when Google turned it away. */
class Sessions {
  private kept = new Map<string, Promise<string | null>>()
  constructor(
    private admin: SupabaseClient,
    private app: App
  ) {}

  token(profile: string, renewNow = false): Promise<string | null> {
    const had = this.kept.get(profile)
    if (had && !renewNow) return had
    const got = this.fresh(profile, renewNow)
    this.kept.set(profile, got)
    return got
  }

  private async fresh(profile: string, renewNow: boolean): Promise<string | null> {
    const link = await rpc<Link | null>(this.admin, 'drive_tokens', { p_profile: profile })
    if (!link || link.broken) return null
    // The tokens come sealed. One that won't open was sealed with a key the project no longer has, so
    // the sign-in is as good as ended: Settings asks them to reconnect.
    const access = await open(link.access_token, secretKey())
    const refresh = link.refresh_token ? await open(link.refresh_token, secretKey()) : null
    if (access === null || (link.refresh_token && refresh === null)) return this.broken(profile)
    const ending = link.expires_at ? Date.parse(link.expires_at) - Date.now() < 60_000 : false
    if (!renewNow && !ending) return access
    if (!refresh) return this.broken(profile)
    const tokens = await renew(this.app, refresh)
    if (tokens === 'refused') return this.broken(profile)
    await rpc(this.admin, 'drive_tokens_saved', {
      p_profile: profile,
      p_access_token: await seal(tokens.access, secretKey()),
      p_refresh_token: tokens.refresh ? await seal(tokens.refresh, secretKey()) : null,
      p_expires_at: tokens.expires
    })
    return tokens.access
  }

  async broken(profile: string): Promise<null> {
    await this.admin.rpc('drive_broken', { p_profile: profile })
    return null
  }

  /** Something done through someone's sign-in, renewed once if Google turns it away. */
  async as<T>(profile: string, fn: (g: Google) => Promise<T>): Promise<T | 'signed-out'> {
    let token = await this.token(profile)
    if (!token) return 'signed-out'
    try {
      return await fn(new Google(token))
    } catch (e) {
      if (!(e instanceof SignedOut)) throw e
    }
    token = await this.token(profile, true)
    if (!token) return 'signed-out'
    try {
      return await fn(new Google(token))
    } catch (e) {
      if (e instanceof SignedOut) {
        await this.broken(profile)
        return 'signed-out'
      }
      throw e
    }
  }
}

// A file's words as Whyspace keeps them, or none for a file it can't read.
async function wordsOf(g: Google, meta: Meta): Promise<{ text: string | null; cut: boolean }> {
  const read = typeOf(meta.mimeType)?.read
  const keep = (text: string): { text: string | null; cut: boolean } => {
    const k = kept(text)
    return { text: k.text || null, cut: k.cut }
  }
  try {
    if (read === 'markdown') {
      try {
        return keep(await g.exported(meta.id, 'text/markdown'))
      } catch (e) {
        if (!(e instanceof Refused)) throw e
        return keep(await g.exported(meta.id, 'text/plain'))
      }
    }
    if (read === 'plain') return keep(await g.exported(meta.id, 'text/plain'))
    if (read === 'sheets') return keep(sheetsText(await g.sheets(meta.id)))
    if (read === 'download') return keep(await g.downloaded(meta.id))
    return { text: null, cut: false }
  } catch (e) {
    // Too large to export, or a kind Google won't hand over: kept without words, never Reading forever.
    if (
      e instanceof Refused &&
      !/rateLimit|userRateLimit|backendError|RESOURCE_EXHAUSTED|UNAVAILABLE|^5\d\d$/.test(e.reason)
    )
      return { text: null, cut: false }
    throw e
  }
}

// Connecting ------------------------------------------------------------------------------------------

async function start({ profile, body }: Signed): Promise<Response> {
  const app = google()
  if (!app) return reply(503, { error: NOT_SET_UP })
  return reply(200, { url: await authorizeUrl(app.clientId, profile, backOf(body.back)) })
}

async function finish({ admin, profile, body }: Signed): Promise<Response> {
  if (typeof body.state !== 'string' || typeof body.code !== 'string' || !body.code) {
    return reply(400, { error: 'This link is missing what Google sent back.' })
  }
  const state = await readState(body.state)
  if (state === 'expired') return reply(200, { result: 'expired' })
  if (!state) return reply(400, { error: 'This link didn’t come from Whyspace.' })
  // Someone else's link, opened while signed in to Whyspace as you: it isn't yours to finish.
  if (state.p !== profile) return reply(200, { result: 'wrong', back: state.b })
  const app = google()
  if (!app) return reply(503, { error: NOT_SET_UP })

  const tokens = await trade(app, body.code, body.state)
  if (tokens === 'refused') return reply(200, { result: 'expired', back: state.b })
  if (!tokens.scopes.includes(DRIVE_FILE)) {
    await revoke(tokens.access)
    return reply(200, { result: 'no_drive', back: state.b })
  }
  const { error } = await admin.rpc('drive_connect', {
    p_profile: profile,
    p_account: tokens.account,
    // Sealed: the database never keeps a token it could be read from (../_shared/seal.ts).
    p_access_token: await seal(tokens.access, secretKey()),
    p_refresh_token: tokens.refresh ? await seal(tokens.refresh, secretKey()) : null,
    p_expires_at: tokens.expires
  })
  if (error) return refusal(error, 'drive_connect')
  return reply(200, { result: 'connected', account: tokens.account, back: state.b })
}

async function disconnect({ admin, profile }: Signed): Promise<Response> {
  const link = await rpc<Link | null>(admin, 'drive_tokens', { p_profile: profile })
  if (link) {
    const token = link.refresh_token ?? link.access_token
    const opened = await open(token, secretKey())
    if (opened) await revoke(opened)
  }
  await rpc(admin, 'drive_disconnected', { p_profile: profile })
  return reply(200, { result: 'disconnected' })
}

// Picking ---------------------------------------------------------------------------------------------

type Pick = {
  pick: 'open' | 'expired' | 'done'
  profile_id: string
  project_id: string
  project?: string
  thread_id?: string
  thread?: string
  purpose: 'add' | 'select'
  artifact_id?: string
  file_id?: string
  name?: string
  change_id?: string
}

async function pickCode({ admin, profile, body }: Signed): Promise<Response> {
  if (!isUuid(body.project_id)) return reply(400, { error: 'Which project?' })
  if (!google()) return reply(503, { error: NOT_SET_UP })
  const link = await rpc<Link | null>(admin, 'drive_tokens', { p_profile: profile })
  if (!link) return reply(409, { error: 'Connect Google Drive first.', why: 'connect' })
  if (link.broken) return reply(409, { error: RECONNECT, why: 'reconnect' })
  const purpose = body.purpose === 'select' ? 'select' : 'add'
  const { data, error } = await admin.rpc('drive_pick_start', {
    p_profile: profile,
    p_project_id: body.project_id,
    p_thread_id: isUuid(body.thread_id) ? body.thread_id : null,
    p_purpose: purpose,
    p_artifact_id: isUuid(body.artifact_id) ? body.artifact_id : null,
    p_change_id: isUuid(body.change_id) ? body.change_id : null
  })
  if (error) return refusal(error, 'drive_pick_start')
  return reply(200, { code: data, url: `https://app.whyspace.app/drive-pick#code=${data}` })
}

async function pickResult({ admin, profile, body }: Signed): Promise<Response> {
  if (!isUuid(body.code)) return reply(400, { error: 'Which pick?' })
  const data = await rpc<Record<string, unknown> | null>(admin, 'drive_pick_result', {
    p_profile: profile,
    p_code: body.code
  })
  if (!data) return reply(404, { error: 'That pick isn’t yours.' })
  return reply(200, data)
}

async function openPick(admin: SupabaseClient, code: unknown): Promise<Pick | null> {
  if (!isUuid(code)) return null
  return rpc<Pick>(admin, 'drive_pick_open', { p_code: code })
}

const CLOSED = 'This picker has closed. Pick again from Whyspace.'

async function pickOpen({ admin, body }: Coded): Promise<Response> {
  const pick = await openPick(admin, body.code)
  if (!pick) return reply(400, { error: 'This link is missing its code.' })
  if (pick.pick !== 'open') return reply(200, { pick: pick.pick })
  const app = google()
  if (!app) return reply(503, { error: NOT_SET_UP })
  const token = await new Sessions(admin, app).token(pick.profile_id)
  if (!token) return reply(200, { pick: 'reconnect' })
  return reply(200, {
    pick: 'open',
    // Google's picker needs the person's own sign-in, Whyspace's picker key and its Google project, so
    // what they pick is opened to Whyspace (and only that).
    token,
    key: app.pickerKey,
    app_id: app.appId,
    purpose: pick.purpose,
    project: pick.project ?? null,
    thread: pick.thread ?? null,
    file_id: pick.file_id ?? null,
    name: pick.name ?? null
  })
}

async function add({ admin, body }: Coded): Promise<Response> {
  const pick = await openPick(admin, body.code)
  if (!pick) return reply(400, { error: 'This link is missing its code.' })
  if (pick.pick !== 'open' || pick.purpose !== 'add') return reply(410, { error: CLOSED })
  const ids = Array.isArray(body.file_ids)
    ? [...new Set(body.file_ids.filter(isFileId))].slice(0, 50)
    : []
  if (!ids.length) return reply(400, { error: 'Pick a file first.' })
  const app = google()
  if (!app) return reply(503, { error: NOT_SET_UP })
  const sessions = new Sessions(admin, app)
  const artifacts: string[] = []
  let again = 0
  let skipped = 0
  let signedOut = false
  await each(ids, 4, async (id) => {
    const meta = await sessions.as(pick.profile_id, (g) => g.meta(id)).catch((e) => e as Error)
    if (meta === 'signed-out') {
      signedOut = true
      return
    }
    if (meta instanceof Error) {
      if (!(meta instanceof NotFound)) console.error('Reading a picked file failed', meta)
      skipped++
      return
    }
    const type = typeOf(meta.mimeType)
    if (!type || meta.trashed) {
      skipped++
      return
    }
    const { data, error } = await admin.rpc('drive_file_added', {
      p_profile: pick.profile_id,
      p_project_id: pick.project_id,
      p_thread_id: pick.thread_id ?? null,
      p_file_id: meta.id,
      p_name: meta.name,
      p_mime_type: meta.mimeType,
      p_kind: type.kind,
      p_source: type.source,
      p_url: linkOf(meta.id, meta.mimeType, meta.webViewLink),
      p_modified_at: meta.modifiedTime ?? null,
      p_access: fromCapabilities(meta.capabilities)
    })
    if (error) {
      console.error('drive_file_added failed', error)
      skipped++
      return
    }
    const added = data as { artifact_id: string; again: boolean }
    artifacts.push(added.artifact_id)
    if (added.again) again++
  })
  if (signedOut && !artifacts.length) return reply(409, { error: RECONNECT })
  await rpc(admin, 'drive_pick_done', { p_code: body.code, p_added: artifacts })
  return reply(200, {
    added: artifacts.length - again,
    again,
    skipped,
    artifacts,
    project: pick.project ?? null,
    thread: pick.thread ?? null
  })
}

async function grant({ admin, body }: Coded): Promise<Response> {
  const pick = await openPick(admin, body.code)
  if (!pick) return reply(400, { error: 'This link is missing its code.' })
  if (pick.pick !== 'open' || pick.purpose !== 'select' || !pick.file_id || !pick.artifact_id)
    return reply(410, { error: CLOSED })
  if (body.file_id !== pick.file_id) return reply(200, { result: 'other', name: pick.name ?? null })
  const app = google()
  if (!app) return reply(503, { error: NOT_SET_UP })
  const fileId = pick.file_id
  const meta = await new Sessions(admin, app)
    .as(pick.profile_id, (g) => g.meta(fileId))
    .catch((e) => e as Error)
  if (meta === 'signed-out') return reply(409, { error: RECONNECT })
  if (meta instanceof NotFound) return reply(200, { result: 'not_opened', name: pick.name ?? null })
  if (meta instanceof Error) throw meta
  await rpc(admin, 'drive_grant_saved', { p_profile: pick.profile_id, p_file_id: fileId })
  await rpc(admin, 'drive_access_saved', {
    p_profile: pick.profile_id,
    p_artifact_id: pick.artifact_id,
    p_access: fromCapabilities(meta.capabilities),
    p_exact: true
  })
  await rpc(admin, 'drive_pick_done', { p_code: body.code, p_added: [] })
  return reply(200, { result: 'granted', change_id: pick.change_id ?? null })
}

// Looking at a project's files --------------------------------------------------------------------------

type DueFile = {
  artifact_id: string
  file_id: string
  mime_type: string
  name: string
  modified_at?: string
  read_at?: string
  checked_at?: string
  gone_at?: string
  mine_checked_at?: string
  holders: string[]
}
type Due = {
  me: { email: string | null; google: string | null; linked: boolean }
  files: DueFile[]
}

const stale = (at?: string): boolean => !at || Date.now() - Date.parse(at) > EVERY
const sameTime = (a?: string, b?: string): boolean => !!a && !!b && Date.parse(a) === Date.parse(b)

async function check({ admin, profile, body }: Signed): Promise<Response> {
  if (!isUuid(body.project_id)) return reply(400, { error: 'Which project?' })
  const app = google()
  if (!app) return reply(200, { looked: 0, read: 0, gone: 0, why: 'not-set-up' })
  const due = await rpc<Due | null>(admin, 'drive_files_due', {
    p_profile: profile,
    p_project_id: body.project_id
  })
  if (!due) return reply(404, { error: 'That project isn’t one of yours.' })
  const only = isUuid(body.artifact_id) ? body.artifact_id : null
  const files = due.files
    .filter((f) => !only || f.artifact_id === only)
    .filter((f) => !f.read_at || stale(f.checked_at) || stale(f.mine_checked_at))
    // Files never read first, then the longest since they were asked about.
    .sort(
      (a, b) =>
        Number(!!a.read_at) - Number(!!b.read_at) ||
        (a.checked_at ?? '').localeCompare(b.checked_at ?? '')
    )
    .slice(0, PER_LOOK)
  const sessions = new Sessions(admin, app)
  let read = 0
  let gone = 0
  await each(files, 4, async (f) => {
    try {
      const found = await lookAt(admin, sessions, profile, due, f)
      if (found === 'read') read++
      if (found === 'gone') gone++
    } catch (e) {
      console.error(`Looking at ${f.artifact_id} failed`, e)
    }
  })
  return reply(200, { looked: files.length, read, gone })
}

async function lookAt(
  admin: SupabaseClient,
  sessions: Sessions,
  profile: string,
  due: Due,
  f: DueFile
): Promise<'read' | 'gone' | 'same' | 'unknown'> {
  let meta: Meta | null = null
  let via: string | null = null
  let asked = 0
  let missing = 0
  // What the person can do with it, once found out: undefined until then, null when it can't tell.
  let mine: { access: Access | null; exact: boolean } | undefined
  for (const holder of f.holders) {
    const got = await sessions.as(holder, (g) => g.meta(f.file_id)).catch((e) => e as Error)
    if (got === 'signed-out') continue
    asked++
    if (got instanceof NotFound) {
      missing++
      if (holder === profile) mine = { access: 'none', exact: true }
      continue
    }
    if (got instanceof Error) {
      console.error('Asking Drive about a file failed', got)
      continue
    }
    meta = got
    via = holder
    if (holder === profile) mine = { access: fromCapabilities(got.capabilities), exact: true }
    break
  }

  let found: 'read' | 'gone' | 'same' | 'unknown' = 'unknown'
  if (!meta || !via) {
    // Every sign-in that picked it was told it isn't there: it was deleted (or nobody here can reach it).
    if (asked > 0 && missing === asked) {
      await rpc(admin, 'drive_file_checked', { p_artifact_id: f.artifact_id, p_state: 'gone' })
      found = 'gone'
    }
  } else if (meta.trashed) {
    await rpc(admin, 'drive_file_checked', { p_artifact_id: f.artifact_id, p_state: 'gone' })
    found = 'gone'
  } else if (
    !f.read_at ||
    f.gone_at ||
    meta.name !== f.name ||
    !sameTime(meta.modifiedTime, f.modified_at)
  ) {
    const seen = meta
    const words = await sessions.as(via, (g) => wordsOf(g, seen))
    if (words !== 'signed-out') {
      await rpc(admin, 'drive_file_read', {
        p_artifact_id: f.artifact_id,
        p_name: meta.name,
        p_url: linkOf(meta.id, meta.mimeType, meta.webViewLink),
        p_body: words.text,
        p_modified_at: meta.modifiedTime ?? null,
        p_cut: words.cut
      })
      found = 'read'
    }
  } else {
    await rpc(admin, 'drive_file_checked', { p_artifact_id: f.artifact_id, p_state: 'same' })
    found = 'same'
  }

  if (stale(f.mine_checked_at) && found !== 'gone') {
    if (mine === undefined && meta && via) {
      // They didn't pick it: read it from who it's shared with, through the sign-in that could see it.
      const shared = await sessions.as(via, (g) => g.permissions(f.file_id)).catch(() => null)
      const access = Array.isArray(shared)
        ? fromPermissions(shared, [due.me.email, due.me.google])
        : null
      mine = { access, exact: false }
    }
    if (mine !== undefined)
      await rpc(admin, 'drive_access_saved', {
        p_profile: profile,
        p_artifact_id: f.artifact_id,
        p_access: mine.access,
        p_exact: mine.exact
      })
  }
  return found
}

// Making a change ------------------------------------------------------------------------------------------

type ChangeRow = {
  id: string
  state: 'proposed' | 'made' | 'dismissed' | 'failed'
  how: 'add_after' | 'replace' | 'add_at_end' | 'add_rows'
  passage?: string
  body?: string
  rows?: unknown
  sheet?: string
  summary: string
  artifact_id: string
  project_id: string
  file_id: string
  mime_type: string
  name: string
  url?: string
  gone: boolean
  archived: boolean
  granted: boolean
}

async function change({ admin, profile, body }: Signed): Promise<Response> {
  if (!isUuid(body.change_id)) return reply(400, { error: 'Which change?' })
  const app = google()
  if (!app) return reply(503, { error: NOT_SET_UP })
  const c = await rpc<ChangeRow | null>(admin, 'drive_change_for', {
    p_profile: profile,
    p_change_id: body.change_id
  })
  if (!c) return reply(404, { error: 'That change isn’t here anymore.' })
  if (c.state === 'made' || c.state === 'dismissed') return reply(200, { result: c.state })
  const failed = async (problem: string): Promise<Response> => {
    await rpc(admin, 'drive_change_done', {
      p_profile: profile,
      p_change_id: c.id,
      p_state: 'failed',
      p_problem: problem
    })
    return reply(200, { result: problem })
  }
  if (c.gone || c.archived) return failed('gone')
  // Their own sign-in changes it, so Drive shows them. Google opens a file to Whyspace for someone only
  // once they picked it: a teammate's file is selected once first.
  if (!c.granted)
    return reply(200, { result: 'select_once', artifact_id: c.artifact_id, name: c.name })
  const edit = typeOf(c.mime_type)?.edit
  if (!edit) return failed('cant_change')

  const sessions = new Sessions(admin, app)
  const meta = await sessions.as(profile, (g) => g.meta(c.file_id)).catch((e) => e as Error)
  if (meta === 'signed-out') return reply(200, { result: 'reconnect' })
  const saveAccess = (access: Access): Promise<unknown> =>
    rpc(admin, 'drive_access_saved', {
      p_profile: profile,
      p_artifact_id: c.artifact_id,
      p_access: access,
      p_exact: true
    })
  if (meta instanceof NotFound) {
    await saveAccess('none')
    return failed('no_access')
  }
  if (meta instanceof Error) throw meta
  const access = fromCapabilities(meta.capabilities)
  await saveAccess(access)
  if (meta.trashed) return failed('gone')
  if (access !== 'edit') return failed('view_only')

  const done = await sessions.as(profile, (g) => apply(g, edit, c)).catch((e) => e as Error)
  if (done === 'signed-out') return reply(200, { result: 'reconnect' })
  if (
    done instanceof Refused &&
    /PERMISSION_DENIED|insufficientFilePermissions|forbidden/.test(done.reason)
  )
    return failed('view_only')
  if (done instanceof Error) {
    console.error('Making a change failed', done)
    return failed('failed')
  }
  if (done !== 'made') return failed(done)

  // Read it again, so its copy in Whyspace has the change.
  try {
    const now = await sessions.as(profile, async (g) => {
      const after = await g.meta(c.file_id)
      return { after, words: await wordsOf(g, after) }
    })
    if (now !== 'signed-out')
      await rpc(admin, 'drive_file_read', {
        p_artifact_id: c.artifact_id,
        p_name: now.after.name,
        p_url: linkOf(now.after.id, now.after.mimeType, now.after.webViewLink),
        p_body: now.words.text,
        p_modified_at: now.after.modifiedTime ?? null,
        p_cut: now.words.cut
      })
  } catch (e) {
    console.error('Reading a changed file again failed', e)
  }
  await rpc(admin, 'drive_change_done', { p_profile: profile, p_change_id: c.id, p_state: 'made' })
  return reply(200, { result: 'made' })
}

async function apply(
  g: Google,
  edit: 'docs' | 'sheets' | 'slides',
  c: ChangeRow
): Promise<'made' | 'moved' | 'cant_change'> {
  if (edit === 'docs') {
    for (let tries = 0; tries < 2; tries++) {
      const edits = editsFor(await g.document(c.file_id), c)
      if (edits === 'missing' || edits === 'many') return 'moved'
      if (edits === 'cant') return 'cant_change'
      try {
        await g.editDocument(c.file_id, edits)
        return 'made'
      } catch (e) {
        // Someone typed in it between the read and the change, so Google refused the old revision: read
        // it again once and find the words again.
        if (
          tries === 0 &&
          e instanceof Refused &&
          /FAILED_PRECONDITION|INVALID_ARGUMENT|^400$/.test(e.reason)
        )
          continue
        throw e
      }
    }
    return 'moved'
  }
  if (edit === 'sheets') {
    const rows = c.how === 'add_rows' ? rowsOf(c.rows) : null
    if (!rows) return 'cant_change'
    try {
      // No sheet named: Sheets adds them to the first one.
      await g.appendRows(c.file_id, c.sheet ? sheetRange(c.sheet) : 'A1', rows)
      return 'made'
    } catch (e) {
      // A sheet by that name isn't there anymore.
      if (e instanceof Refused && /INVALID_ARGUMENT|^400$/.test(e.reason)) return 'moved'
      throw e
    }
  }
  if (c.how !== 'replace' || !c.passage || !c.body) return 'cant_change'
  // A presentation's words as they are now: the passage must be there exactly once.
  const text = await g.exported(c.file_id, 'text/plain')
  if (timesInCopy(text, c.passage) !== 1) return 'moved'
  const changed = await g.replaceInSlides(c.file_id, c.passage, plainLines(c.body))
  return changed > 0 ? 'made' : 'moved'
}

// ------------------------------------------------------------------------------------------------------

const SIGNED = new Map<unknown, (call: Signed) => Promise<Response>>([
  ['start', start],
  ['finish', finish],
  ['disconnect', disconnect],
  ['pick_code', pickCode],
  ['pick_result', pickResult],
  ['check', check],
  ['change', change]
])
const CODED = new Map<unknown, (call: Coded) => Promise<Response>>([
  ['pick_open', pickOpen],
  ['add', add],
  ['grant', grant]
])

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), noSession)
  const body = await readBody(req)
  if (!body) return reply(400, { error: 'Send JSON.' })

  try {
    // The picker's page proves who it's for with its one-time code, not a sign-in.
    const coded = CODED.get(body.action)
    if (coded) return await coded({ admin, body })

    const action = SIGNED.get(body.action)
    if (!action) return reply(400, { error: 'Unknown action.' })
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
    const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } }
    if (!who.user) return reply(401, { error: 'Sign in first.' })
    // An AI tool's token names the tool. Drive is connected by people, from the app.
    if (claimsOf(token).client_id) return reply(403, { error: 'Open Whyspace to do this.' })
    const { data: me } = await admin
      .from('profiles')
      .select('id')
      .eq('user_id', who.user.id)
      .maybeSingle()
    if (!me) return reply(403, { error: 'Join a workspace first.' })
    return await action({ admin, profile: me.id, body })
  } catch (e) {
    const db = (e as { db?: { code?: string; message?: string }; where?: string }).db
    if (db) return refusal(db, (e as { where?: string }).where ?? 'drive')
    console.error(`drive ${String(body.action)} failed`, e)
    return reply(500, { error: SOMETHING_WRONG })
  }
})
