// A short question for a clash found before clashes had one (Keller, Dec 9 2026: "Let's apply it
// everywhere"). The app asks once when it shows an open clash with no question:
// POST { job: 'clash', question_for: <clash id> }.
//
//   -> { question: '...' }   written and saved on the clash
//   -> { question: null }    nothing to write: it has one, it's settled, or the caller can't see it
//   -> { off: true }         the workspace's owner switched AI off
//
// It reads and saves as the caller, so the access rules decide which clash it reaches.

import type { Ask } from './judge.ts'
import { questionOf } from './judge.ts'
import { QUESTION_SCHEMA, QUESTION_SYSTEM, QUESTION_VERSION } from './prompt.ts'

type Side = { title: string; why?: string | null }
export type QuestionRead = {
  clash_id: string
  workspace_id: string
  ai_on: boolean
  note: string
  new: Side
  earlier: Side
}

type DbError = { code?: string; message?: string }
export type QuestionParts = {
  read: (clashId: string) => Promise<{ data: QuestionRead | null; error: DbError | null }>
  save: (clashId: string, question: string) => Promise<{ error: DbError | null }>
  asker: (workspaceId: string) => Ask
  isOff: (e: unknown) => boolean
}

const side = (tag: string, s: Side): string =>
  `<${tag}>\n${s.title}${s.why ? `\nWhy: ${s.why}` : ''}\n</${tag}>`

export function questionPrompt(r: QuestionRead): string {
  return [
    side('new_decision', r.new),
    side('earlier_decision', r.earlier),
    `<why_they_clash>\n${r.note}\n</why_they_clash>`
  ].join('\n\n')
}

export async function writeQuestion(
  clashId: string,
  parts: QuestionParts
): Promise<{ question: string | null } | { off: true }> {
  const { data: read, error } = await parts.read(clashId)
  if (error) throw new Error(error.message ?? 'clash_question_read failed')
  if (!read) return { question: null }
  if (!read.ai_on) return { off: true }
  let said: unknown
  try {
    const answer = await parts.asker(read.workspace_id)({
      model: 'writer',
      promptVersion: QUESTION_VERSION,
      system: QUESTION_SYSTEM,
      prompt: questionPrompt(read),
      schema: QUESTION_SCHEMA,
      effort: 'low',
      maxTokens: 200
    })
    said = answer.stop === 'end' ? answer.data : null
  } catch (e) {
    if (parts.isOff(e)) return { off: true }
    throw e
  }
  const question = questionOf((said as { question?: unknown } | null)?.question)
  if (!question) return { question: null }
  const saved = await parts.save(clashId, question)
  if (saved.error) throw new Error(saved.error.message ?? 'clash_question_saved failed')
  return { question }
}
