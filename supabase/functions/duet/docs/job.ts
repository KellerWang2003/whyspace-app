// Docs follow decisions: after a decision is decided or changed, Whyspace reads it against the
// project's docs kept in Whyspace. A doc that talks about it reaches it, so Artifacts affected on
// Decisions fills in, and one that still says what it changed is out of date: it opens with a card
// that says what it still says, with Update with Bobbin (fix-doc). The app asks for each decision in
// turn (app/doc-checks.ts, from docs_behind).
//
//   POST { job: 'docs', decision_id }
//   POST { job: 'docs', dry: true, test: { decision: { title, why?, thread?, was? }, docs: [{ name, body }] } }
//     dry   for the testing page: reads the made-up decision against the made-up docs, saves nothing
//           and holds nothing, and sends back what it found, what Claude read and what it cost.
//
//   -> 200 { checked: true, reaches, out_of_date }  saved: how many docs reach it, how many are out of date
//   -> 200 { checked: false, why: 'busy' }     another app is reading it now
//   -> 200 { checked: false, why: 'fresh' }    these words were read already
//   -> 200 { checked: false, why: 'gone' }     it's no longer a decided decision that stands, or its project is archived
//   -> 200 { checked: false, why: 'changed' }  its words changed while Claude read: it's read again later
//   -> 200 { found: [{ doc, reaches, still_says }], prompt, usage, version }   with dry
//   -> 400 { error }                     no decision
//   -> 403 { error, code: 'ai_off' | 'no_credits' }
//   -> 404 { error }                     the decision isn't theirs to see
//   -> 502 { error, code: 'failed' }     Claude couldn't be reached, or sent no answer to use
//
// Everything is read as the person asking. The database holds the decision while one read runs
// (doc_check_claim) and saves what was found only if the decision still says the same
// (docs_checked), so two apps never read it twice and an old read never lands on new words.

import {
  AI_OFF,
  ClaudeFailed,
  claude,
  memberLedger,
  type ClaudeAnswer
} from '../../_shared/claude.ts'
import { isUuid, refusal, reply } from '../../_shared/http.ts'
import type { Call, Job } from '../job.ts'
import { PROMPT, SCHEMA, VERSION } from './prompt.ts'
import { foundIn, pickDocs, questionOf, type Decision, type Doc, type Found } from './read.ts'

const CALL_MS = 45_000
const FAILED = "Whyspace couldn't read this decision against the docs."
// How many of the project's docs are looked at before the closest are picked.
const LOOK_AT = 60

type Claim = {
  state: 'held' | 'busy' | 'fresh' | 'gone'
  said?: string
  title?: string
  why?: string | null
}

async function ask(
  db: Call['db'],
  workspaceId: string,
  decision: Decision,
  docs: Doc[]
): Promise<{ prompt: string; answer: ClaudeAnswer; found: Found[] | null }> {
  const prompt = questionOf(decision, docs)
  const answer = await claude(
    {
      job: 'docs',
      promptVersion: VERSION,
      model: 'reader',
      system: PROMPT,
      prompt,
      schema: SCHEMA,
      effort: 'low',
      maxTokens: 2500,
      deadlineMs: CALL_MS
    },
    // The switch was read a moment ago, with the project.
    { ...memberLedger(db, workspaceId), aiOn: () => Promise.resolve(true) }
  )
  return { prompt, answer, found: answer.stop === 'end' ? foundIn(answer.data, docs) : null }
}

/** The testing page's run: a made-up decision and docs, nothing read from the project or saved. */
async function dryRun(db: Call['db'], workspaceId: string, test: unknown): Promise<Response> {
  const t = test as { decision?: Record<string, unknown>; docs?: unknown } | null
  const title = typeof t?.decision?.title === 'string' ? t.decision.title.trim() : ''
  if (!title || !Array.isArray(t?.docs) || !t.docs.length)
    return reply(400, { error: 'Send a decision and its docs.' })
  const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const decision: Decision = {
    title,
    why: text(t.decision?.why),
    thread: text(t.decision?.thread),
    was: text(t.decision?.was)
  }
  const docs: Doc[] = t.docs.slice(0, 12).map((d, i) => ({
    id: String(i + 1),
    name: text((d as { name?: unknown }).name) ?? `Doc ${i + 1}`,
    body: text((d as { body?: unknown }).body) ?? '',
    thread_id: null,
    updated_at: new Date(Date.now() - i).toISOString()
  }))
  const { prompt, answer, found } = await ask(
    db,
    workspaceId,
    decision,
    pickDocs(docs, null, new Set())
  )
  if (!found) return reply(502, { error: FAILED, code: 'failed' })
  return reply(200, {
    found: found.map((f) => ({
      doc: Number(f.artifact_id),
      reaches: f.reaches,
      still_says: f.still_says
    })),
    prompt,
    usage: answer.usage,
    version: VERSION
  })
}

