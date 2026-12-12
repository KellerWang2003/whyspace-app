// One clash check, start to finish: read the project, ask Claude, save what it found.
//
// The check also finds a decision that takes an earlier one's place (it answers the same
// question). The database decides what that becomes (clash_judged): the earlier one's next
// version at once when both are the same person's or the earlier one was an open question, and
// otherwise a question to whoever made the new one, "Update Ana's decision?". The next version
// reads as the judge wrote the two together, so a change to one part keeps the rest (Keller,
// Dec 12). An exception someone makes to their own rule is a question to them too, "Add this
// exception to your rule?", and Add it makes the rule's next version say it.
//
// It runs as whoever asked, with their token, so the database's access rules decide what it
// reads. The app asks for a decision made, confirmed or changed in Whyspace, and its clash is
// recorded at once. The connector asks for a decision an AI tool just logged, and its clash is
// held until the tool's person answers (the database decides which, from who's asking).
//
// Everything outside the two reads comes in from the job (index.ts), so the checks in
// check.test.ts can run it against a made-up database and a made-up Claude.

import {
  judge,
  type Ask,
  type FirstRead,
  type Judged,
  type Standing,
  type Subject,
  type Verdict
} from './judge.ts'

type DbError = { code?: string; message?: string }
/** One question to Claude, which gives up after `ms` whether it has an answer or not. */
export type TimedAsk = (question: Parameters<Ask>[0], ms: number) => ReturnType<Ask>
/** Calls one of the clash functions in the database, as the caller. */
export type Rpc = <T>(
  fn: 'clash_read' | 'clash_judged' | 'clash_meanings',
  args: Record<string, unknown>
) => Promise<{ data: T | null; error: DbError | null }>

export type Parts = {
  rpc: Rpc
  // An AI tool asked, through the connector.
  tool: boolean
  // A way to ask Claude that logs what it cost to this workspace, under this check's id.
  asker: (o: { workspaceId: string; run: string }) => TimedAsk
  // Jev's first read, logged the same way (jev.ts). Without it, Haiku reads first, as before.
  first?: (o: { workspaceId: string; run: string }) => FirstRead
  // For Jev's first weeks (RECHECK_UNTIL in index.ts): a way to read a check Jev settled alone
  // again, the way it was read before Jev. Null once that's over.
  recheck?: (o: { workspaceId: string; run: string }) => Recheck | null
  // How long this request's reads have left, all of them together (CHECK_MS at the start).
  timeLeft: () => number
  // True for the error Claude's door throws when the workspace's owner switched AI off.
  isOff: (e: unknown) => boolean
  // What a text means, as numbers in pgvector's writing, or null when it can't be made.
  meaningOf: (text: string) => Promise<string | null>
  // Work that can finish after the answer is sent.
  later: (work: () => Promise<unknown>) => void
  newId: () => string
}

// What clash_read sends back (private.clash_read in the migration).
type Against = Standing & { author_id?: string }
type Read = {
  decision: Subject & { id: string; state: string; author_id?: string; project_id: string }
  words: string
  workspace_id: string
  ai_on: boolean
  standing: number
  needs_meaning: boolean
  candidates: Standing[]
  open: {
    id: string
    against: Against
    note: string
    held: boolean
    answer?: string
    same_words: boolean
    // 'update' when it's the question whether this decision takes the other one's place, and
    // 'exception' when it's the question whether to write it into its person's own rule.
    kind?: 'clash' | 'update' | 'exception'
  } | null
  owed: { id: string; words: string; text: string }[]
  again: string[]
}
type Saved = {
  check_id: string
  outcome: 'clear' | 'clash' | 'update' | 'failed'
  state: 'clear' | 'failed' | 'stale' | 'new' | 'known' | 'answered' | 'folded'
  clash?: {
    id: string
    with: string
    note: string
    held: boolean
    answer?: string
    kind?: 'clash' | 'update' | 'exception'
    // The two as one decision, as the judge wrote them.
    together?: string
  }
  // It became the earlier decision's next version.
  folded?: { id: string; title: string; version: number }
}

/** Reads a check Jev settled alone again, and logs what that found beside it. */
export type Recheck = {
  // Claude, logged apart from the check itself (job clash-recheck), under the same run.
  ask: TimedAsk
  found: (verdict: Verdict) => Promise<void>
}

export type Clash = {
  id: string
  // Why the two clash, in one sentence.
  why: string
  // True while only the person whose decision clashes sees it: their AI tool is asking them.
  held: boolean
  // What they already answered, when they have.
  answer?: string
  // The confirmed decision it goes against.
  with: { id: string; title: string; why?: string; thread?: string; by?: string; on?: string }
  // Both decisions are the same person's.
  same_person: boolean
}

