// The only place Whyspace calls Jev, TypeSafe's decision model (https://typesafe.ai).
//
// Jev answers questions about what it's given, yes or no or one of a few kinds, with how sure it
// is. It writes no text, answers in about a tenth of a second, and costs a small fraction of what
// Claude does. Bobbin uses it as a first read where the answer is a choice: whether a new decision
// might go against a decided one (clash/jev.ts), whether a message settles something (log/jev.ts).
// When Jev is sure, its answer stands in for Haiku's first read. When it isn't, Claude reads as
// before. Claude still writes everything people read.
//
// The key is the Edge Function secret TYPESAFE_API_KEY. It is read here and nowhere else, and it
// never leaves this server. Without it Jev is off and every job reads with Claude alone, as before.
// Jev goes by the workspace's AI switch and credits like Claude (credits.ts), and every call is
// logged to ai_usage at its real price: Jev charges for what it reads and nothing for its answers.
//
// This file has no imports from npm, so the checks run it with Node (jev.test.ts).

import type { Ledger, Outcome } from './claude.ts'
import { spends } from './credits.ts'

/** The model, pinned: the jobs' cut-offs for "sure" were tuned on this version. */
export const JEV_MODEL = 'jev-1.14.0'

// US dollars for a million tokens read. Its answers are free.
const PRICE_IN = 0.042
const URL = 'https://api.typesafe.ai/v1/systemone'
// Jev usually answers in about a tenth of a second. Past this, the job reads with Claude instead.
const WAIT_MS = 3_000

/** One question: yes or no (noul), or one of a few kinds (choice), each kind with what it means. */
export type JevQuestion =
  | { type: 'noul'; instructions: string; criteria?: { true: string; false: string } }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }

/** An answer: the chance of yes, or the kind it picked and how sure it is of it. */
export type JevAnswer =
  | { type: 'noul'; noul: number }
  | { type: 'choice'; choice: string; confidence: number; probabilities?: Record<string, number> }

export interface JevRequest {
  /** Which AI job this is, like `clash`. It names the row in the usage log, as for Claude. */
  job: string
  /** The job's version of its Jev questions, like `jev-clash-3`. */
  promptVersion: string
  /** What Jev reads: plain data, never instructions. */
  state: Record<string, unknown>
  /** The questions, by name. Each answer comes back under its question's name. */
  questions: Record<string, JevQuestion>
  /** Groups the calls of one piece of work in the usage log. */
  run?: string | null
}

export interface JevAnswers {
  answers: Record<string, JevAnswer | undefined>
  /** The row in the usage log, or null when it couldn't be logged. */
  usageId: string | null
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>

/** The chance a yes-or-no answer is yes, from 0 to 1. A missing or odd answer counts as no. */
export function yesOf(answer: JevAnswer | undefined): number {
  return answer?.type === 'noul' && Number.isFinite(answer.noul)
    ? Math.min(1, Math.max(0, answer.noul))
    : 0
}

/** The kind a pick-one answer chose and how sure Jev is of it. A missing or odd answer is no pick. */
export function pickOf(answer: JevAnswer | undefined): { choice: string | null; sure: number } {
  return answer?.type === 'choice' && typeof answer.choice === 'string'
    ? {
        choice: answer.choice,
        sure: Number.isFinite(answer.confidence) ? Math.min(1, Math.max(0, answer.confidence)) : 0
      }
    : { choice: null, sure: 0 }
}

function keyOf(): string | null {
  const env = (globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno
    ?.env
  return env?.get('TYPESAFE_API_KEY')?.trim() || null
}

/**
 * Asks Jev. Answers null when Jev is off (no key), when the workspace's AI is off or its credits
 * don't let the job spend, or when Jev didn't answer whole and in time: the job then reads with
 * Claude, which turns it away the same way as before. Never throws.
 */
export async function jev(
  request: JevRequest,
  ledger: Ledger,
  fetcher: Fetch = fetch,
  key: string | null = keyOf()
): Promise<JevAnswers | null> {
  if (!key) return null
  try {
    if (!(await ledger.aiOn())) return null
    if (spends(await ledger.room(), request.job) !== 'yes') return null
  } catch {
    // The switch or the credits couldn't be read: Claude's own read of them says what happens.
    return null
  }

  let tokens = 0
  let answers: JevAnswers['answers'] | null = null
  let outcome: Outcome = 'failed'
  try {
    const res = await fetcher(URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: JEV_MODEL,
        state: request.state,
        questions: request.questions
      }),
      signal: AbortSignal.timeout(WAIT_MS)
    })
    const body = (await res.json().catch(() => null)) as {
      answers?: unknown
      usage?: { input_tokens?: unknown }
    } | null
    const read = body?.usage?.input_tokens
    tokens = Number.isInteger(read) && (read as number) > 0 ? (read as number) : 0
    const named = Object.keys(request.questions)
    if (
      res.ok &&
      body?.answers &&
      typeof body.answers === 'object' &&
      named.every((n) => n in (body.answers as object))
    ) {
      answers = body.answers as JevAnswers['answers']
      outcome = 'end'
    } else {
      // The reason goes to the log, never to the person, and never the request's own words.
      console.error(`jev: ${request.job} failed`, res.status)
    }
  } catch (e) {
    console.error(`jev: ${request.job} failed`, e instanceof Error ? e.name : '')
  }
  const usageId = await ledger.log({
    model: JEV_MODEL,
    input: tokens,
    cacheWrite: 0,
    cacheRead: 0,
    output: 0,
    requests: 1,
    costUsd: Math.round(tokens * PRICE_IN) / 1e6,
    job: request.job,
    promptVersion: request.promptVersion,
    outcome,
    run: request.run ?? null
  })
  return answers ? { answers, usageId } : null
}
