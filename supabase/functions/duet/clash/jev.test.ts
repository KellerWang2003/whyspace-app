// Checks for Jev's first read in the clash check, with a made-up Jev. Run them with Node:
//   node --test "supabase/functions/duet/clash/jev.test.ts"
// They check what Jev is asked and when its answer stands: sure of none (never when the new decision
// names a date), sure of one, or neither.
// Whether Jev reads well is what the round 2 tests are for.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { JevAnswers, JevQuestion } from '../../_shared/jev.ts'
import { jevFirst, namesADate, questionsOf, stateOf, type AskJev } from './jev.ts'
import type { Standing } from './judge.ts'

const teal = { title: 'Use teal for the end card', why: 'Teal pops.', thread: 'Marketing' }
const standing: Standing[] = [
  { id: 'a', title: 'Start the promo video with a real cat clip', thread: 'Marketing' },
  { id: 'b', title: 'Change the brand color from red to blue', why: "Cats can't see red." },
  { id: 'c', title: 'Launch in Austin first', thread: 'Marketing' }
]

// A made-up Jev: gives each decided decision the chance it's told, by its number.
function typesafe(chance: (n: number) => number): {
  ask: AskJev
  asked: { state: Record<string, unknown>; questions: Record<string, JevQuestion> }[]
} {
  const asked: { state: Record<string, unknown>; questions: Record<string, JevQuestion> }[] = []
  return {
    asked,
    ask: async (state, questions): Promise<JevAnswers> => {
      asked.push({ state, questions })
      return {
        usageId: null,
        answers: Object.fromEntries(
          Object.keys(questions).map((k) => [k, { type: 'noul', noul: chance(Number(k.slice(1))) }])
        )
      }
    }
  }
}

test('Jev reads the new decision, every decided one numbered, and the rule', () => {
  const state = stateOf({ ...teal, replaces: { title: 'Use red for the end card' } }, standing, 1)
  assert.deepEqual(state.new_decision, {
    title: 'Use teal for the end card',
    why: 'Teal pops.',
    thread: 'Marketing',
    replaces_on_purpose: 'Use red for the end card'
  })
  assert.deepEqual(state.decided, [
    {
      number: 1,
      thread: 'Marketing',
      title: 'Start the promo video with a real cat clip',
      why: ''
    },
    { number: 2, title: 'Change the brand color from red to blue', why: "Cats can't see red." },
    { number: 3, thread: 'Marketing', title: 'Launch in Austin first', why: '' }
  ])
  // With no open questions there's nothing about answering them.
  assert.equal(state.open_questions, undefined)
  assert.equal(state.what_answering_means, undefined)
  assert.match(String(state.what_a_clash_is), /can’t follow both as written/)
  const questions = questionsOf(standing, 1)
  assert.deepEqual(Object.keys(questions), ['d1', 'd2', 'd3'])
  assert.equal(questions.d2.type, 'noul')
  assert.match(questions.d2.instructions, /go against decided decision 2, “Change the brand color/)
})

test('Jev asks whether it goes against each decided one, which a change does, so a new version reaches Claude', () => {
  const q = questionsOf(standing, 1).d1
  assert.equal(q.type, 'noul')
  assert.match(q.instructions, /go against/)
  assert.doesNotMatch(q.instructions, /clash with|touch/)
  // Changing a decision means the team can't follow both, so Jev's yes sends it to the judge.
  assert.match(q.type === 'noul' ? (q.criteria?.true ?? '') : '', /can’t follow both as written/)
  assert.match(String(stateOf(teal, standing, 1).what_a_clash_is), /undo or contradict/)
})

test('an open question is asked whether the new decision answers it, in its place in the order', () => {
  const some: Standing[] = [
    standing[0],
    { id: 'q', title: 'Which print shop?', open: true, thread: 'Print' },
    standing[2]
  ]
  const state = stateOf(teal, some, 1)
  assert.deepEqual(
    (state.decided as { number: number }[]).map((d) => d.number),
    [1, 3]
  )
  assert.deepEqual(state.open_questions, [
    { number: 2, thread: 'Print', question: 'Which print shop?' }
  ])
  assert.match(String(state.what_answering_means), /settles what the question asks/)
  const questions = questionsOf(some, 1)
  assert.deepEqual(Object.keys(questions), ['d1', 'q2', 'd3'])
  assert.match(questions.q2.instructions, /answer open question 2, “Which print shop/)
  assert.doesNotMatch(questions.q2.instructions, /go against/)
})

test('sure the new decision answers an open question: it goes on to the judge', async () => {
  const some: Standing[] = [standing[0], { id: 'q', title: 'Which print shop?', open: true }]
  const { ask, asked } = typesafe((n) => (n === 2 ? 0.97 : 0.02))
  assert.deepEqual(await jevFirst(ask)(teal, some), [2])
  assert.deepEqual(Object.keys(asked[0].questions), ['d1', 'q2'])
})

