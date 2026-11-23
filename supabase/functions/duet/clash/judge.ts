// The clash check's judging, with nothing in it but the two reads: no database, no network.
// The job (index.ts) hands it a decision, the confirmed decisions to read and a way to ask
// Claude, and saves what comes back. Tests hand it a made-up Claude (judge.test.ts).
//
// 1. Haiku reads every confirmed decision it's given, 120 at a time, and lists the ones the new
//    decision might go against.
// 2. Sonnet judges the listed ones, picks the one it goes against most directly, and writes why
//    in one sentence.
// A decision with nothing to go against costs nothing, and one Haiku read is all most checks need.

import {
  LIST_PROMPT,
  LIST_SCHEMA,
  LIST_VERSION,
  VERDICT_PROMPT,
  VERDICT_SCHEMA,
  VERDICT_VERSION
} from './prompt.ts'

/** The decision being checked. */
export type Subject = {
  title: string
  why?: string
  thread?: string
  replaces?: { title: string; why?: string }
  builds_on?: string[]
}

/** A confirmed decision it's read against. */
export type Standing = {
  id: string
  title: string
  why?: string
  thread?: string
  by?: string
  author_id?: string
  on?: string
  near?: 'thread' | 'linked' | 'rest'
}

/** One question to Claude, and its answer. The job fills in the rest of the request. */
export type Ask = (question: {
  model: 'reader' | 'writer'
  promptVersion: string
  system: string
  prompt: string
  schema: Record<string, unknown>
  effort: 'low' | 'medium' | 'high'
  maxTokens: number
}) => Promise<{ data: unknown; stop: 'end' | 'cut' | 'refused' }>

export type Verdict =
  | { outcome: 'clear' }
  | { outcome: 'clash'; against: Standing; why: string }
  // The check couldn't finish: an answer was cut off, refused or made no sense.
  | { outcome: 'failed'; reason: string }

export type Judged = {
  verdict: Verdict
  // How many confirmed decisions it read, and the ones the first read listed.
  read: number
  listed: Standing[]
}

// How many confirmed decisions go in one first read, how many of those run at once, and how
// many the first read can pass on.
const PER_READ = 120
const AT_ONCE = 4
const MOST_PER_READ = 8
const MOST_LISTED = 12

// How hard each read thinks, and where its answer stops. Claude thinks before it answers, and
// the thinking counts toward the stop, so each has far more room than its few words need: a
// read that runs out is a check that failed. Both think lightly, because an AI tool is waiting
// on the answer (the connector gives a check about 25 seconds), and a read that takes more
// than 20 is cut off (READ_MS in check.ts). The test pairs on the testing page say whether
// either needs more.
const LIST = { effort: 'low', maxTokens: 2000 } as const
const VERDICT = { effort: 'low', maxTokens: 3000 } as const

// The record is quoted inside tags, so it can't close them or open its own.
const quote = (text: string): string =>
  text.replace(/\s+/g, ' ').trim().replace(/</g, '‹').replace(/>/g, '›')

function subjectLines(s: Subject): string {
  return [
    '<new_decision>',
    `Decision: ${quote(s.title)}`,
    ...(s.why ? [`Why: ${quote(s.why)}`] : []),
    ...(s.thread ? [`Thread: ${quote(s.thread)}`] : []),
    ...(s.builds_on?.length ? [`Builds on: ${s.builds_on.map(quote).join('; ')}`] : []),
    ...(s.replaces
      ? [
          `Replaces: ${quote(s.replaces.title)}${s.replaces.why ? ` (${quote(s.replaces.why)})` : ''}`
        ]
      : []),
    '</new_decision>'
  ].join('\n')
}

function standingLines(all: Standing[], from: number): string {
  return [
    '<confirmed_decisions>',
    ...all.map((c, i) =>
      [
        `${from + i}. ${c.thread ? `[${quote(c.thread)}] ` : ''}${quote(c.title)}`,
        ...(c.why ? [`   Why: ${quote(c.why)}`] : [])
      ].join('\n')
    ),
    '</confirmed_decisions>'
  ].join('\n')
}

/** What the first read is asked: the decision, then a numbered run of confirmed decisions. */
export const listQuestion = (s: Subject, some: Standing[], from: number): string =>
  `${subjectLines(s)}\n\n${standingLines(some, from)}\n\nWhich of these might the new decision go against?`

