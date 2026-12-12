// Your Bobbin logs decisions from chats, as a job of the duet function: POST { job: 'log', message_id }.
//
// The app asks right after you send a message in a chat. The job runs as you, so the access rules
// decide what it reads, and the database decides the rest (duet_log_read and duet_log_saved, in the
// migration duet_logs_decisions_from_chats): whether your Bobbin looks at the message and how, and
// which projects and threads it may log in.
//
//   asked    the message names your Bobbin with @Bobbin. It logs what was decided right away, or the
//            open question when nothing was, in your name, with its card under your message. When it
//            can't tell the project, it asks you which one, only for you.
//   noticed  any other message, when your setting asks for it (Settings › Bobbin). When the message
//            says you decided something, it asks under it, only for you, whether to log it.
// The why comes only from what was said in the chat, and your Bobbin never asks for one.
//
//   -> 200 { log: 'logged', decision_id, decided }   logged; the app checks it for clashes next
//   -> 200 { log: 'asked', ask }                     an ask only you see (a duet_log_asks row)
//   -> 200 { log: 'quiet' }        asked: it asks your Bobbin something else. noticed: nothing decided
//   -> 200 { log: 'nothing' }      asked to log, and there's nothing to log yet
//   -> 200 { log: 'failed' }       an answer was cut off or made no sense, so nothing was logged
//   -> 200 { log: 'skip', why }    it doesn't look: not-a-message, old, cant-write, ai-off, off, done
//   -> 400 / 404 { error }         no message, or not one you sent
//
// It answers when it's done, a few seconds later: you're waiting for what you asked for, and an ask
// shows as soon as it's there.
//
// POST { job: 'log', dry: true, workspace_id, test } runs the same reads on a made-up chat and saves
// nothing but what it cost. The test chats on the testing page (#/test) run this way.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { AiOff, ClaudeFailed, claude, memberLedger } from '../../_shared/claude.ts'
import { isUuid, refusal, reply } from '../../_shared/http.ts'
import { jev } from '../../_shared/jev.ts'
import type { Call, Job } from '../job.ts'
import { JEV_LOG_VERSION, jevLogFirst } from './jev.ts'
import { ASKED_VERSION, NOTICED_VERSION, TOLD_VERSION, WRITE_VERSION } from './prompt.ts'
import { situationOf, testOf, type ReadBack } from './situation.ts'
import { think, type Ask, type FirstRead, type Situation } from './think.ts'

const JOB = 'log'

// Supabase gives a request 75 seconds it can count on. Both reads fit well inside it.
const READ_MS = 20_000
const WRITE_MS = 30_000

/** A way to ask Claude that logs what it cost to the workspace, under one id for the whole look. */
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

/** Jev's first read (jev.ts), logged under the same id. Without Jev's key it answers nothing. */
export const jevOf = (db: SupabaseClient, workspaceId: string, run: string): FirstRead =>
  jevLogFirst((state, questions) =>
    jev(
      { job: JOB, promptVersion: JEV_LOG_VERSION, state, questions, run },
      memberLedger(db, workspaceId)
    )
  )

// A dry run -----------------------------------------------------------------------------------
// The same reads on a chat the caller makes up. It reads and writes nothing in the database but
// what it cost, so the test chats can run on the real models (the testing page, #/test).

async function dryRun(
  db: SupabaseClient,
  workspaceId: string,
  s: Situation
): Promise<Record<string, unknown>> {
  const versions = {
    read: s.mode === 'asked' ? ASKED_VERSION : s.mode === 'told' ? TOLD_VERSION : NOTICED_VERSION,
    write: WRITE_VERSION
  }
  try {
    const run = crypto.randomUUID()
    const { thought, read, where } = await think(
      s,
      askerOf(db, workspaceId, run),
      jevOf(db, workspaceId, run)
    )
    // What the writer said about where it goes, in the function's logs too: a test chat is made up.
    if (where) console.log('duet log dry run:', JSON.stringify({ message: s.message, where }))
    return {
      log: thought.outcome,
      ...(thought.outcome === 'found' && {
        decided: thought.decided,
        title: thought.title,
        why: thought.why,
        // Counted from 1, as the test sent them: the project, the thread within it, the people.
        project: thought.project ? Number(thought.project) : 0,
        thread: thought.thread ? Number(thought.thread.split('.')[1]) : 0,
        by: thought.by.map(Number)
      }),
      ...(thought.outcome === 'failed' && { reason: thought.reason }),
      read,
      ...(where && { where }),
      versions
    }
  } catch (e) {
    if (e instanceof AiOff) return { log: 'off', versions }
    if (!(e instanceof ClaudeFailed)) console.error('duet log: the dry run failed', e)
    return { log: 'failed', reason: 'Claude could not be asked', read: null, versions }
  }
}

export const logJob: Job = {
  async run({ body, db }: Call): Promise<Response> {
    if (body.dry === true) {
      const s = testOf(body)
      if (!isUuid(body.workspace_id) || !s)
        return reply(400, { error: 'Send a made-up chat and the projects to log in.' })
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
    const first = await db.rpc('duet_log_read', { p_message_id: body.message_id })
    if (first.error) return refusal(first.error, 'duet/log')
    const r = (first.data ?? null) as ReadBack | null
    if (!r?.act) return reply(200, { log: 'skip', why: r?.why ?? 'done' })

    // AI off and Claude out of reach go to the door, which answers 403 and 502.
    const run = crypto.randomUUID()
    const { thought } = await think(
      situationOf(r),
      askerOf(db, r.chat.workspace_id, run),
      jevOf(db, r.chat.workspace_id, run)
    )
    if (thought.outcome === 'quiet' || thought.outcome === 'nothing')
      return reply(200, { log: thought.outcome })
    if (thought.outcome === 'failed') {
      console.error(`duet log: nothing usable came back (${thought.reason}).`)
      return reply(200, { log: 'failed' })
    }

    const saved = await db.rpc('duet_log_saved', {
      p_message_id: body.message_id,
      p_decided: thought.decided,
      p_title: thought.title,
      p_why: thought.why || null,
      p_project_id: thought.project ?? null,
      p_thread_id: thought.thread ?? null,
      p_by: thought.by,
      p_usage_id: thought.usageId
    })
    if (saved.error) return refusal(saved.error, 'duet/log')
    const s = saved.data as {
      saved: boolean
      why?: string
      decision_id?: string
      ask?: Record<string, unknown>
    } | null
    // Not saved: something changed while it read, like another look at the same message.
    if (!s?.saved) return reply(200, { log: 'skip', why: s?.why ?? 'done' })
    if (s.decision_id)
      return reply(200, { log: 'logged', decision_id: s.decision_id, decided: thought.decided })
    return reply(200, { log: 'asked', ask: s.ask })
  }
}
