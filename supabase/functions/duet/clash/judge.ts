// The clash check's judging, with nothing in it but the two reads: no database, no network.
// The job (index.ts) hands it a decision, the earlier decisions to read and a way to ask
// Claude, and saves what comes back. Tests hand it a made-up Claude (judge.test.ts).
//
// 0. With Jev (jev.ts), a yes-or-no for each earlier decision comes first: does the new decision
//    go against it (a decided one, which a change of it does too), or answer it (an open
//    question)? When Jev is sure every answer is no, and the new decision names no date, the check
//    ends there; when it's sure of a yes, its list goes to the judge in step 2. When it isn't sure,
//    step 1 runs as it always has. Jev never decides update or clash.
// 1. Haiku reads every earlier decision it's given (decided ones that stand, and open questions),
//    120 at a time, and lists the ones the new decision might be about.
// 2. Sonnet judges the listed ones: it says what question the new decision answers and how it
//    stands with the closest one (its basis), then whether it updates one (answers the same
//    question, so it takes that one's place), clashes with one (goes against what it settled) or
//    neither, and writes why in one sentence, with the short question a clash's card asks. When
//    the two make one decision together it writes that too (Keller, Dec 12): an update's earlier
//    decision with the change made, so a change to one part keeps the rest, or a rule with the
//    exception the new one makes written in.
// A decision with nothing earlier to read costs nothing, and one first read is all most checks need.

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

/** An earlier decision it's read against: a decided one that stands, or an open question. */
export type Standing = {
  id: string
  title: string
  why?: string
  thread?: string
  by?: string
  author_id?: string
  on?: string
  near?: 'thread' | 'linked' | 'rest'
  // Still an open question: the new decision can answer it, never clash with it.
  open?: boolean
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

/**
 * A cheaper first read that can stand in for Haiku's (Jev, jev.ts): the numbers, from 1, of the
 * earlier decisions it lists, likeliest first, or none when it's sure there's nothing to judge.
 * null when it isn't sure, and Haiku reads as before.
 */
export type FirstRead = (subject: Subject, standing: Standing[]) => Promise<number[] | null>

export type Verdict =
  | { outcome: 'clear' }
  // `together`, when the two can both hold: the rule with the exception the new one makes written in.
  | { outcome: 'clash'; against: Standing; why: string; question?: string; together?: string }
  // It answers the same question as an earlier one (or answers an open question), so it takes
  // that one's place. What that becomes is the database's call, from who made each one.
  // `together`: the earlier decision with the change made, keeping what the new one leaves alone.
  | { outcome: 'update'; of: Standing; why: string; together?: string }
  // The check couldn't finish: an answer was cut off, refused or made no sense.
  | { outcome: 'failed'; reason: string }

export type Judged = {
  verdict: Verdict
  // How many earlier decisions it read, and the ones the first read listed.
  read: number
  listed: Standing[]
  // What the judge made of the listed ones before it decided, when it got that far. Nothing
  // saves it: a dry run sends it back, so the testing page can show why a pair came back wrong.
  basis?: string
  // True when Jev's first read stood in for Haiku's.
  jev?: boolean
}

// How many confirmed decisions go in one first read, how many of those run at once, and how
// many the first read can pass on.
const PER_READ = 120
const AT_ONCE = 4
const MOST_PER_READ = 8
const MOST_LISTED = 12

// How hard each read thinks, and where its answer stops. When Claude thinks before it answers,
// the thinking counts toward the stop, so each has far more room than its few words need: a
// read that runs out is a check that failed. Both think lightly, because an AI tool is waiting
// on the answer (the connector gives a check about 25 seconds), and a read that takes more
// than 20 is cut off (READ_MS in check.ts).
//
// At this effort the judge doesn't think first: on the first run of the test pairs every one of
// its answers was 19 to 63 tokens, the answer alone. So its answer opens with its basis
// (VERDICT_SCHEMA), which is where it works out what a confirmed decision covers. If the test
// pairs still say it needs more, 'medium' makes it think before almost every answer, for a few
// seconds more.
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
    'Made: today',
    ...(s.builds_on?.length ? [`Builds on: ${s.builds_on.map(quote).join('; ')}`] : []),
    ...(s.replaces
      ? [
          `Replaces: ${quote(s.replaces.title)}${s.replaces.why ? ` (${quote(s.replaces.why)})` : ''}`
        ]
      : []),
    '</new_decision>'
  ].join('\n')
}

// When an earlier one was made, and whether it's still an open question, so an answer to it reads
// as one. Who made it is left out on purpose.
const madeOf = (c: Standing): string =>
  c.on ? ` (${c.open ? 'asked' : 'decided'} ${quote(c.on)})` : ''