export type Result =
  // It goes against nothing.
  | { check: 'clear' }
  // It goes against a confirmed decision. `fresh` is true the first time this is found.
  | { check: 'clash'; fresh: boolean; clash: Clash }
  // It took an earlier decision's place: it's now that decision's next version, and the decision
  // checked is archived into it. `into` is the earlier decision as it reads now.
  | { check: 'folded'; why: string; into: { id: string; title: string; version: number } }
  // It may take a teammate's decision's place: whoever made it is asked first, "Update Ana's
  // decision?". The ask is held, so only they see it, until they answer.
  | { check: 'update'; fresh: boolean; ask: Clash & { together?: string } }
  // It makes an exception to a rule of its person's own: they're asked first, "Add this exception
  // to your rule?", with the rule as it would read (`together`), held until they answer.
  | { check: 'exception'; fresh: boolean; ask: Clash & { together?: string } }
  // The workspace's owner switched AI off, so nothing was read.
  | { check: 'off' }
  // The check couldn't finish. Nothing is recorded as a clash, and the next save tries again.
  | { check: 'failed' }
  // The database turned the caller away, in its own words (not their decision, too many checks).
  | { check: 'refused'; error: DbError }

const withOf = (c: Against): Clash['with'] => ({
  id: c.id,
  title: c.title,
  ...(c.why && { why: c.why }),
  ...(c.thread && { thread: c.thread }),
  ...(c.by && { by: c.by }),
  ...(c.on && { on: c.on })
})

// How long a check may take. Supabase stops a function's worker 150 seconds after it starts and
// sends it new requests for its first 75, so a request can count on 75 seconds, and one that is
// still reading when its worker stops saves nothing. A check stays well inside that: every read
// of a request is over 55 seconds after it began, and no read takes more than 20. A read that
// runs out makes it a failed check, which is saved, and the next save tries again.
export const CHECK_MS = 55_000
export const READ_MS = 20_000
// With less than this left, a read isn't started.
const LEAST_MS = 2_000

class OutOfTime extends Error {
  constructor() {
    super('The check ran out of time.')
    this.name = 'OutOfTime'
  }
}

/** How long the next read may take, with `left` of the request's time to go. */
export function readTime(left: number): number {
  if (left < LEAST_MS) throw new OutOfTime()
  return Math.min(READ_MS, left)
}

// Hands each read its time. A read that fails once that time is used up was cut off there.
const inTime =
  (ask: TimedAsk, left: () => number): Ask =>
  async (q) => {
    const before = left()
    const ms = readTime(before)
    try {
      return await ask(q, ms)
    } catch (e) {
      throw before - left() >= ms - 100 ? new OutOfTime() : e
    }
  }

// Why Claude gave no answer, for the log and the testing page.
const whyNot = (e: unknown): string =>
  e instanceof OutOfTime ? 'it ran out of time' : 'Claude could not be asked'

// How many decisions that clash with this one are read again when it changes.
const MOST_AGAIN = 3

/**
 * Checks one decision. `again` is off when this check is itself a decision being read again
 * because another one changed, so one change never sets off a chain.
 */
export async function check(decisionId: string, parts: Parts, again = true): Promise<Result> {
  const started = Date.now()
  const first = await parts.rpc<Read>('clash_read', { p_decision_id: decisionId })
  if (first.error || !first.data) return { check: 'refused', error: first.error ?? {} }
  const read = first.data
  if (!read.ai_on) return { check: 'off' }

  // Decisions whose clash was found against this one before it changed are read again too.
  const others =
    again && !parts.tool
      ? read.again.slice(0, MOST_AGAIN).map((id) =>
          check(id, parts, false).catch((e) => {
            console.error('clash: reading a decision again failed', e)
            return null
          })
        )
      : []
  const result = await judgeAndSave(read, parts, started).catch((e): Result => {
    console.error('clash: the check failed', e)
    return { check: 'failed' }
  })
  await Promise.all(others)
  return result
}

