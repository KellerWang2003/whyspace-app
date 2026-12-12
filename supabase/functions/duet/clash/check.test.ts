// Checks for one clash check, start to finish, with a made-up database and a made-up Claude.
// Run them with Node:  node --test "supabase/functions/duet/clash/*.test.ts"
// The database's own part (what it reads, who sees a clash, the four answers) is checked in
// supabase/tests/whyspace_judges_clashes_check.sql.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  check,
  CHECK_MS,
  dryOf,
  dryRun,
  foundOf,
  READ_MS,
  readTime,
  type Parts,
  type Recheck
} from './check.ts'
import type { Ask, Verdict } from './judge.ts'

const WORKSPACE = '11111111-1111-4111-8111-111111111111'
const blue = {
  id: 'blue',
  title: 'Change the brand color from red to blue',
  why: "Cats can't see red.",
  thread: 'Brand',
  by: 'Trevor Lee',
  author_id: 'trevor',
  on: '2026-11-02',
  near: 'rest'
}
const austin = {
  id: 'austin',
  title: 'Launch in Austin first',
  thread: 'Marketing',
  near: 'thread'
}

const reading = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  decision: {
    id: 'teal',
    title: 'Use teal for the end card',
    why: 'Teal pops.',
    state: 'inferred',
    thread: 'Marketing',
    author_id: 'keller',
    project_id: 'whiskr'
  },
  words: 'w1',
  workspace_id: WORKSPACE,
  ai_on: true,
  standing: 2,
  needs_meaning: false,
  candidates: [austin, blue],
  open: null,
  owed: [],
  again: [],
  ...over
})

type Call = { fn: string; args: Record<string, unknown> }
// A made-up database and Claude. `reads` answers clash_read by decision id (a list is used up
// one read at a time), `saved` answers clash_judged, and `claude` answers each question in order.
// `left` is how much of the request's time each read finds, in order (the last one stays).
function world(o: {
  reads: Record<string, unknown | unknown[]>
  saved?: (args: Record<string, unknown>) => unknown
  claude?: unknown[]
  off?: boolean
  down?: boolean
  meaning?: string | null
  tool?: boolean
  left?: number[]
}): {
  parts: Parts
  calls: Call[]
  asked: Parameters<Ask>[0][]
  times: number[]
  runs: string[]
  later: Promise<unknown>[]
} {
  const calls: Call[] = []
  const asked: Parameters<Ask>[0][] = []
  const times: number[] = []
  const runs: string[] = []
  const later: Promise<unknown>[] = []
  const answers = [...(o.claude ?? [])]
  const left = [...(o.left ?? [CHECK_MS])]
  let ids = 0
  class Off extends Error {}
  const parts: Parts = {
    tool: !!o.tool,
    rpc: async (fn, args) => {
      calls.push({ fn, args })
      if (fn === 'clash_read') {
        const entry = o.reads[args.p_decision_id as string]
        const data = Array.isArray(entry) ? entry.shift() : entry
        if (!data)
          return {
            data: null,
            error: { code: 'P0002', message: "That decision isn't in your projects." }
          }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return { data: data as any, error: null }
      }
      if (fn === 'clash_judged') {
        const data = o.saved
          ? o.saved(args)
          : { check_id: args.p_check_id, outcome: args.p_outcome, state: args.p_outcome }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return data ? { data: data as any, error: null } : { data: null, error: { message: 'no' } }
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { data: (args.p_rows as unknown[]).length as any, error: null }
    },
    asker: ({ workspaceId, run }) => {
      assert.equal(workspaceId, WORKSPACE)
      runs.push(run)
      return async (q, ms) => {
        if (o.off) throw new Off()
        if (o.down) throw new Error('Claude is down')
        asked.push(q)
        times.push(ms)
        return { data: answers.shift(), stop: 'end' }
      }
    },
    timeLeft: () => (left.length > 1 ? (left.shift() as number) : left[0]),
    isOff: (e) => e instanceof Off,
    meaningOf: async () => (o.meaning === undefined ? '[0.1,0.2]' : o.meaning),
    later: (work) => void later.push(work()),
    newId: () => `run-${++ids}`
  }
  return { parts, calls, asked, times, runs, later }
}
const savedCalls = (calls: Call[]): Call[] => calls.filter((c) => c.fn === 'clash_judged')
const isUuid = (v: unknown): boolean => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v)