async function run({ body, db }: Call): Promise<Response> {
  if (body.dry === true) {
    const workspaceId = body.workspace_id
    if (!isUuid(workspaceId)) return reply(400, { error: 'Say which workspace this is.' })
    const ws = await db.from('workspaces').select('id, ai_on').eq('id', workspaceId).maybeSingle()
    if (ws.error) return refusal(ws.error, 'duet docs: reading the workspace')
    if (!ws.data) return reply(404, { error: "That workspace isn't here anymore." })
    if (ws.data.ai_on !== true) return reply(403, { error: AI_OFF, code: 'ai_off' })
    return dryRun(db, workspaceId, body.test)
  }

  const decisionId = body.decision_id
  if (!isUuid(decisionId)) return reply(400, { error: 'Say which decision this is.' })

  // Read as the person asking, so the access rules decide what goes in.
  const decision = await db
    .from('decisions')
    .select(
      'id, project_id, thread_id, projects(archived_at, workspace_id, workspaces(ai_on)), threads(name)'
    )
    .eq('id', decisionId)
    .maybeSingle()
  if (decision.error) return refusal(decision.error, 'duet docs: reading the decision')
  if (!decision.data) return reply(404, { error: "That decision isn't here anymore." })
  const project = decision.data.projects as unknown as {
    archived_at: string | null
    workspace_id: string
    workspaces: { ai_on: boolean } | null
  } | null
  if (!project) return reply(404, { error: "That decision isn't here anymore." })
  if (project.workspaces?.ai_on !== true) return reply(403, { error: AI_OFF, code: 'ai_off' })
  if (project.archived_at) return reply(200, { checked: false, why: 'gone' })

  // Hold it while this read runs, with the words it says now.
  const held = await db.rpc('doc_check_claim', { p_decision_id: decisionId })
  if (held.error) return refusal(held.error, 'duet docs: holding the decision')
  const claim = held.data as Claim
  if (claim.state !== 'held' || !claim.said || !claim.title)
    return reply(200, { checked: false, why: claim.state === 'held' ? 'gone' : claim.state })
  const release = async (): Promise<void> => {
    await db.rpc('doc_check_release', { p_decision_id: decisionId }).then(
      () => undefined,
      () => undefined
    )
  }

  try {
    const projectId = decision.data.project_id as string
    const threadId = (decision.data.thread_id as string | null) ?? null
    const [docs, links, versions] = await Promise.all([
      db
        .from('artifacts')
        .select('id, name, body, thread_id, updated_at')
        .eq('project_id', projectId)
        .not('body', 'is', null)
        .is('url', null)
        .is('file_path', null)
        .is('archived_at', null)
        .order('updated_at', { ascending: false })
        .limit(LOOK_AT),
      db.from('decision_artifacts').select('artifact_id').eq('decision_id', decisionId),
      db
        .from('decision_versions')
        .select('number, title')
        .eq('decision_id', decisionId)
        .order('number', { ascending: false })
        .limit(2)
    ])
    for (const read of [docs, links, versions])
      if (read.error) {
        await release()
        return refusal(read.error, 'duet docs: reading the docs')
      }
    const linked = new Set((links.data ?? []).map((l) => l.artifact_id as string))
    const picked = pickDocs((docs.data ?? []) as Doc[], threadId, linked)
    const thread = (decision.data.threads as unknown as { name: string } | null)?.name ?? null
    const before = (versions.data ?? [])[1]?.title as string | undefined

    let found: Awaited<ReturnType<typeof ask>>['found'] = []
    if (picked.length) {
      const about: Decision = {
        title: claim.title,
        why: claim.why ?? null,
        thread,
        was: before ?? null
      }
      const asked = await ask(db, project.workspace_id, about, picked)
      if (!asked.found) {
        console.error(`duet docs: no answer to use (${asked.answer.stop}).`)
        await release()
        return reply(502, { error: FAILED, code: 'failed' })
      }
      found = asked.found
    }

    const saved = await db.rpc('docs_checked', {
      p_decision_id: decisionId,
      p_said: claim.said,
      p_read: found
    })
    if (saved.error) {
      await release()
      return refusal(saved.error, 'duet docs: saving what was found')
    }
    if (saved.data === null) return reply(200, { checked: false, why: 'changed' })
    return reply(200, {
      checked: true,
      reaches: saved.data,
      out_of_date: found.filter((f) => f.reaches && f.still_says).length
    })
  } catch (e) {
    await release()
    if (e instanceof ClaudeFailed) return reply(502, { error: FAILED, code: 'failed' })
    throw e
  }
}

export const docsJob: Job = { run }
