// Update with Bobbin: a doc Whyspace found out of date (docs/job.ts) opens with a card that says what
// it still says, and its one action asks this job. Claude changes only what the decisions make
// wrong, as edits placed in the doc's own text, and the doc is saved as its next version in the
// name of the person who asked, through Bobbin (doc_fixed). The app's toast can undo it.
//
//   POST { job: 'fix-doc', artifact_id }
//   POST { job: 'fix-doc', dry: true, workspace_id, test: { name, body, decisions: [{ title, why?, was?, still_says }] } }
//     dry   for the testing page: updates the made-up doc, saves nothing, and sends back the new
//           text, the edits, what Claude read and what it cost.
//
//   -> 200 { fixed: true, number, before }   saved as version `number`; `before` is the one it changed
//   -> 200 { fixed: false, why: 'fresh' }    nothing in it is out of date anymore
//   -> 200 { text, edits, prompt, usage, version }   with dry
//   -> 400 { error }                     no doc, or one that isn't kept in Whyspace
//   -> 403 { error, code: 'ai_off' | 'no_credits' }
//   -> 404 { error }                     the doc isn't theirs to see
//   -> 409 { error, code: 'archived' }   the doc or its project is archived
//   -> 409 { error, code: 'edited' }     someone saved a newer version while Bobbin worked
//   -> 413 { error, code: 'too_long' }   the doc is too long for Bobbin to update
//   -> 502 { error, code: 'failed' }     Claude couldn't be reached, or its edits didn't fit the doc

import { AI_OFF, ClaudeFailed, claude, memberLedger } from '../../_shared/claude.ts'
import { isUuid, refusal, reply } from '../../_shared/http.ts'
import type { Call, Job } from '../job.ts'
import {
  MOST_CHARS,
  applyEdits,
  editsIn,
  fixQuestion,
  noteOf,
  type Behind,
  type Edit
} from './edits.ts'
import { PROMPT, SCHEMA, VERSION } from './prompt.ts'

const CALL_MS = 60_000
const FAILED = "Bobbin couldn't update this doc. Try again, or edit it yourself."
const TOO_LONG = 'This doc is too long for Bobbin to update. Edit it yourself.'

async function ask(
  db: Call['db'],
  workspaceId: string,
  doc: { name: string; body: string },
  behind: Behind[]
): Promise<{ prompt: string; edits: Edit[] | null; text: string | null; usage: unknown }> {
  const prompt = fixQuestion(doc.name, doc.body, behind, crypto.randomUUID().slice(0, 8))
  const answer = await claude(
    {
      job: 'fix-doc',
      promptVersion: VERSION,
      model: 'writer',
      system: PROMPT,
      prompt,
      schema: SCHEMA,
      effort: 'low',
      maxTokens: 6000,
      deadlineMs: CALL_MS
    },
    // The switch was read a moment ago.
    { ...memberLedger(db, workspaceId), aiOn: () => Promise.resolve(true) }
  )
  const edits = answer.stop === 'end' ? editsIn(answer.data) : null
  const text = edits && edits.length ? applyEdits(doc.body, edits) : null
  return { prompt, edits, text, usage: answer.usage }
}

/** The testing page's run: a made-up doc and decisions, nothing read or saved. */
async function dryRun(db: Call['db'], workspaceId: string, test: unknown): Promise<Response> {
  const t = test as { name?: unknown; body?: unknown; decisions?: unknown } | null
  const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const body = typeof t?.body === 'string' ? t.body : ''
  if (!body.trim() || !Array.isArray(t?.decisions) || !t.decisions.length)
    return reply(400, { error: 'Send a doc and the decisions it fell behind.' })
  const behind: Behind[] = t.decisions.slice(0, 8).map((d, i) => {
    const o = d as Record<string, unknown>
    return {
      id: String(i + 1),
      title: text(o.title) ?? '',
      why: text(o.why),
      was: text(o.was),
      still_says: text(o.still_says) ?? 'Still says the old thing'
    }
  })
  const out = await ask(db, workspaceId, { name: text(t.name) ?? 'Doc', body }, behind)
  return reply(200, {
    text: out.text,
    edits: out.edits ?? [],
    prompt: out.prompt,
    usage: out.usage,
    version: VERSION
  })
}

