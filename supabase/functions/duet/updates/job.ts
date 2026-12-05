// Latest updates: the one or two sentences your Duet writes at the top of a project's Home, on what
// changed there since you were last here (app/latest-updates.tsx).
//
//   POST { job: 'updates', project_id, since, dry? }
//     since   when the person was last here, as an ISO time. What changed after it is summed up.
//     dry     true: also sends back what Claude read and what it cost. For testing the prompt.
//
//   -> 200 { text }                     the sentences, plain text
//   -> 200 { text, quiet: true }        nothing changed, so Claude wasn't asked
//   -> 400 { error }                    no project, or no `since` that's a time in the past
//   -> 403 { error, code: 'ai_off' }    the owner turned AI off for the workspace
//   -> 403 { error, code: 'no_credits' } the workspace has used this month's AI credits
//   -> 404 { error }                    the project isn't theirs to see
//   -> 502 { error, code: 'failed' }    Claude couldn't be reached, or wrote nothing usable
//
// The app keeps the sentences for as long as nothing new happens, and writes its own plain sentence
// from the counts when this fails or AI is off. Nothing is saved but the usage.

import { AI_OFF, ClaudeFailed, claude, memberLedger } from '../../_shared/claude.ts'
import { isUuid, refusal, reply } from '../../_shared/http.ts'
import type { Call, Job } from '../job.ts'
import { cleanSummary, isQuiet, linesOf, readChanges, type Changes } from './changes.ts'
import { PROMPT, VERSION } from './prompt.ts'

/** What the card says when nothing changed. The app says the same. */
export const QUIET = 'Nothing new since you were last here.'

// How far back a summary reaches. A first visit, or one after months away, reads the last month.
const FURTHEST_MS = 31 * 86_400_000
// The card waits for these sentences, so a call gets less time than an answer in a chat.
const CALL_MS = 30_000

/** The moment to sum up from: a real time in the past, at most a month back, always in UTC. */
export function sinceOf(value: unknown, now = new Date()): string | null {
  if (typeof value !== 'string' || value.length > 40) return null
  const at = new Date(value)
  if (Number.isNaN(at.getTime()) || at.getTime() > now.getTime() + 60_000) return null
  return new Date(Math.max(at.getTime(), now.getTime() - FURTHEST_MS)).toISOString()
}

/** The words Claude is given: the project, how much changed, then the list. */
export function promptOf(project: string, changes: Changes, lines: string[]): string {
  const shown = lines.length
  const more =
    changes.total > shown ? ` These are the newest ${shown} of ${changes.total} changes.` : ''
  return `[What changed in the project ${project} since they were last here, oldest first.${more}]\n\n${lines.join('\n')}`
}

async function run({ body, db, userId }: Call): Promise<Response> {
  const projectId = body.project_id
  if (!isUuid(projectId)) return reply(400, { error: 'Say which project this is.' })
  const since = sinceOf(body.since)
  if (!since) return reply(400, { error: 'Say when you were last here.' })
  const dry = body.dry === true

  // Read as the person asking, so the access rules decide what is summed up.
  const [me, project] = await Promise.all([
    db.from('profiles').select('id').eq('user_id', userId).maybeSingle(),
    db
      .from('projects')
      .select('id, name, workspace_id, workspaces(ai_on)')
      .eq('id', projectId)
      .maybeSingle()
  ])
  for (const read of [me, project])
    if (read.error) return refusal(read.error, 'duet updates: reading who asks')
  if (!me.data) return reply(401, { error: 'Sign in first.' })
  if (!project.data) return reply(404, { error: "That project isn't here anymore." })
  const workspace = project.data.workspaces as unknown as { ai_on: boolean } | null
  if (workspace?.ai_on !== true) return reply(403, { error: AI_OFF, code: 'ai_off' })

  let changes: Changes
  try {
    changes = await readChanges(db, projectId, since, me.data.id)
  } catch (e) {
    return refusal(e as { code?: string; message?: string }, 'duet updates: reading what changed')
  }
  if (isQuiet(changes)) return reply(200, { text: QUIET, quiet: true })

  const lines = linesOf(changes, me.data.id)
  const prompt = promptOf(project.data.name, changes, lines)
  try {
    const answer = await claude(
      {
        job: 'updates',
        promptVersion: VERSION,
        model: 'writer',
        system: PROMPT,
        prompt,
        maxTokens: 1000,
        deadlineMs: CALL_MS
      },
      // The switch was read a moment ago, with the project.
      { ...memberLedger(db, project.data.workspace_id), aiOn: () => Promise.resolve(true) }
    )
    const text = answer.stop === 'refused' ? '' : cleanSummary(answer.text)
    if (!text) {
      console.error(`duet updates: nothing usable came back (${answer.stop}).`)
      return reply(502, { error: "Your Bobbin couldn't sum this up.", code: 'failed' })
    }
    return reply(200, dry ? { text, prompt, usage: answer.usage, version: VERSION } : { text })
  } catch (e) {
    if (e instanceof ClaudeFailed)
      return reply(502, { error: "Your Bobbin couldn't sum this up.", code: 'failed' })
    throw e
  }
}

export const updates: Job = { run }