async function judgeAndSave(first: Read, parts: Parts, started: number): Promise<Result> {
  let r = first
  const id = r.decision.id
  // An open question isn't a decision yet. It's checked once it's decided.
  if (r.decision.state === 'open') return { check: 'clear' }
  // The clash (or the ask) it already has still stands: both decisions say what they said.
  if (r.open?.same_words) {
    const known: Clash = {
      id: r.open.id,
      why: r.open.note,
      held: r.open.held,
      ...(r.open.answer && { answer: r.open.answer }),
      with: withOf(r.open.against),
      same_person: !!r.decision.author_id && r.open.against.author_id === r.decision.author_id
    }
    return r.open.kind === 'update' || r.open.kind === 'exception'
      ? { check: r.open.kind, fresh: false, ask: known }
      : { check: 'clash', fresh: false, clash: known }
  }

  // Too many confirmed decisions to read whole: pick the closest by meaning. When no meaning
  // can be made, read them all rather than fall back on shared words.
  if (r.needs_meaning) {
    const meaning = await parts.meaningOf(textOf(r.decision))
    const second = await parts.rpc<Read>(
      'clash_read',
      meaning
        ? { p_decision_id: id, p_meaning: meaning }
        : { p_decision_id: id, p_everything: true }
    )
    if (second.error || !second.data) return { check: 'refused', error: second.error ?? {} }
    r = second.data
  }

  const run = parts.newId()
  let judged: Judged
  try {
    judged = await judge(
      r.decision,
      r.candidates,
      inTime(parts.asker({ workspaceId: r.workspace_id, run }), parts.timeLeft),
      parts.first?.({ workspaceId: r.workspace_id, run })
    )
  } catch (e) {
    if (parts.isOff(e)) return { check: 'off' }
    console.error(`clash: ${whyNot(e)}`, e)
    judged = {
      verdict: { outcome: 'failed', reason: whyNot(e) },
      read: r.candidates.length,
      listed: []
    }
  }
  const v = judged.verdict
  if (v.outcome === 'failed') console.error(`clash: the check failed, ${v.reason}`)

  const saved = await parts.rpc<Saved>('clash_judged', {
    p_check_id: run,
    p_decision_id: id,
    p_words: r.words,
    p_outcome: v.outcome,
    p_against_id: v.outcome === 'clash' ? v.against.id : v.outcome === 'update' ? v.of.id : null,
    p_note: v.outcome === 'clash' || v.outcome === 'update' ? v.why : null,
    p_question: v.outcome === 'clash' ? (v.question ?? null) : null,
    p_together: v.outcome === 'clash' || v.outcome === 'update' ? (v.together ?? null) : null,
    p_standing: r.standing,
    p_read: judged.read,
    p_listed: judged.listed.length,
    p_ms: Date.now() - started
  })
  const owed = r.owed
  if (owed.length) parts.later(() => saveMeanings(owed, parts))
  if (saved.error || !saved.data) {
    console.error('clash: saving the check failed', saved.error)
    return { check: 'failed' }
  }

  const s = saved.data
  // Jev settled it alone (it listed nothing for the judge), so for now it's read again as it was
  // before Jev, beside the answer.
  if (judged.jev && !judged.listed.length && v.outcome === 'clear' && s.state === 'clear') {
    const again = parts.recheck?.({ workspaceId: r.workspace_id, run })
    if (again) {
      const was = r
      parts.later(() => recheck(was, again, parts))
    }
  }
  if (v.outcome === 'update' && s.state === 'folded' && s.folded)
    return { check: 'folded', why: v.why, into: s.folded }
  if (
    (v.outcome === 'clash' || v.outcome === 'update') &&
    s.clash &&
    (s.state === 'new' || s.state === 'known')
  ) {
    const other = v.outcome === 'clash' ? v.against : v.of
    const found: Clash = {
      id: s.clash.id,
      why: s.clash.note,
      held: s.clash.held,
      ...(s.clash.answer && { answer: s.clash.answer }),
      with: withOf(other),
      same_person: !!r.decision.author_id && other.author_id === r.decision.author_id
    }
    // An update the database couldn't fold or ask about (the decision was edited since it was
    // logged) is recorded as a clash, and so is an exception it couldn't ask about.
    const kind = s.clash.kind
    return kind === 'update' || kind === 'exception'
      ? {
          check: kind,
          fresh: s.state === 'new',
          ask: { ...found, ...(s.clash.together && { together: s.clash.together }) }
        }
      : { check: 'clash', fresh: s.state === 'new', clash: found }
  }
  // Clear, or a pair its person already answered on these words.
  if (s.state === 'clear' || s.state === 'answered') return { check: 'clear' }
  // It failed, or the decision changed while it was being read: the next save checks again.
  return { check: 'failed' }
}

/** What a recheck found, as its row in the usage log says it: clear, clash:<id>, update:<id> or failed. */
export const foundOf = (v: Verdict): string =>
  v.outcome === 'clash'
    ? `clash:${v.against.id}`
    : v.outcome === 'update'
      ? `update:${v.of.id}`
      : v.outcome

// A check Jev settled alone, read again with Haiku and Sonnet in the time the request has left.
// What that finds is only logged (Keller, Dec 11): nothing is recorded as a clash or a version and
// nobody sees it, so the log shows how often Jev's clear missed something, before it's trusted alone.
async function recheck(r: Read, again: Recheck, parts: Parts): Promise<void> {
  let verdict: Verdict
  try {
    verdict = (await judge(r.decision, r.candidates, inTime(again.ask, parts.timeLeft))).verdict
  } catch (e) {
    verdict = { outcome: 'failed', reason: whyNot(e) }
  }
  await again.found(verdict)
}

