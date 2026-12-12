// Telling your Bobbin what you decided (Keller, Dec 8, UX audit fix 3: "Bobbin logs a decision right
// away, no tap to confirm"). On the Bobbin page a message that isn't plainly a question is read first,
// with the log job's reads (log/think.ts, mode told): Jev's first (log/jev.ts), standing in for
// Haiku's when it's sure, as in the log job. One that tells your Bobbin something you decided
// is logged right away, in your name, and your Bobbin's reply is its slip; one that asks it to keep a
// question open logs the open question. When it can't tell the project, the reply asks which one, and
// you pick (log_told). Anything else goes on to be answered, as before. What it reads and saves goes
// through duet_told_read and duet_told_saved (the migration tell_your_bobbin), as you.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { ClaudeFailed, type Ledger, claude } from '../../_shared/claude.ts'
import { jev } from '../../_shared/jev.ts'
import { JEV_LOG_VERSION, jevLogFirst } from '../log/jev.ts'
import { type Ask, type FirstRead, type Thinking, think } from '../log/think.ts'
import { type Said, type ToldRead, type ToldSaved, situationOf } from './told.ts'

export { mayTell } from './told.ts'

// How long each read may take. They come before the answer, in the time one request can count on.
const READ_MS = 12_000
const WRITE_MS = 20_000

export type Told =
  // Not something to log: your Bobbin answers it.
  | { told: 'no' }
  // Logged, or it asks which project. Either way your message and the reply are saved.
  | { told: 'saved'; saved: ToldSaved; decided: boolean }
  // It tells your Bobbin something you decided, and nothing usable came back to log.
  | { told: 'failed' }

/**
 * Reads a message you sent your Bobbin, and logs what you decided in it.
 * Throws what claude() throws for AI being off or out of credits, and what the database refuses.
 */
export async function tell(input: {
  db: SupabaseClient
  workspaceId: string
  chatId: string | null
  message: string
  history: Said[]
  askedAt: Date
  ledger: Ledger
}): Promise<Told> {
  const { db, workspaceId, chatId, message } = input
  const read = await db.rpc('duet_told_read', { p_workspace_id: workspaceId, p_chat_id: chatId })
  // A database without it yet (the function went live before the migration tell_your_bobbin)
  // answers as before.
  if (read.error?.code === 'PGRST202') return { told: 'no' }
  if (read.error) throw read.error
  const r = read.data as ToldRead | null
  if (!r?.act) return { told: 'no' }

  // Both reads cost what the log job costs, under one id for the whole look.
  const run = crypto.randomUUID()
  let readBack = false
  const ask: Ask = async (q) => {
    const answer = await claude(
      {
        job: 'log',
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
      input.ledger
    )
    if (q.model === 'reader') readBack = true
    return { data: answer.data, stop: answer.stop, usageId: answer.usageId }
  }
  // Jev reads first, under the same id; a read it's sure of counts as read back.
  const jevRead = jevLogFirst((state, questions) =>
    jev({ job: 'log', promptVersion: JEV_LOG_VERSION, state, questions, run }, input.ledger)
  )
  const jevFirst: FirstRead = async (s) => {
    const sure = await jevRead(s)
    if (sure) readBack = true
    return sure
  }
  let thinking: Thinking
  try {
    thinking = await think(situationOf(r, message, input.history), ask, jevFirst)
  } catch (e) {
    if (!(e instanceof ClaudeFailed)) throw e
    // The first read didn't come back, so nobody knows it's a decision: your Bobbin answers it.
    // The writer didn't: it was one, and it couldn't be logged.
    return readBack ? { told: 'failed' } : { told: 'no' }
  }
  const { thought, read: first } = thinking
  if (thought.outcome === 'quiet' || thought.outcome === 'nothing') return { told: 'no' }
  if (thought.outcome === 'failed') {
    console.error(`duet ask: nothing usable came back to log (${thought.reason}).`)
    // The first read itself failed, so nobody knows it's a decision: your Bobbin answers it.
    return first ? { told: 'failed' } : { told: 'no' }
  }

  const saved = await db.rpc('duet_told_saved', {
    p_workspace_id: workspaceId,
    p_chat_id: chatId,
    p_message: message,
    p_decided: thought.decided,
    p_title: thought.title,
    p_why: thought.why || null,
    p_project_id: thought.project ?? null,
    p_thread_id: thought.thread ?? null,
    p_usage_id: thought.usageId,
    p_asked_at: input.askedAt.toISOString()
  })
  if (saved.error) throw saved.error
  return { told: 'saved', saved: saved.data as ToldSaved, decided: thought.decided }
}