test("a decision the caller can't check is refused in the database's own words", async () => {
  const { parts, asked } = world({ reads: {} })
  const out = await check('nope', parts)
  assert.deepEqual(out, {
    check: 'refused',
    error: { code: 'P0002', message: "That decision isn't in your projects." }
  })
  assert.equal(asked.length, 0)
})

test('with AI off for the workspace, nothing is read by Claude and nothing is saved', async () => {
  const { parts, calls, asked } = world({ reads: { teal: reading({ ai_on: false }) } })
  assert.deepEqual(await check('teal', parts), { check: 'off' })
  assert.equal(asked.length, 0)
  assert.equal(savedCalls(calls).length, 0)
})

test("an open question isn't checked", async () => {
  const r = reading()
  ;(r.decision as Record<string, unknown>).state = 'open'
  const { parts, calls, asked } = world({ reads: { teal: r } })
  assert.deepEqual(await check('teal', parts), { check: 'clear' })
  assert.equal(asked.length + savedCalls(calls).length, 0)
})

test('a clash it already has, on the same words, comes back without asking Claude again', async () => {
  const open = {
    id: 'x1',
    against: blue,
    note: 'The end card would be teal, but the brand color changed to blue.',
    held: true,
    same_words: true
  }
  const { parts, calls, asked } = world({ reads: { teal: reading({ open }) } })
  assert.deepEqual(await check('teal', parts), {
    check: 'clash',
    fresh: false,
    clash: {
      id: 'x1',
      why: 'The end card would be teal, but the brand color changed to blue.',
      held: true,
      with: {
        id: 'blue',
        title: 'Change the brand color from red to blue',
        why: "Cats can't see red.",
        thread: 'Brand',
        by: 'Trevor Lee',
        on: '2026-11-02'
      },
      same_person: false
    }
  })
  assert.equal(asked.length + savedCalls(calls).length, 0)
})

test('a clear check is saved with what it read', async () => {
  const { parts, calls, runs } = world({
    reads: { teal: reading() },
    claude: [{ might_clash: [] }]
  })
  assert.deepEqual(await check('teal', parts), { check: 'clear' })
  const [saved] = savedCalls(calls)
  assert.equal(saved.args.p_check_id, runs[0])
  assert.equal(saved.args.p_decision_id, 'teal')
  assert.equal(saved.args.p_words, 'w1')
  assert.equal(saved.args.p_outcome, 'clear')
  assert.equal(saved.args.p_against_id, null)
  assert.equal(saved.args.p_standing, 2)
  assert.equal(saved.args.p_read, 2)
  assert.equal(saved.args.p_listed, 0)
  assert.equal(typeof saved.args.p_ms, 'number')
})

test('a new clash is saved under the check that found it, and comes back with both sides', async () => {
  const { parts, calls, runs } = world({
    reads: { teal: reading() },
    claude: [
      { might_clash: [2] },
      {
        relation: 'clash',
        with: 1,
        why: 'The end card would be teal, but the brand color changed to blue.'
      }
    ],
    saved: (args) => ({
      check_id: args.p_check_id,
      outcome: 'clash',
      state: 'new',
      clash: { id: 'x9', with: 'blue', note: args.p_note, held: false }
    })
  })
  const out = await check('teal', parts)
  assert.deepEqual(out, {
    check: 'clash',
    fresh: true,
    clash: {
      id: 'x9',
      why: 'The end card would be teal, but the brand color changed to blue.',
      held: false,
      with: {
        id: 'blue',
        title: 'Change the brand color from red to blue',
        why: "Cats can't see red.",
        thread: 'Brand',
        by: 'Trevor Lee',
        on: '2026-11-02'
      },
      same_person: false
    }
  })
  const [saved] = savedCalls(calls)
  assert.equal(saved.args.p_check_id, runs[0])
  assert.equal(saved.args.p_outcome, 'clash')
  assert.equal(saved.args.p_against_id, 'blue')
  assert.equal(saved.args.p_listed, 1)
})

