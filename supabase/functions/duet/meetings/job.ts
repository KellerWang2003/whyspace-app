// Your Bobbin reads your Granola meetings, as a job of the duet function (Keller, Dec 7):
// POST { job: 'meetings', workspace_id }.
//
// While Whyspace is open, the app asks every few minutes, for the workspace that's showing. The job
// runs as you, so the access rules decide what it reads, and the database decides the rest
// (duet_meetings_start and duet_meetings_saved, in the migration granola_meetings): whether your
// Bobbin looks now (at most once every ten minutes, whichever app asks), which projects it may put a
// decision in, and that each meeting is read once.
//
// 1. duet_meetings_start: look now, with the projects you're in there and their threads, or why not.
// 2. The granola Edge Function, with your sign-in: your meetings since you connected that your
//    Bobbin hasn't read, a few at a time, oldest first, each with its summary and your notes.
// 3. For each meeting, at once: Sonnet lists what was decided (think.ts), and duet_meetings_saved
//    saves the card's lines, or notes the meeting as read when nothing was decided. A meeting with
//    no summary yet waits for the next look, unless it's a day old, when it's read as it is.
// Nothing is logged here: each decision waits on its meeting's card in Needs you, only for you, and
// you log it, edit it or say it isn't one (log_meeting_ask). The why is only what the notes say.
//
//   -> 200 { meetings: 'read', read, asks, waiting }   read is how many meetings it read now, asks
//                                                     how many decisions it found, waiting how many
//                                                     meetings have no summary yet
//   -> 200 { meetings: 'skip', why }   it doesn't look: not-connected, broken, ai-off, soon
//
// POST { job: 'meetings', dry: true, workspace_id, test } reads a made-up meeting the same way and
// saves nothing but what it cost. The test meetings on the testing page (#/test) run this way.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { AiOff, ClaudeFailed, claude, memberLedger } from '../../_shared/claude.ts'
import { isUuid, publishableKey, refusal, reply } from '../../_shared/http.ts'
import type { Call, Job } from '../job.ts'
import { MEETINGS_VERSION } from './prompt.ts'
import { readable, think, type Ask, type Project, type Situation } from './think.ts'

const JOB = 'meetings'

// Supabase gives a request 75 seconds it can count on. Granola answers first, then the meetings are
// read side by side.
const READ_MS = 45_000
const GRANOLA_MS = 20_000
// A meeting with no summary a day after it started had no recording: it's read as it is.
const NO_SUMMARY_MS = 24 * 3600_000

const askerOf =
  (db: SupabaseClient, workspaceId: string, run: string): Ask =>
  async (q) => {
    const answer = await claude(
      {
        job: JOB,
        promptVersion: q.promptVersion,
        model: q.model,
        system: q.system,
        prompt: q.prompt,
        schema: q.schema,
        effort: q.effort,
        maxTokens: q.maxTokens,
        run,
        deadlineMs: READ_MS
      },
      memberLedger(db, workspaceId)
    )
    return { data: answer.data, stop: answer.stop, usageId: answer.usageId }
  }

type Start = {
  act: boolean
  why?: string
  person?: { id: string; name: string }
  projects?: Project[]
}

type FromGranola = {
  id: string
  title: string
  at: string | null
  people: string[]
  summary: string
  notes: string
  ready: boolean
}