function standingLines(all: Standing[], from: number): string {
  return [
    '<earlier_decisions>',
    ...all.map((c, i) =>
      [
        `${from + i}. ${c.thread ? `[${quote(c.thread)}] ` : ''}${c.open ? 'Open question: ' : ''}${quote(c.title)}${madeOf(c)}`,
        ...(c.why ? [`   Why: ${quote(c.why)}`] : [])
      ].join('\n')
    ),
    '</earlier_decisions>'
  ].join('\n')
}

/** What the first read is asked: the decision, then a numbered run of earlier ones. */
export const listQuestion = (s: Subject, some: Standing[], from: number): string =>
  `${subjectLines(s)}\n\n${standingLines(some, from)}\n\nWhich of these might the new decision be about?`

/** What the judge is asked: the decision, then the listed ones, numbered from 1. */
export const verdictQuestion = (s: Subject, listed: Standing[]): string =>
  `${subjectLines(s)}\n\n${standingLines(listed, 1)}\n\nHow does the new decision relate to these?`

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

// The judge's basis, on one line. Only the testing page shows it, so it stays as written.
const basisOf = (basis: unknown): string =>
  typeof basis === 'string' ? basis.replace(/\s+/g, ' ').trim().slice(0, 600) : ''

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

// The short question a clash's card asks (Keller, Dec 9), tidied like the sentence and ending in a
// question mark. One that runs long or isn't a question is left out: the card shows the why instead.
export function questionOf(question: unknown): string {
  if (typeof question !== 'string') return ''
  const line = question
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["“'‘]+|["”'’]+$/g, '')
    .trim()
  if (!line.endsWith('?') || line.length > 120) return ''
  return line
}

// The decision the two make together (Keller, Dec 12), tidied like a decision's title: one line,
// no quotes around it and no full stop at the end. One longer than a title can be (200 characters)
// is left out, so the database does what it did before and never cuts a title short.
export function togetherOf(together: unknown): string {
  if (typeof together !== 'string') return ''
  const line = together
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["“'‘]+|["”'’]+$/g, '')
    .trim()
    .replace(/(?<!\.)\.$/, '')
    .trim()
  return line.length > 200 ? '' : line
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

// Jev's list, kept to the decisions it was given, without repeats.
function jevNumbers(list: number[], count: number): number[] {
  const seen = new Set<number>()
  for (const n of list) {
    if (Number.isInteger(n) && n >= 1 && n <= count) seen.add(n)
    if (seen.size === MOST_LISTED) break
  }
  return [...seen]
}

/**
 * Checks one decision against the earlier ones it's given, closest first. With `first` (Jev), a
 * first read it's sure of stands in for Haiku's.
 * Throws only what `ask` throws (AI is off, or Claude couldn't be reached).
 */
export async function judge(
  subject: Subject,
  standing: Standing[],
  ask: Ask,
  first?: FirstRead
): Promise<Judged> {
  const read = standing.length
  if (!read) return { verdict: { outcome: 'clear' }, read, listed: [] }

  // 0. Jev, when the job has it. It never stops the check: a read it can't make is Haiku's.
  const sure = first
    ? await first(subject, standing).catch((e) => {
        console.error('clash: Jev’s first read failed', e)
        return null
      })
    : null
  if (sure) {
    const listed = jevNumbers(sure, read).map((n) => standing[n - 1])
    if (!listed.length) return { verdict: { outcome: 'clear' }, read, listed, jev: true }
    return { ...(await verdictOf(subject, listed, read, ask)), jev: true }
  }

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
  return verdictOf(subject, listed, read, ask)
}

// 2. The judge.
async function verdictOf(
  subject: Subject,
  listed: Standing[],
  read: number,
  ask: Ask
): Promise<Judged> {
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
  const said = answer.data as {
    basis?: unknown
    relation?: unknown
    with?: unknown
    why?: unknown
    together?: unknown
    question?: unknown
  } | null
  const relation = said?.relation
  if (relation !== 'update' && relation !== 'clash' && relation !== 'none')
    return { verdict: { outcome: 'failed', reason: 'the judge sent no answer' }, read, listed }
  // A verdict stands without its basis: the basis is there to check the judge, not to decide.
  const basis = basisOf(said?.basis)
  const judged = (verdict: Verdict): Judged => ({ verdict, read, listed, ...(basis && { basis }) })
  if (relation === 'none') return judged({ outcome: 'clear' })
  const one = Number.isInteger(said?.with) ? listed[(said?.with as number) - 1] : undefined
  const why = sentenceOf(said?.why)
  if (!one || !why)
    return judged({
      outcome: 'failed',
      reason: one ? 'the judge gave no reason' : "the judge named a decision it wasn't given"
    })
  const together = togetherOf(said?.together)
  if (relation === 'update')
    return judged({ outcome: 'update', of: one, why, ...(together && { together }) })
  // Nothing clashes with an open question: it hasn't settled anything yet.
  if (one.open) return judged({ outcome: 'clear' })
  const question = questionOf(said?.question)
  return judged({
    outcome: 'clash',
    against: one,
    why,
    ...(question && { question }),
    ...(together && { together })
  })
}