test('an update of your own decision comes back folded into it, as its next version', async () => {
  const mine = { ...blue, author_id: 'keller' }
  const { parts, calls } = world({
    reads: { teal: reading({ candidates: [mine] }) },
    claude: [
      { might_clash: [1] },
      { relation: 'update', with: 1, why: 'The end card is teal instead of blue.' }
    ],
    saved: (args) => ({
      check_id: args.p_check_id,
      outcome: 'update',
      state: 'folded',
      folded: { id: 'blue', title: 'Use teal for the end card', version: 2 }
    })
  })
  assert.deepEqual(await check('teal', parts), {
    check: 'folded',
    why: 'The end card is teal instead of blue.',
    into: { id: 'blue', title: 'Use teal for the end card', version: 2 }
  })
  const [saved] = savedCalls(calls)
  assert.equal(saved.args.p_outcome, 'update')
  assert.equal(saved.args.p_against_id, 'blue')
  assert.equal(saved.args.p_note, 'The end card is teal instead of blue.')
})

test("an update of a teammate's decision comes back as the question to whoever made it", async () => {
  const { parts } = world({
    reads: { teal: reading() },
    claude: [
      { might_clash: [2] },
      { relation: 'update', with: 1, why: 'The end card is teal instead of blue.' }
    ],
    saved: (args) => ({
      check_id: args.p_check_id,
      outcome: 'update',
      state: 'new',
      clash: { id: 'u1', with: 'blue', note: args.p_note, held: true, kind: 'update' }
    })
  })
  const out = await check('teal', parts)
  assert.equal(out.check, 'update')
  assert.equal(out.check === 'update' && out.fresh, true)
  assert.equal(out.check === 'update' && out.ask.with.by, 'Trevor Lee')
  assert.equal(out.check === 'update' && out.ask.held, true)
  assert.equal(out.check === 'update' && out.ask.same_person, false)
})

test('the decision the two make together is saved with an update or a clash, and nothing else', async () => {
  const together = 'Use teal for the end card and blue everywhere else'
  const update = world({
    reads: { teal: reading() },
    claude: [
      { might_clash: [2] },
      { relation: 'update', with: 1, why: 'Teal, not blue.', together }
    ]
  })
  await check('teal', update.parts)
  assert.equal(savedCalls(update.calls)[0].args.p_together, together)
  const clash = world({
    reads: { teal: reading() },
    claude: [{ might_clash: [2] }, { relation: 'clash', with: 1, why: 'Not blue.', together }]
  })
  await check('teal', clash.parts)
  assert.equal(savedCalls(clash.calls)[0].args.p_together, together)
  const none = world({
    reads: { teal: reading() },
    claude: [{ might_clash: [2] }, { relation: 'none', with: 0, why: '', together }]
  })
  await check('teal', none.parts)
  assert.equal(savedCalls(none.calls)[0].args.p_together, null)
})

test('an exception to your own rule comes back as the question to you, with the rule as it would read', async () => {
  const mine = { ...blue, author_id: 'keller' }
  const together = 'Use blue everywhere, except the end card, which is teal'
  const { parts } = world({
    reads: { teal: reading({ candidates: [mine] }) },
    claude: [{ might_clash: [1] }, { relation: 'clash', with: 1, why: 'Not blue.', together }],
    saved: (args) => ({
      check_id: args.p_check_id,
      outcome: 'clash',
      state: 'new',
      clash: {
        id: 'e1',
        with: 'blue',
        note: args.p_note,
        held: true,
        kind: 'exception',
        together: args.p_together
      }
    })
  })
  const out = await check('teal', parts)
  assert.equal(out.check, 'exception')
  assert.equal(out.check === 'exception' && out.fresh, true)
  assert.equal(out.check === 'exception' && out.ask.together, together)
  assert.equal(out.check === 'exception' && out.ask.same_person, true)
  assert.equal(out.check === 'exception' && out.ask.held, true)
})