test('a question Jev leaves unanswered isn’t a no: Haiku reads', async () => {
  const ask: AskJev = async (_state, questions) => ({
    usageId: null,
    answers: Object.fromEntries(
      Object.keys(questions)
        .filter((k) => k !== 'd2')
        .map((k) => [k, { type: 'noul', noul: 0.01 }])
    )
  })
  assert.equal(await jevFirst(ask)(teal, standing), null)
  const odd: AskJev = async (_state, questions) => ({
    usageId: null,
    answers: Object.fromEntries(
      Object.keys(questions).map((k) => [k, { type: 'noul', noul: k === 'd3' ? NaN : 0.01 }])
    )
  })
  assert.equal(await jevFirst(odd)(teal, standing), null)
})

test('sure of none: the check ends with nothing to judge', async () => {
  const { ask } = typesafe(() => 0.05)
  assert.deepEqual(await jevFirst(ask)(teal, standing), [])
})

test('a new decision that names a date never ends at Jev, however sure it is', async () => {
  const { ask } = typesafe(() => 0.01)
  const venue = { title: 'Book the venue for August 25', thread: 'Events' }
  assert.equal(await jevFirst(ask)(venue, standing), null)
  assert.equal(
    await jevFirst(ask)({ title: 'Launch the beta', why: 'Two weeks before the fair.' }, standing),
    null
  )
  // Sure of one, it still goes on to the judge.
  const sureOne = typesafe((n) => (n === 3 ? 0.95 : 0.01))
  assert.deepEqual(await jevFirst(sureOne.ask)(venue, standing), [3])
})

test('what counts as naming a date', () => {
  for (const title of [
    'Launch on Sept. 8',
    'Freeze copy 2026-03-10',
    'Demo on Friday',
    'Hire in Q3',
    'Ship next week',
    'Ship in 3 weeks',
    'Publish on 25th of August'
  ])
    assert.ok(namesADate({ title }), title)
  for (const title of [
    'Use teal for the end card',
    'Marketing posts twice a week',
    'Print 500 posters',
    'We may 3D print the badges',
    '10 decisions a page'
  ])
    assert.ok(!namesADate({ title }), title)
})

test('a 12% chance is not sure enough to end a check (the venue date the tests caught)', async () => {
  const { ask } = typesafe((n) => (n === 3 ? 0.12 : 0.02))
  assert.equal(await jevFirst(ask)(teal, standing), null)
})

test('sure of one: the likeliest ones Jev gives a fair chance go on, likeliest first', async () => {
  const { ask } = typesafe((n) => ({ 1: 0.35, 2: 0.93, 3: 0.1 })[n] ?? 0)
  assert.deepEqual(await jevFirst(ask)(teal, standing), [2, 1])
})

test('in between, Jev’s answer doesn’t stand and Haiku reads', async () => {
  for (const top of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const { ask } = typesafe((n) => (n === 2 ? top : 0.01))
    assert.equal(await jevFirst(ask)(teal, standing), null, `top ${top}`)
  }
})

test('when Jev can’t answer, Haiku reads', async () => {
  assert.equal(await jevFirst(async () => null)(teal, standing), null)
})

test('a big project is asked 120 at a time, each run keeping its own numbers', async () => {
  const many: Standing[] = Array.from({ length: 250 }, (_, i) => ({
    id: `s${i + 1}`,
    title: `D${i + 1}`
  }))
  const { ask, asked } = typesafe((n) => (n === 201 ? 0.95 : 0.02))
  assert.deepEqual(await jevFirst(ask)(teal, many), [201])
  assert.equal(asked.length, 3)
  assert.deepEqual(
    asked.map((a) => Object.keys(a.questions).length),
    [120, 120, 10]
  )
  assert.equal(Object.keys(asked[2].questions)[0], 'd241')
  assert.equal((asked[1].state.decided as { number: number }[])[0].number, 121)
})

test('if one run gets no answer, none of Jev’s read stands', async () => {
  const many: Standing[] = Array.from({ length: 130 }, (_, i) => ({
    id: `s${i + 1}`,
    title: `D${i + 1}`
  }))
  let n = 0
  const ask: AskJev = async (_state, questions) =>
    n++ === 0
      ? {
          usageId: null,
          answers: Object.fromEntries(
            Object.keys(questions).map((k) => [k, { type: 'noul', noul: 0 }])
          )
        }
      : null
  assert.equal(await jevFirst(ask)(teal, many), null)
})

test('Jev passes on eight at most', async () => {
  const many: Standing[] = Array.from({ length: 20 }, (_, i) => ({
    id: `s${i + 1}`,
    title: `D${i + 1}`
  }))
  const { ask } = typesafe((n) => 0.99 - n / 100)
  assert.deepEqual(await jevFirst(ask)(teal, many), [1, 2, 3, 4, 5, 6, 7, 8])
})