const textOf = (d: { title: string; why?: string }): string =>
  d.why ? `${d.title}\n${d.why}` : d.title

// Saves what decisions mean, a few at a time, for the day the project passes 1,000. If the
// meaning can't be made here, nothing is saved and the check reads everything instead.
async function saveMeanings(owed: Read['owed'], parts: Parts): Promise<void> {
  const rows: { id: string; words: string; meaning: string }[] = []
  for (const o of owed) {
    const meaning = await parts.meaningOf(o.text)
    if (!meaning) return
    rows.push({ id: o.id, words: o.words, meaning })
  }
  const { error } = await parts.rpc<number>('clash_meanings', { p_rows: rows })
  if (error) console.error('clash: saving meanings failed', error)
}

// A dry run -----------------------------------------------------------------------------------
// The same two reads on a decision and a list of confirmed ones that the caller sends. It reads
// and writes nothing in the database but what it cost, so the test pairs can run on the real
// models (the testing page, #/test).

export type Dry = {
  workspaceId: string
  decision: Subject
  standing: Standing[]
}

const text = (v: unknown, most: number): string | undefined => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
  return s ? s.slice(0, most) : undefined
}

/** Reads a dry run's body. Null when it isn't one a check could run on. */
export function dryOf(body: Record<string, unknown>, isUuid: (v: unknown) => boolean): Dry | null {
  const d = body.decision as Record<string, unknown> | null
  const title = text(d?.title, 200)
  if (!isUuid(body.workspace_id) || !title || !Array.isArray(body.standing)) return null
  if (body.standing.length > 200) return null
  const standing: Standing[] = []
  for (const [i, raw] of body.standing.entries()) {
    const c = raw as Record<string, unknown> | null
    const t = text(c?.title, 200)
    if (!t) return null
    standing.push({
      id: String(i + 1),
      title: t,
      why: text(c?.why, 2000),
      thread: text(c?.thread, 80),
      on: text(c?.on, 20),
      ...(c?.open === true && { open: true })
    })
  }
  // The decision it replaces on purpose. The caller leaves that one out of the list, as a real
  // check does.
  const r = d?.replaces as Record<string, unknown> | null | undefined
  const replaced = text(r?.title, 200)
  return {
    workspaceId: body.workspace_id as string,
    decision: {
      title,
      why: text(d?.why, 2000),
      thread: text(d?.thread, 80),
      ...(replaced && { replaces: { title: replaced, why: text(r?.why, 2000) } })
    },
    standing
  }
}

export type DryResult =
  | { check: 'off' }
  | {
      check: 'clear' | 'clash' | 'update' | 'failed'
      // Which of the standing decisions it goes against or updates, counted from 1, and why.
      with?: number
      why?: string
      // The short question the card asks over the two decisions (Keller, Dec 9).
      question?: string
      // The two as one decision (Keller, Dec 12): an update's earlier decision with the change
      // made, or a rule with its exception written in.
      together?: string
      // The ones the first read listed, counted from 1.
      listed: number[]
      reason?: string
      // What the judge made of the listed ones before it decided, in its own words.
      basis?: string
      // Jev's first read stood in for Haiku's.
      jev?: boolean
    }

export async function dryRun(
  dry: Dry,
  parts: Pick<Parts, 'asker' | 'first' | 'timeLeft' | 'isOff' | 'newId'>
): Promise<DryResult> {
  try {
    const run = parts.newId()
    const judged = await judge(
      dry.decision,
      dry.standing,
      inTime(parts.asker({ workspaceId: dry.workspaceId, run }), parts.timeLeft),
      parts.first?.({ workspaceId: dry.workspaceId, run })
    )
    const v = judged.verdict
    return {
      check: v.outcome,
      ...(v.outcome === 'clash' && {
        with: Number(v.against.id),
        why: v.why,
        ...(v.question && { question: v.question }),
        ...(v.together && { together: v.together })
      }),
      ...(v.outcome === 'update' && {
        with: Number(v.of.id),
        why: v.why,
        ...(v.together && { together: v.together })
      }),
      ...(v.outcome === 'failed' && { reason: v.reason }),
      listed: judged.listed.map((c) => Number(c.id)),
      ...(judged.basis && { basis: judged.basis }),
      ...(judged.jev && { jev: true })
    }
  } catch (e) {
    if (parts.isOff(e)) return { check: 'off' }
    console.error('clash: the dry run failed', e)
    return { check: 'failed', listed: [], reason: whyNot(e) }
  }
}