test('an exception already asked about, on the same words, is asked again without Claude', async () => {
  const { parts, asked } = world({
    reads: {
      teal: reading({
        open: {
          id: 'e1',
          against: { ...blue, author_id: 'keller' },
          note: 'Not blue.',
          held: true,
          same_words: true,
          kind: 'exception'
        }
      })
    }
  })
  const out = await check('teal', parts)
  assert.equal(out.check === 'exception' && out.fresh, false)
  assert.equal(out.check === 'exception' && out.ask.same_person, true)
  assert.equal(asked.length, 0)
})

test('a question already asked, on the same words, is asked again without Claude', async () => {
  const { parts, asked } = world({
    reads: {
      teal: reading({
        open: {
          id: 'u1',
          against: blue,
          note: 'The end card is teal instead of blue.',
          held: true,
          same_words: true,
          kind: 'update'
        }
      })
    }
  })
  const out = await check('teal', parts)
  assert.equal(out.check === 'update' && out.fresh, false)
  assert.equal(asked.length, 0)
})

test('an update the database records as a clash comes back as one', async () => {
  const { parts } = world({
    reads: { teal: reading() },
    claude: [{ might_clash: [2] }, { relation: 'update', with: 1, why: 'Teal, not blue.' }],
    saved: (args) => ({
      check_id: args.p_check_id,
      outcome: 'update',
      state: 'new',
      clash: { id: 'x2', with: 'blue', note: args.p_note, held: false, kind: 'clash' }
    })
  })
  const out = await check('teal', parts)
  assert.equal(out.check === 'clash' && out.clash.with.id, 'blue')
})

test('a clash against your own confirmed decision says so', async () => {
  const mine = { ...blue, author_id: 'keller' }
  const { parts } = world({
    reads: { teal: reading({ candidates: [mine] }) },
    claude: [{ might_clash: [1] }, { relation: 'clash', with: 1, why: 'It goes against it.' }],
    saved: (args) => ({
      check_id: args.p_check_id,
      outcome: 'clash',
      state: 'new',
      clash: { id: 'x9', with: 'blue', note: args.p_note, held: true }
    })
  })
  const out = await check('teal', parts)
  assert.equal(out.check === 'clash' && out.clash.same_person, true)
})

test('a clash the database already knew is not fresh, and an answered pair reads as clear', async () => {
  const clash = [{ might_clash: [2] }, { relation: 'clash', with: 1, why: 'It goes against it.' }]
  const known = world({
    reads: { teal: reading() },
    claude: [...clash],
    saved: (args) => ({
      check_id: args.p_check_id,
      outcome: 'clash',
      state: 'known',
      clash: {
        id: 'x9',
        with: 'blue',
        note: 'It goes against it.',
        held: false,
        answer: 'kept_mine'
      }
    })
  })
  const out = await check('teal', known.parts)
  assert.equal(out.check === 'clash' && out.fresh, false)
  assert.equal(out.check === 'clash' && out.clash.answer, 'kept_mine')
  const answered = world({
    reads: { teal: reading() },
    claude: [...clash],
    saved: (args) => ({ check_id: args.p_check_id, outcome: 'clash', state: 'answered' })
  })
  assert.deepEqual(await check('teal', answered.parts), { check: 'clear' })
})

test('a decision that changed while it was read, or a check that would not save, comes back failed', async () => {
  const clash = [{ might_clash: [2] }, { relation: 'clash', with: 1, why: 'It goes against it.' }]
  const stale = world({
    reads: { teal: reading() },
    claude: [...clash],
    saved: (args) => ({ check_id: args.p_check_id, outcome: 'clash', state: 'stale' })
  })
  assert.deepEqual(await check('teal', stale.parts), { check: 'failed' })
  const unsaved = world({ reads: { teal: reading() }, claude: [...clash], saved: () => null })
  assert.deepEqual(await check('teal', unsaved.parts), { check: 'failed' })
})

test('when Claude is down the check is saved as failed, and no clash is made up', async () => {
  const { parts, calls } = world({ reads: { teal: reading() }, down: true })
  assert.deepEqual(await check('teal', parts), { check: 'failed' })
  const [saved] = savedCalls(calls)
  assert.equal(saved.args.p_outcome, 'failed')
  assert.equal(saved.args.p_against_id, null)
})

