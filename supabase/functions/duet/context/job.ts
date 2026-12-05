// Context docs: the short doc for every project and every thread, on top of the lists in Decisions and artifacts
// (app/context-card.tsx), on what the work is for, where it stands and what's still open. Whyspace
// writes it here, and writes it again a couple of quiet minutes after the work changes
// (app/context-docs.ts asks). People can edit it in the app; their words are kept and built on.
//
//   POST { job: 'context', project_id, thread_id?, dry?, doc?, since? }
//     thread_id  the thread whose doc this is. Without it, the project's own doc.
//     dry        true: writes it without saving or holding anything, and also sends back what
//                Claude read and what it cost. For the testing page. There `doc` can stand in for
//                the doc as it is now ({ body, by_person }), and `since` for the moment it covers.
//
//   -> 200 { written: true, number }          a new version is saved
//   -> 200 { written: false, why: 'fresh' }   nothing changed since its newest version: Claude wasn't asked
//   -> 200 { written: false, why: 'empty' }   nothing to write about yet: Claude wasn't asked
//   -> 200 { written: false, why: 'busy' }    another rewrite of it is under way
//   -> 200 { written: false, why: 'same' }    Claude kept it word for word, and it now covers what changed
//   -> 200 { written: false, why: 'edited' }  someone saved a version while Claude wrote: theirs stays
//   -> 200 { text, prompt, usage, version, note }   with dry
//   -> 400 { error }                          no project, or a thread that isn't an id
//   -> 403 { error, code: 'ai_off' }          the owner turned AI off for the workspace
//   -> 403 { error, code: 'no_credits' }      the workspace is past this month's AI credits, and the
//                                             quarter more that record-keeping may use
//   -> 404 { error }                          the project or thread isn't theirs to see
//   -> 409 { error, code: 'archived' }        the project or thread is archived, so its docs stay as they are
//   -> 502 { error, code: 'failed' }          Claude couldn't be reached, or wrote nothing usable
//
// Two people's apps can ask at once: the database holds a doc while one rewrite runs
// (context_claim), and only saves it when nobody saved a version meanwhile (context_written), so a
// person's edit is never written over.

import { AI_OFF, ClaudeFailed, claude, memberLedger } from '../../_shared/claude.ts'
import { isUuid, refusal, reply } from '../../_shared/http.ts'
import type { Call, Job } from '../job.ts'
import {
  cleanDoc,
  isDue,
  noteOf,
  promptOf,
  readDoc,
  readMaterial,
  timeOf,
  type DocNow,
  type Material
} from './material.ts'
import { PROMPT, VERSION } from './prompt.ts'

// Nobody waits on a rewrite but the card's first version, so a call gets a little less than a chat.
const CALL_MS = 45_000
const FAILED = "Whyspace couldn't write this context doc."

type Claim = { busy: boolean; doc_id: string; number?: number }

/** The doc as it is now, for a dry run that says what it is instead. */
function standIn(body: Record<string, unknown>, myId: string): DocNow | undefined {
  const doc = body.doc as { body?: unknown; by_person?: unknown } | undefined
  if (!doc || typeof doc.body !== 'string' || !doc.body.trim()) return undefined
  const since =
    typeof body.since === 'string' && !Number.isNaN(Date.parse(body.since))
      ? new Date(body.since).toISOString()
      : '-infinity'
  return {
    id: 'dry',
    number: 1,
    body: doc.body.trim().slice(0, 2000),
    by_whyspace: doc.by_person !== true,
    written_by: doc.by_person === true ? myId : null,
    written_at: since === '-infinity' ? null : since,
    covers_at: since
  }
}

