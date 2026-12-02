// Your Duet answers in chats, as a job of the duet function: POST { job: 'reply', message_id }.
//
// The app asks right after someone sends a message in a DM, or in a group with an @name in it. The
// job runs as the one who sent it, so the access rules decide what it reads, and the database
// decides the rest (duet_reply_read and duet_reply_saved, in the migration duet_answers_in_chats):
// whose Duet the message asks, whether that person has seen it, their setting, and the decisions
// their Duet may answer from.
//
//   -> 202 { reply: 'later' }        the Duet looks at it in a few seconds, after this answer is sent
//   -> 200 { reply: 'skip', why }    the Duet doesn't step in. why: not-a-question, old, cant-write,
//                                    nobody, ai-off, off (the person's setting), done, seen
//   -> 400 / 404 { error }           no message, or not one the caller sent
//
// In the background it waits a few seconds, so a person who's right there answers themselves, reads
// again, and asks Claude (think.ts). Then it saves what came of it, by the person's setting:
//   answered  the Duet's reply under the question, from the person's decisions
//   drafted   a reply only the person sees, to send as their own
//   passed    a line under the question saying it waits for the person
// Something that isn't a question about the work gets nothing.
//
// POST { job: 'reply', dry: true, workspace_id, test } runs the same reads on a made-up chat and
// saves nothing but what it cost. The test chats on the testing page (#/test) run this way.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { AiOff, ClaudeFailed, claude, memberLedger } from '../../_shared/claude.ts'
import { isUuid, refusal, reply } from '../../_shared/http.ts'
import type { Call, Job } from '../job.ts'
import { ANSWER_VERSION, DRAFT_VERSION, READ_VERSION } from './prompt.ts'
import { situationOf, testOf, type ReadBack } from './situation.ts'
import { think, type Ask, type Situation, type Thought } from './think.ts'

const JOB = 'reply'

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined

// How long the Duet waits after the message, so a person who's right there answers it themselves.
export const WAIT_MS = 8_000
// Supabase gives a request 75 seconds it can count on. The wait and both reads fit well inside it.
const READ_MS = 20_000
const WRITE_MS = 30_000

/** A way to ask Claude that logs what it cost to the workspace, under one id for the whole reply. */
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
        deadlineMs: q.model === 'reader' ? READ_MS : WRITE_MS
      },
      memberLedger(db, workspaceId)
    )
    return { data: answer.data, stop: answer.stop, usageId: answer.usageId }
  }

const readChat = async (
  db: SupabaseClient,
  messageId: string
): Promise<{ data: ReadBack | null; error: { code?: string; message?: string } | null }> => {
  const { data, error } = await db.rpc('duet_reply_read', { p_message_id: messageId })
  return { data: (data ?? null) as ReadBack | null, error }
}

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

/** Everything after the answer: the wait, the reads, and saving what came of them. */
async function answerLater(db: SupabaseClient, messageId: string, at: string): Promise<void> {
  const sent = new Date(at).getTime()
  await sleep(
    Math.min(Math.max((Number.isNaN(sent) ? Date.now() : sent) + WAIT_MS - Date.now(), 0), WAIT_MS)
  )

  // Read again: the person may have seen it, answered or changed their setting meanwhile.
  const again = await readChat(db, messageId)
  if (again.error)
    return void console.error('duet reply: reading the chat again failed', again.error)
  if (!again.data?.act) return
  const r = again.data
  let thought: Thought
  try {
    thought = (await think(situationOf(r), askerOf(db, r.chat.workspace_id, crypto.randomUUID())))
      .thought
  } catch (e) {
    if (e instanceof AiOff) return
    if (e instanceof ClaudeFailed)
      return void console.error('duet reply: Claude could not be asked.')
    throw e
  }
  if (thought.outcome === 'quiet') return
  if (thought.outcome === 'failed')
    return void console.error(`duet reply: nothing usable came back (${thought.reason}).`)

  const { data, error } = await db.rpc('duet_reply_saved', {
    p_message_id: messageId,
    p_outcome: thought.outcome,
    p_text: thought.outcome === 'passed' ? null : thought.text,
    p_decisions: thought.outcome === 'passed' ? null : thought.decisions,
    p_sure: thought.outcome === 'passed' ? null : thought.sure,
    p_about: thought.about || null,
    p_project_id: thought.outcome === 'answered' ? null : (thought.project ?? null),
    p_usage_id: thought.usageId
  })
  if (error) return void console.error('duet reply: saving it failed', error)
  // Not saved: the person saw it or answered while the Duet read, or nothing ties the two to a project.
  const saved = data as { saved: boolean; why?: string } | null
  if (!saved?.saved) console.log(`duet reply: left it (${saved?.why ?? 'no answer'}).`)
}

// A dry run -----------------------------------------------------------------------------------
// The same reads on a chat the caller makes up. It reads and writes nothing in the database but
// what it cost, so the test chats can run on the real models (the testing page, #/test).

async function dryRun(
  db: SupabaseClient,
  workspaceId: string,
  s: Situation
): Promise<Record<string, unknown>> {
  const versions = {
    read: READ_VERSION,
    write: s.level === 'draft' ? DRAFT_VERSION : ANSWER_VERSION
  }
  try {
    const { thought, read, listed } = await think(s, askerOf(db, workspaceId, crypto.randomUUID()))
    const n = (id: string | undefined): number | undefined => (id ? Number(id) : undefined)
    return {
      reply: thought.outcome,
      ...(thought.outcome === 'answered' || thought.outcome === 'drafted'
        ? {
            text: thought.text,
            sure: thought.sure,
            from: n(thought.decisions[0]),
            decisions: thought.decisions.map(Number)
          }
        : {}),
      ...(thought.outcome !== 'quiet' && thought.outcome !== 'failed' && { about: thought.about }),
      ...((thought.outcome === 'drafted' || thought.outcome === 'passed') && {
        project: n(thought.project)
      }),
      ...(thought.outcome === 'failed' && { reason: thought.reason }),
      listed: listed.map((d) => Number(d.id)),
      read,
      versions
    }
  } catch (e) {
    if (e instanceof AiOff) return { reply: 'off', versions }
    if (!(e instanceof ClaudeFailed)) console.error('duet reply: the dry run failed', e)
    return {
      reply: 'failed',
      reason: 'Claude could not be asked',
      listed: [],
      read: null,
      versions
    }
  }
}

export const replyJob: Job = {
  async run({ body, db }: Call): Promise<Response> {
    if (body.dry === true) {
      const s = testOf(body)
      if (!isUuid(body.workspace_id) || !s)
        return reply(400, { error: 'Send a made-up chat and the decisions to answer from.' })
      // Only someone in the workspace tests on its AI. The access rules answer that.
      const mine = await db
        .from('workspaces')
        .select('id')
        .eq('id', body.workspace_id)
        .maybeSingle()
      if (!mine.data) return reply(403, { error: 'Only people in a workspace use its AI.' })
      return reply(200, await dryRun(db, body.workspace_id, s))
    }

    if (!isUuid(body.message_id)) return reply(400, { error: 'Send the message to look at.' })
    const first = await readChat(db, body.message_id)
    if (first.error) return refusal(first.error, 'duet/reply')
    if (!first.data?.act) return reply(200, { reply: 'skip', why: first.data?.why ?? 'nobody' })

    const work = answerLater(db, body.message_id, first.data.message.at).catch((e) =>
      console.error('duet reply: the work after the answer failed', e)
    )
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work)
    return reply(202, { reply: 'later' })
  }
}