test('a read gets 20 seconds, or what is left of the request, and none with under 2 left', () => {
  assert.equal(readTime(CHECK_MS), READ_MS)
  assert.equal(readTime(READ_MS + 1), READ_MS)
  assert.equal(readTime(12_000), 12_000)
  assert.equal(readTime(2_000), 2_000)
  assert.throws(() => readTime(1_999))
  assert.throws(() => readTime(-5_000))
  // Both reads at their longest, with room left before Supabase's 75 seconds.
  assert.ok(2 * READ_MS <= CHECK_MS && CHECK_MS <= 60_000)
})

test('both reads are handed their time, and the second only what is left', async () => {
  const clash = [{ might_clash: [2] }, { relation: 'clash', with: 1, why: 'It goes against it.' }]
  const whole = world({ reads: { teal: reading() }, claude: [...clash] })
  await check('teal', whole.parts)
  assert.deepEqual(whole.times, [READ_MS, READ_MS])
  const late = world({ reads: { teal: reading() }, claude: [...clash], left: [CHECK_MS, 7_500] })
  await check('teal', late.parts)
  assert.deepEqual(late.times, [READ_MS, 7_500])
  assert.equal(savedCalls(late.calls)[0].args.p_outcome, 'clash')
})

test('a check that runs out of time is saved as failed, and Claude is not asked again', async () => {
  // No time at all: nothing is asked.
  const none = world({ reads: { teal: reading() }, claude: [{ might_clash: [2] }], left: [900] })
  assert.deepEqual(await check('teal', none.parts), { check: 'failed' })
  assert.equal(none.asked.length, 0)
  assert.equal(savedCalls(none.calls)[0].args.p_outcome, 'failed')
  // It ran out between the two reads: the judge isn't asked, and no clash is made up.
  const between = world({
    reads: { teal: reading() },
    claude: [{ might_clash: [2] }, { relation: 'clash', with: 1, why: 'It goes against it.' }],
    left: [CHECK_MS, 1_200]
  })
  assert.deepEqual(await check('teal', between.parts), { check: 'failed' })
  assert.equal(between.asked.length, 1)
  const [saved] = savedCalls(between.calls)
  assert.equal(saved.args.p_outcome, 'failed')
  assert.equal(saved.args.p_against_id, null)
})

test('a read that is cut off when its time is up says so, and one that fails sooner does not', async () => {
  const dry = dryOf(
    {
      workspace_id: WORKSPACE,
      decision: { title: 'Use teal for the end card' },
      standing: [{ title: 'Change the brand color from red to blue' }]
    },
    isUuid
  )!
  // Claude failed 20 seconds after it was asked, which is all the time the read had.
  const cut = world({ reads: {}, down: true, left: [CHECK_MS, CHECK_MS - READ_MS] })
  assert.equal((await dryRun(dry, cut.parts)).reason, 'it ran out of time')
  // Claude failed after 3 seconds: that isn't the clock.
  const soon = world({ reads: {}, down: true, left: [CHECK_MS, CHECK_MS - 3_000] })
  assert.equal((await dryRun(dry, soon.parts)).reason, 'Claude could not be asked')
  // Either way a real check is saved as failed.
  const real = world({
    reads: { teal: reading() },
    down: true,
    left: [CHECK_MS, CHECK_MS - READ_MS]
  })
  assert.deepEqual(await check('teal', real.parts), { check: 'failed' })
  assert.equal(savedCalls(real.calls)[0].args.p_outcome, 'failed')
})

test('when AI is switched off mid-check, nothing is saved', async () => {
  const { parts, calls } = world({ reads: { teal: reading() }, off: true })
  assert.deepEqual(await check('teal', parts), { check: 'off' })
  assert.equal(savedCalls(calls).length, 0)
})