async function run({ body, db, userId }: Call): Promise<Response> {
  const projectId = body.project_id
  if (!isUuid(projectId)) return reply(400, { error: 'Say which project this is.' })
  const threadId = body.thread_id ?? null
  if (threadId !== null && !isUuid(threadId))
    return reply(400, { error: 'Say which thread this is.' })
  const dry = body.dry === true

  // Read as the person asking, so the access rules decide what goes in.
  const [me, project, thread] = await Promise.all([
    db.from('profiles').select('id').eq('user_id', userId).maybeSingle(),
    db
      .from('projects')
      .select('id, name, brief, workspace_id, archived_at, workspaces(ai_on)')
      .eq('id', projectId)
      .maybeSingle(),
    threadId
      ? db
          .from('threads')
          .select('id, name, intent, archived_at')
          .eq('id', threadId)
          .eq('project_id', projectId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ])
  for (const read of [me, project, thread])
    if (read.error) return refusal(read.error, 'duet context: reading who asks')
  if (!me.data) return reply(401, { error: 'Sign in first.' })
  if (!project.data) return reply(404, { error: "That project isn't here anymore." })
  if (threadId && !thread.data) return reply(404, { error: "That thread isn't here anymore." })
  const workspace = project.data.workspaces as unknown as { ai_on: boolean } | null
  if (workspace?.ai_on !== true) return reply(403, { error: AI_OFF, code: 'ai_off' })
  if (!dry && (project.data.archived_at || thread.data?.archived_at))
    return reply(409, {
      error: project.data.archived_at ? 'This project is archived.' : 'This thread is archived.',
      code: 'archived'
    })

  const about: Material['project'] = {
    id: project.data.id,
    name: project.data.name,
    brief: project.data.brief,
    workspace_id: project.data.workspace_id
  }
  const scope: Material['thread'] = thread.data
    ? { id: thread.data.id, name: thread.data.name, intent: thread.data.intent }
    : null

  let m: Material
  try {
    const doc = (dry && standIn(body, me.data.id)) || (await readDoc(db, projectId, threadId))
    m = await readMaterial(db, about, scope, doc)
  } catch (e) {
    return refusal(e as { code?: string; message?: string }, 'duet context: reading the thread')
  }
  if (!m.newest && !m.doc?.body)
    return reply(200, dry ? { text: '', why: 'empty' } : { written: false, why: 'empty' })
  if (!dry && !isDue(m)) return reply(200, { written: false, why: 'fresh' })

  // Hold the doc while this rewrite runs. Someone may have saved a version since it was read.
  let claim: Claim | null = null
  if (!dry) {
    const held = await db.rpc('context_claim', { p_project_id: projectId, p_thread_id: threadId })
    if (held.error) return refusal(held.error, 'duet context: holding the doc')
    claim = held.data as Claim
    if (claim.busy) return reply(200, { written: false, why: 'busy' })
  }
  const release = async (): Promise<void> => {
    if (claim)
      await db.rpc('context_release', { p_doc_id: claim.doc_id }).then(
        () => undefined,
        () => undefined
      )
  }

  try {
    if (claim && (claim.number ?? 0) !== (m.doc?.number ?? 0)) {
      m = await readMaterial(db, about, scope, await readDoc(db, projectId, threadId))
      if (!isDue(m)) {
        await release()
        return reply(200, { written: false, why: 'fresh' })
      }
    }
    const prompt = promptOf(m)
    const answer = await claude(
      {
        job: 'context',
        promptVersion: VERSION,
        model: 'writer',
        system: PROMPT,
        prompt,
        deadlineMs: CALL_MS
      },
      // The switch was read a moment ago, with the project.
      { ...memberLedger(db, project.data.workspace_id), aiOn: () => Promise.resolve(true) }
    )
    const text = answer.stop === 'refused' ? '' : cleanDoc(answer.text)
    if (!text) {
      console.error(`duet context: nothing usable came back (${answer.stop}).`)
      await release()
      return reply(502, { error: FAILED, code: 'failed' })
    }
    const note = noteOf(m)
    if (dry) return reply(200, { text, prompt, usage: answer.usage, version: VERSION, note })

    const saved = await db.rpc('context_written', {
      p_doc_id: claim!.doc_id,
      p_based_on: claim!.number ?? 0,
      p_body: text,
      // What the doc covers: everything up to the newest change it read, never past now.
      p_covers_at: m.newest && timeOf(m.newest) <= Date.now() ? m.newest : new Date().toISOString(),
      p_note: note
    })
    if (saved.error) {
      await release()
      return refusal(saved.error, 'duet context: saving the doc')
    }
    if (saved.data === null) return reply(200, { written: false, why: 'edited' })
    if (saved.data === (claim!.number ?? 0)) return reply(200, { written: false, why: 'same' })
    return reply(200, { written: true, number: saved.data })
  } catch (e) {
    await release()
    if (e instanceof ClaudeFailed) return reply(502, { error: FAILED, code: 'failed' })
    throw e
  }
}

export const context: Job = { run }