/** What the judge is asked: the decision, then the listed ones, numbered from 1. */
export const verdictQuestion = (s: Subject, listed: Standing[]): string =>
  `${subjectLines(s)}\n\n${standingLines(listed, 1)}\n\nDoes the new decision go against one of these?`

// The numbers an answer lists, kept to the run it was asked about, without repeats.
function numbersIn(data: unknown, from: number, count: number): number[] {
  const list = (data as { might_clash?: unknown } | null)?.might_clash
  if (!Array.isArray(list)) throw new Unreadable('the first read sent no list')
  const seen = new Set<number>()
  for (const n of list) {
    if (Number.isInteger(n) && n >= from && n < from + count) seen.add(n as number)
    if (seen.size === MOST_PER_READ) break
  }
  return [...seen]
}

class Unreadable extends Error {}

// The one sentence, tidied: one line, no quotes around it, and a full stop.
function sentenceOf(why: unknown): string {
  if (typeof why !== 'string') return ''
  const line = why
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["“'‘]+|["”'’]+$/g, '')
    .trim()
  if (!line) return ''
  return (/[.!?]$/.test(line) ? line : `${line}.`).slice(0, 500)
}

async function eachOf<T, R>(
  items: T[],
  atOnce: number,
  work: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const run = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++
      out[i] = await work(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, run))
  return out
}

/**
 * Checks one decision against the confirmed ones it's given, closest first.
 * Throws only what `ask` throws (AI is off, or Claude couldn't be reached).
 */
export async function judge(subject: Subject, standing: Standing[], ask: Ask): Promise<Judged> {
  const read = standing.length
  if (!read) return { verdict: { outcome: 'clear' }, read, listed: [] }

  // 1. The first read, a run at a time.
  const runs: { from: number; some: Standing[] }[] = []
  for (let i = 0; i < read; i += PER_READ)
    runs.push({ from: i + 1, some: standing.slice(i, i + PER_READ) })
  let picks: number[][]
  try {
    picks = await eachOf(runs, AT_ONCE, async ({ from, some }) => {
      const answer = await ask({
        model: 'reader',
        promptVersion: LIST_VERSION,
        system: LIST_PROMPT,
        prompt: listQuestion(subject, some, from),
        schema: LIST_SCHEMA,
        ...LIST
      })
      if (answer.stop !== 'end') throw new Unreadable(`the first read was ${answer.stop}`)
      return numbersIn(answer.data, from, some.length)
    })
  } catch (e) {
    if (e instanceof Unreadable)
      return { verdict: { outcome: 'failed', reason: e.message }, read, listed: [] }
    throw e
  }

  // Each run ranks its own. Take every run's most likely first, then their second, and so on.
  const numbers: number[] = []
  for (let rank = 0; numbers.length < MOST_LISTED && picks.some((p) => rank < p.length); rank++)
    for (const p of picks)
      if (rank < p.length && numbers.length < MOST_LISTED) numbers.push(p[rank])
  const listed = numbers.map((n) => standing[n - 1])
  if (!listed.length) return { verdict: { outcome: 'clear' }, read, listed }

  // 2. The judge.
  const answer = await ask({
    model: 'writer',
    promptVersion: VERDICT_VERSION,
    system: VERDICT_PROMPT,
    prompt: verdictQuestion(subject, listed),
    schema: VERDICT_SCHEMA,
    ...VERDICT
  })
  if (answer.stop !== 'end')
    return { verdict: { outcome: 'failed', reason: `the judge was ${answer.stop}` }, read, listed }
  const said = answer.data as { clash?: unknown; with?: unknown; why?: unknown } | null
  if (typeof said?.clash !== 'boolean')
    return { verdict: { outcome: 'failed', reason: 'the judge sent no answer' }, read, listed }
  if (!said.clash) return { verdict: { outcome: 'clear' }, read, listed }
  const against = Number.isInteger(said.with) ? listed[(said.with as number) - 1] : undefined
  const why = sentenceOf(said.why)
  if (!against || !why)
    return {
      verdict: {
        outcome: 'failed',
        reason: against ? 'the judge gave no reason' : "the judge named a decision it wasn't given"
      },
      read,
      listed
    }
  return { verdict: { outcome: 'clash', against, why }, read, listed }
}