test('past 1,000 it sends what the decision means and reads the closest', async () => {
  const { parts, calls } = world({
    reads: {
      teal: [
        reading({ needs_meaning: true, candidates: [], standing: 1200 }),
        reading({ standing: 1200 })
      ]
    },
    claude: [{ might_clash: [] }]
  })
  assert.deepEqual(await check('teal', parts), { check: 'clear' })
  const reads = calls.filter((c) => c.fn === 'clash_read')
  assert.deepEqual(reads[1].args, { p_decision_id: 'teal', p_meaning: '[0.1,0.2]' })
  assert.equal(savedCalls(calls)[0].args.p_standing, 1200)
})

test('past 1,000 with no way to make a meaning, it reads every one instead of guessing by words', async () => {
  const { parts, calls } = world({
    reads: { teal: [reading({ needs_meaning: true, candidates: [] }), reading()] },
    claude: [{ might_clash: [] }],
    meaning: null
  })
  await check('teal', parts)
  const reads = calls.filter((c) => c.fn === 'clash_read')
  assert.deepEqual(reads[1].args, { p_decision_id: 'teal', p_everything: true })
})

test('meanings it owes are saved after the answer, and not at all when none can be made', async () => {
  const owed = [
    { id: 'teal', words: 'w1', text: 'Use teal for the end card\nTeal pops.' },
    { id: 'blue', words: 'w2', text: 'Change the brand color from red to blue' }
  ]
  const made = world({ reads: { teal: reading({ owed }) }, claude: [{ might_clash: [] }] })
  await check('teal', made.parts)
  await Promise.all(made.later)
  assert.deepEqual(made.calls.find((c) => c.fn === 'clash_meanings')?.args, {
    p_rows: [
      { id: 'teal', words: 'w1', meaning: '[0.1,0.2]' },
      { id: 'blue', words: 'w2', meaning: '[0.1,0.2]' }
    ]
  })
  const none = world({
    reads: { teal: reading({ owed }) },
    claude: [{ might_clash: [] }],
    meaning: null
  })
  await check('teal', none.parts)
  await Promise.all(none.later)
  assert.equal(
    none.calls.some((c) => c.fn === 'clash_meanings'),
    false
  )
})

// Jev's first weeks: a check it settles alone is read again, the way it was read before Jev.
function withJev(
  w: ReturnType<typeof world>,
  sure: number[] | null,
  o: { answers?: unknown[]; over?: boolean; down?: boolean } = {}
): { asked: Parameters<Ask>[0][]; found: Verdict[]; runs: string[] } {
  const asked: Parameters<Ask>[0][] = []
  const found: Verdict[] = []
  const runs: string[] = []
  const answers = [...(o.answers ?? [])]
  w.parts.first = () => async () => sure
  w.parts.recheck = ({ run }): Recheck | null => {
    runs.push(run)
    if (o.over) return null
    return {
      ask: async (q) => {
        if (o.down) throw new Error('Claude is down')
        asked.push(q)
        return { data: answers.shift(), stop: 'end' }
      },
      found: async (v) => void found.push(v)
    }
  }
  return { asked, found, runs }
}

test('a check Jev settles alone answers at once, then is read again as before Jev, and only logged', async () => {
  const w = world({ reads: { teal: reading() } })
  const again = withJev(w, [], {
    answers: [
      { might_clash: [2] },
      { basis: 'b', relation: 'clash', with: 1, why: 'Teal is not blue.', question: 'Which color?' }
    ]
  })
  // The answer is Jev's, whatever the recheck finds: it runs beside it, as work after the answer.
  assert.deepEqual(await check('teal', w.parts), { check: 'clear' })
  assert.equal(w.asked.length, 0)
  assert.equal(w.later.length, 1)
  await Promise.all(w.later)
  assert.deepEqual(
    again.asked.map((q) => q.model),
    ['reader', 'writer']
  )
  // Under the check's own run, and what it found is logged, never saved.
  const [saved] = savedCalls(w.calls)
  assert.deepEqual(again.runs, [saved.args.p_check_id])
  assert.equal(savedCalls(w.calls).length, 1)
  assert.equal(saved.args.p_outcome, 'clear')
  assert.equal(again.found.length, 1)
  assert.equal(foundOf(again.found[0]), 'clash:blue')
})