async function run({ body, db }: Call): Promise<Response> {
  if (body.dry === true) {
    const workspaceId = body.workspace_id
    if (!isUuid(workspaceId)) return reply(400, { error: 'Say which workspace this is.' })
    const ws = await db.from('workspaces').select('id, ai_on').eq('id', workspaceId).maybeSingle()
    if (ws.error) return refusal(ws.error, 'duet fix-doc: reading the workspace')
    if (!ws.data) return reply(404, { error: "That workspace isn't here anymore." })
    if (ws.data.ai_on !== true) return reply(403, { error: AI_OFF, code: 'ai_off' })
    return dryRun(db, workspaceId, body.test)
  }

  const artifactId = body.artifact_id
  if (!isUuid(artifactId)) return reply(400, { error: 'Say which doc this is.' })

  // Read as the person asking, so the access rules decide what goes in.
  const [doc, versions, links] = await Promise.all([
    db
      .from('artifacts')
      .select(
        'id, name, body, url, file_path, archived_at, projects(archived_at, workspace_id, workspaces(ai_on))'
      )
      .eq('id', artifactId)
      .maybeSingle(),
    db
      .from('artifact_versions')
      .select('number')
      .eq('artifact_id', artifactId)
      .order('number', { ascending: false })
      .limit(1),
    db
      .from('decision_artifacts')
      .select('decision_id, out_of_date, decisions(title, why, state, withdrawn_at)')
      .eq('artifact_id', artifactId)
      .not('out_of_date', 'is', null)
  ])
  for (const read of [doc, versions, links])
    if (read.error) return refusal(read.error, 'duet fix-doc: reading the doc')
  if (!doc.data) return reply(404, { error: "That doc isn't here anymore." })
  const project = doc.data.projects as unknown as {
    archived_at: string | null
    workspace_id: string
    workspaces: { ai_on: boolean } | null
  } | null
  if (!project) return reply(404, { error: "That doc isn't here anymore." })
  if (project.workspaces?.ai_on !== true) return reply(403, { error: AI_OFF, code: 'ai_off' })
  if (doc.data.body === null || doc.data.url || doc.data.file_path)
    return reply(400, { error: 'Only a doc kept in Whyspace can be updated here.' })
  if (doc.data.archived_at || project.archived_at)
    return reply(409, { error: 'This doc is archived.', code: 'archived' })
  const text = doc.data.body as string
  if (text.length > MOST_CHARS) return reply(413, { error: TOO_LONG, code: 'too_long' })

  type Link = {
    decision_id: string
    out_of_date: string
    decisions: {
      title: string
      why: string | null
      state: string
      withdrawn_at: string | null
    } | null
  }
  const standing = ((links.data ?? []) as unknown as Link[]).filter(
    (l) => l.decisions && l.decisions.state === 'confirmed' && !l.decisions.withdrawn_at
  )
  if (!standing.length) return reply(200, { fixed: false, why: 'fresh' })

  // What each decision said before its newest version, so Claude knows what changed.
  const before = await db
    .from('decision_versions')
    .select('decision_id, number, title')
    .in(
      'decision_id',
      standing.map((l) => l.decision_id)
    )
    .order('number', { ascending: false })
  if (before.error) return refusal(before.error, 'duet fix-doc: reading the decisions')
  const wasOf = (id: string): string | null =>
    ((before.data ?? []).filter((v) => v.decision_id === id)[1]?.title as string | undefined) ??
    null
  const behind: Behind[] = standing.map((l) => ({
    id: l.decision_id,
    title: l.decisions!.title,
    why: l.decisions!.why,
    was: wasOf(l.decision_id),
    still_says: l.out_of_date
  }))

  try {
    const out = await ask(
      db,
      project.workspace_id,
      { name: doc.data.name as string, body: text },
      behind
    )
    if (!out.text || out.text === text) {
      console.error(`duet fix-doc: edits that don't fit (${out.edits?.length ?? 'no'} edits).`)
      return reply(502, { error: FAILED, code: 'failed' })
    }
    const basedOn = (versions.data ?? [])[0]?.number ?? 0
    const saved = await db.rpc('doc_fixed', {
      p_artifact_id: artifactId,
      p_based_on: basedOn,
      p_body: out.text,
      p_note: noteOf(behind),
      p_decisions: behind.map((b) => b.id)
    })
    if (saved.error) return refusal(saved.error, 'duet fix-doc: saving the doc')
    if (saved.data === null)
      return reply(409, {
        error: 'Someone saved a newer version while Bobbin worked. Look again, then try again.',
        code: 'edited'
      })
    return reply(200, { fixed: true, number: saved.data, before: basedOn })
  } catch (e) {
    if (e instanceof ClaudeFailed) return reply(502, { error: FAILED, code: 'failed' })
    throw e
  }
}

export const fixDocJob: Job = { run }