/** The person's new meetings, from the granola Edge Function, with their own sign-in. */
async function newMeetings(token: string): Promise<{ meetings: FromGranola[]; why?: string }> {
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/granola`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: publishableKey(),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ action: 'meetings' }),
    signal: AbortSignal.timeout(GRANOLA_MS)
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`granola answered ${res.status}: ${body.error ?? ''}`)
  return {
    meetings: Array.isArray(body.meetings) ? body.meetings : [],
    ...(typeof body.why === 'string' && { why: body.why })
  }
}

const firstName = (name: string): string => name.trim().split(/\s+/)[0] || 'The person'

// A dry run ------------------------------------------------------------------------------------
// The same read on a meeting the caller makes up. It reads and writes nothing in the database but
// what it cost, so the test meetings can run on the real models (the testing page, #/test).

/** A made-up meeting from the testing page, or null when it isn't one. */
export function testOf(body: Record<string, unknown>): Situation | null {
  const t = body.test as Record<string, unknown> | null
  if (!t || typeof t !== 'object') return null
  const text = (v: unknown, most: number): string => (typeof v === 'string' ? v.slice(0, most) : '')
  const projects: Project[] = []
  for (const [i, p] of (Array.isArray(t.projects) ? t.projects.slice(0, 20) : []).entries()) {
    const name = text((p as { name?: unknown })?.name, 80)
    if (!name) return null
    const threads = (p as { threads?: unknown }).threads
    projects.push({
      id: String(i + 1),
      name,
      brief: text((p as { brief?: unknown }).brief, 200) || undefined,
      threads: (Array.isArray(threads) ? threads.slice(0, 40) : [])
        .map((n, j) => ({ id: `${i + 1}.${j + 1}`, name: text(n, 80) }))
        .filter((th) => th.name)
    })
  }
  const s: Situation = {
    person: text(t.person, 80) || 'Ana',
    title: text(t.title, 200) || 'A meeting',
    at: typeof t.at === 'string' ? t.at : null,
    people: (Array.isArray(t.people) ? t.people.slice(0, 20) : [])
      .map((n) => text(n, 80))
      .filter(Boolean),
    summary: text(t.summary, 12000),
    notes: text(t.notes, 4000),
    projects
  }
  return readable(s) && projects.length ? s : null
}

async function dryRun(
  db: SupabaseClient,
  workspaceId: string,
  s: Situation
): Promise<Record<string, unknown>> {
  try {
    const thought = await think(s, askerOf(db, workspaceId, crypto.randomUUID()))
    if (thought.outcome === 'failed')
      return { meetings: 'failed', reason: thought.reason, version: MEETINGS_VERSION }
    return {
      meetings: 'read',
      // Counted from 1, as the test sent them: the project, and the thread within it.
      decisions: thought.decisions.map((d) => ({
        title: d.title,
        why: d.why,
        project: d.project ? Number(d.project) : 0,
        thread: d.thread ? Number(d.thread.split('.')[1]) : 0
      })),
      version: MEETINGS_VERSION
    }
  } catch (e) {
    if (e instanceof AiOff) return { meetings: 'off', version: MEETINGS_VERSION }
    if (!(e instanceof ClaudeFailed)) console.error('duet meetings: the dry run failed', e)
    return { meetings: 'failed', reason: 'Claude could not be asked', version: MEETINGS_VERSION }
  }
}

export const meetingsJob: Job = {
  async run({ body, db, token }: Call): Promise<Response> {
    if (!isUuid(body.workspace_id)) return reply(400, { error: 'Say which workspace.' })
    const workspaceId = body.workspace_id

    if (body.dry === true) {
      const s = testOf(body)
      if (!s) return reply(400, { error: 'Send a made-up meeting and the projects to put it in.' })
      // Only someone in the workspace tests on its AI. The access rules answer that.
      const mine = await db.from('workspaces').select('id').eq('id', workspaceId).maybeSingle()
      if (!mine.data) return reply(403, { error: 'Only people in a workspace use its AI.' })
      return reply(200, await dryRun(db, workspaceId, s))
    }

    const first = await db.rpc('duet_meetings_start', { p_workspace_id: workspaceId })
    if (first.error) return refusal(first.error, 'duet/meetings')
    const start = (first.data ?? null) as Start | null
    if (!start?.act) return reply(200, { meetings: 'skip', why: start?.why ?? 'soon' })

    const granola = await newMeetings(token)
    if (granola.why) return reply(200, { meetings: 'skip', why: granola.why })

    const person = firstName(start.person?.name ?? '')
    const projects = start.projects ?? []
    const run = crypto.randomUUID()
    const ask = askerOf(db, workspaceId, run)
    let waiting = 0
    let read = 0
    let asks = 0
    const save = async (
      m: FromGranola,
      found: { title: string; why: string; project?: string; thread?: string }[],
      usageId: string | null
    ): Promise<void> => {
      const saved = await db.rpc('duet_meetings_saved', {
        p_workspace_id: workspaceId,
        p_meeting_id: m.id,
        p_title: m.title,
        p_meeting_at: m.at,
        p_people: m.people.join(', ') || null,
        p_asks: found.map((d) => ({
          title: d.title,
          why: d.why || null,
          project_id: d.project ?? null,
          thread_id: d.thread ?? null
        })),
        p_usage_id: usageId
      })
      if (saved.error) {
        console.error('duet meetings: saving failed', saved.error)
        return
      }
      const s = saved.data as { saved: boolean; asks?: number } | null
      if (s?.saved) {
        read++
        asks += s.asks ?? 0
      }
    }

    const results = await Promise.allSettled(
      granola.meetings.map(async (m) => {
        const s: Situation = {
          person,
          title: m.title,
          at: m.at,
          people: m.people,
          summary: m.summary,
          notes: m.notes,
          projects
        }
        if (!m.ready) {
          const started = m.at ? Date.parse(m.at) : NaN
          // Not ended yet, or Granola is still writing it: the next look reads it.
          if (Number.isFinite(started) && Date.now() - started < NO_SUMMARY_MS) {
            waiting++
            return
          }
        }
        // Nothing to read, or no project to put anything in: read, with no card.
        if (!readable(s) || !projects.length) return save(m, [], null)
        const thought = await think(s, ask)
        if (thought.outcome === 'failed') {
          // Left unread, so the next look tries again.
          console.error(`duet meetings: nothing usable came back (${thought.reason}).`)
          return
        }
        return save(m, thought.decisions, thought.usageId)
      })
    )
    // AI off, or out of credits, goes to the door. Claude out of reach leaves those meetings for
    // the next look.
    for (const r of results) {
      if (r.status === 'rejected' && r.reason instanceof AiOff) throw r.reason
    }
    for (const r of results) {
      if (r.status === 'rejected' && !(r.reason instanceof ClaudeFailed))
        console.error('duet meetings: a meeting failed', r.reason)
    }
    return reply(200, { meetings: 'read', read, asks, waiting })
  }
}