test("a check Jev didn't settle alone isn't read again", async () => {
  // Not sure: Haiku reads, as before.
  const unsure = world({ reads: { teal: reading() }, claude: [{ might_clash: [] }] })
  const a = withJev(unsure, null)
  assert.deepEqual(await check('teal', unsure.parts), { check: 'clear' })
  await Promise.all(unsure.later)
  // Sure of one: the judge reads it.
  const listed = world({
    reads: { teal: reading() },
    claude: [{ basis: 'b', relation: 'none', with: 0, why: '', question: '' }]
  })
  const b = withJev(listed, [2])
  assert.deepEqual(await check('teal', listed.parts), { check: 'clear' })
  await Promise.all(listed.later)
  assert.deepEqual([a.runs, b.runs, a.found, b.found], [[], [], [], []])
})

test('once the recheck weeks are over, nothing more is read', async () => {
  const w = world({ reads: { teal: reading() } })
  const again = withJev(w, [], { over: true })
  assert.deepEqual(await check('teal', w.parts), { check: 'clear' })
  assert.equal(w.later.length, 0)
  assert.deepEqual([again.asked, again.found], [[], []])
})

test('a recheck that fails is logged as failed', async () => {
  const w = world({ reads: { teal: reading() } })
  const again = withJev(w, [], { down: true })
  await check('teal', w.parts)
  await Promise.all(w.later)
  assert.deepEqual(again.found.map(foundOf), ['failed'])
})

test('what a recheck found reads as clear, clash:<id>, update:<id> or failed', () => {
  const blueRow = { id: 'blue', title: 'Change the brand color from red to blue' }
  assert.equal(foundOf({ outcome: 'clear' }), 'clear')
  assert.equal(foundOf({ outcome: 'clash', against: blueRow, why: 'x.' }), 'clash:blue')
  assert.equal(foundOf({ outcome: 'update', of: blueRow, why: 'x.' }), 'update:blue')
  assert.equal(foundOf({ outcome: 'failed', reason: 'cut' }), 'failed')
})

test('when a confirmed decision changes, the decisions that clashed with it are read again, once', async () => {
  const other = (id: string): Record<string, unknown> => {
    const r = reading({ again: ['teal'] })
    ;(r.decision as Record<string, unknown>).id = id
    return r
  }
  const { parts, calls } = world({
    reads: {
      blue: reading({ again: ['a', 'b', 'c', 'd'], candidates: [] }),
      a: other('a'),
      b: other('b'),
      c: other('c'),
      d: other('d')
    },
    claude: Array.from({ length: 3 }, () => ({ might_clash: [] }))
  })
  await check('blue', parts)
  const read = calls.filter((c) => c.fn === 'clash_read').map((c) => c.args.p_decision_id)
  // Three at most, and theirs set off no more.
  assert.deepEqual(read.sort(), ['a', 'b', 'blue', 'c'])
  assert.equal(savedCalls(calls).length, 4)
})

test("an AI tool's check reads no other decision again", async () => {
  const { parts, calls } = world({
    reads: { teal: reading({ again: ['a'] }), a: reading() },
    claude: [{ might_clash: [] }],
    tool: true
  })
  await check('teal', parts)
  assert.deepEqual(
    calls.filter((c) => c.fn === 'clash_read').map((c) => c.args.p_decision_id),
    ['teal']
  )
})

// A dry run -----------------------------------------------------------------------------------

test('a dry run needs a workspace, a decision and the confirmed ones to read', () => {
  const body = {
    workspace_id: WORKSPACE,
    decision: { title: '  Use teal   for the end card ', why: 'Teal pops.', thread: 'Marketing' },
    standing: [{ title: 'Change the brand color from red to blue', thread: 'Brand' }]
  }
  assert.deepEqual(dryOf(body, isUuid), {
    workspaceId: WORKSPACE,
    decision: { title: 'Use teal for the end card', why: 'Teal pops.', thread: 'Marketing' },
    standing: [
      {
        id: '1',
        title: 'Change the brand color from red to blue',
        why: undefined,
        thread: 'Brand',
        on: undefined
      }
    ]
  })
  // An open question says so, and when each was made rides along.
  assert.deepEqual(
    dryOf(
      { ...body, standing: [{ title: 'Which bakery first?', on: '2026-11-02', open: true }] },
      isUuid
    )?.standing,
    [
      {
        id: '1',
        title: 'Which bakery first?',
        why: undefined,
        thread: undefined,
        on: '2026-11-02',
        open: true
      }
    ]
  )
  // The decision it replaces on purpose rides along, for the reads to know.
  assert.deepEqual(
    dryOf(
      { ...body, decision: { title: 'Use green', replaces: { title: 'Use blue', why: ' ' } } },
      isUuid
    )?.decision,
    {
      title: 'Use green',
      why: undefined,
      thread: undefined,
      replaces: { title: 'Use blue', why: undefined }
    }
  )
  assert.equal(dryOf({ ...body, workspace_id: 'nope' }, isUuid), null)
  assert.equal(dryOf({ ...body, decision: { title: ' ' } }, isUuid), null)
  assert.equal(dryOf({ ...body, standing: 'x' }, isUuid), null)
  assert.equal(dryOf({ ...body, standing: [{ why: 'No title.' }] }, isUuid), null)
  assert.equal(
    dryOf({ ...body, standing: Array.from({ length: 201 }, () => ({ title: 'x' })) }, isUuid),
    null
  )
})

test('a dry run answers with which one it goes against, counted from 1, and saves nothing', async () => {
  const dry = dryOf(
    {
      workspace_id: WORKSPACE,
      decision: { title: 'Use teal for the end card' },
      standing: [
        { title: 'Launch in Austin first' },
        { title: 'Change the brand color from red to blue' }
      ]
    },
    isUuid
  )!
  const clash = world({
    reads: {},
    claude: [{ might_clash: [2, 1] }, { relation: 'clash', with: 1, why: 'Teal is not blue.' }]
  })
  assert.deepEqual(await dryRun(dry, clash.parts), {
    check: 'clash',
    with: 2,
    why: 'Teal is not blue.',
    listed: [2, 1]
  })
  assert.equal(clash.calls.length, 0)
  const clear = world({ reads: {}, claude: [{ might_clash: [] }] })
  assert.deepEqual(await dryRun(dry, clear.parts), { check: 'clear', listed: [] })
  const update = world({
    reads: {},
    claude: [{ might_clash: [2] }, { relation: 'update', with: 1, why: 'Teal, not blue.' }]
  })
  assert.deepEqual(await dryRun(dry, update.parts), {
    check: 'update',
    with: 2,
    why: 'Teal, not blue.',
    listed: [2]
  })
  // The two as one decision comes back too, so the testing page can show what a version reads.
  const together = world({
    reads: {},
    claude: [
      { might_clash: [2] },
      { relation: 'update', with: 1, why: 'Teal, not blue.', together: 'Use teal' }
    ]
  })
  assert.deepEqual(await dryRun(dry, together.parts), {
    check: 'update',
    with: 2,
    why: 'Teal, not blue.',
    together: 'Use teal',
    listed: [2]
  })
  // What the judge made of it comes back too, so the testing page can show why it said no.
  const no = world({
    reads: {},
    claude: [
      { might_clash: [2] },
      { basis: 'One card can be teal.', relation: 'none', with: 0, why: '' }
    ]
  })
  assert.deepEqual(await dryRun(dry, no.parts), {
    check: 'clear',
    listed: [2],
    basis: 'One card can be teal.'
  })
  assert.equal(no.calls.length, 0)
  const off = world({ reads: {}, off: true })
  assert.deepEqual(await dryRun(dry, off.parts), { check: 'off' })
  const down = world({ reads: {}, down: true })
  assert.deepEqual(await dryRun(dry, down.parts), {
    check: 'failed',
    listed: [],
    reason: 'Claude could not be asked'
  })
  const late = world({ reads: {}, claude: [{ might_clash: [2] }], left: [CHECK_MS, 500] })
  assert.deepEqual(await dryRun(dry, late.parts), {
    check: 'failed',
    listed: [],
    reason: 'it ran out of time'
  })
  assert.equal(late.asked.length, 1)
})
