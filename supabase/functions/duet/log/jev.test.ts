// Checks for Jev's first read in logging decisions from chats, with a made-up Jev. Run them with Node:
//   node --test "supabase/functions/duet/log/*.test.ts"
// They check what Jev is asked and when its read stands in for Haiku's. Whether Jev reads well is
// what the round 2 tests are for.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { JevAnswer, JevAnswers } from '../../_shared/jev.ts'
import { jevLogFirst, questionsOf, readOfAnswers, stateOf } from './jev.ts'
import type { Situation } from './think.ts'

const chat = (over: Partial<Situation> = {}): Situation => ({
  mode: 'noticed',
  kind: 'group',
  person: 'Ana',
  people: [
    { id: 'raj', name: 'Raj' },
    { id: 'kim', name: 'Kim' }
  ],
  message: 'Then teal it is.',
  before: [
    { who: 'Raj', body: 'Teal or coral for the sign-up page?' },
    { who: 'Kim', body: 'Coral clashed with the logo in testing.' }
  ],
  projects: [{ id: 'p1', name: 'Atlas', threads: [{ id: 't1', name: 'Sign-up' }] }],
  ...over
})
const yes = (noul: number): JevAnswer => ({ type: 'noul', noul })
const pick = (choice: string, confidence: number): JevAnswer => ({
  type: 'choice',
  choice,
  confidence
})

test('Jev reads the chat, who is in it, what was said before and the newest message', () => {
  const s = chat({
    before: [{ who: 'Raj', duet: true, body: 'Raj decided coral last week.' }],
    quote: { who: 'Kim', body: 'Teal or coral?' }
  })
  assert.deepEqual(stateOf(s), {
    chat: 'group chat',
    people: ['Ana', 'Raj', 'Kim'],
    earlier: [{ who: 'Raj’s Bobbin', body: 'Raj decided coral last week.' }],
    newest: {
      who: 'Ana',
      body: 'Then teal it is.',
      quoting: { who: 'Kim', body: 'Teal or coral?' }
    }
  })
  assert.equal(
    stateOf(chat({ kind: 'dm', people: [{ id: 'raj', name: 'Raj' }] })).chat,
    'direct message'
  )
  assert.match(
    String(stateOf(chat({ mode: 'told', kind: 'own', people: [] })).chat),
    /Ana’s own chat with their Bobbin/
  )
})

test('each mode has its questions, and one about each other person in a chat', () => {
  assert.deepEqual(Object.keys(questionsOf(chat())), ['team_work', 'settles', 'by1', 'by2'])
  assert.deepEqual(Object.keys(questionsOf(chat({ mode: 'asked' }))), ['kind', 'by1', 'by2'])
  const told = questionsOf(chat({ mode: 'told', kind: 'own', people: [] }))
  assert.deepEqual(Object.keys(told), ['kind'])
  assert.equal(told.kind.type, 'choice')
  if (told.kind.type === 'choice')
    assert.deepEqual(Object.keys(told.kind.criteria), ['decided', 'open', 'asks', 'nothing'])
  // Names, never a guessed pronoun.
  assert.match(questionsOf(chat({ mode: 'asked' })).kind.instructions, /Ana named their Bobbin/)
  assert.match(questionsOf(chat()).by2.instructions, /Did Kim decide it with Ana/)
})

test('noticed: sure it settles the team’s work, it’s a decision, with who decided it', () => {
  const read = readOfAnswers(chat(), {
    team_work: yes(0.95),
    settles: yes(0.9),
    by1: yes(0.8),
    by2: yes(0.2)
  })
  assert.deepEqual(read, { kind: 'decided', sure: 'sure', by: [1] })
})

test('noticed: sure it doesn’t, it’s nothing; in between, Haiku reads', () => {
  // Both have to be yes: about your own schedule settles something, but not the team's work.
  assert.deepEqual(readOfAnswers(chat(), { team_work: yes(0.1), settles: yes(0.95) }), {
    kind: 'none',
    sure: 'unsure',
    by: []
  })
  assert.equal(readOfAnswers(chat(), { team_work: yes(0.9), settles: yes(0.6) }), null)
  assert.equal(readOfAnswers(chat(), { team_work: yes(0.5), settles: yes(0.5) }), null)
})

test('asked: a sure pick stands, an unsure one doesn’t', () => {
  const asked = chat({ mode: 'asked' })
  assert.deepEqual(readOfAnswers(asked, { kind: pick('decided', 0.9), by1: yes(0.7) }), {
    asks: true,
    kind: 'decided',
    by: [1]
  })
  assert.deepEqual(readOfAnswers(asked, { kind: pick('open', 0.8) }), {
    asks: true,
    kind: 'open',
    by: []
  })
  assert.deepEqual(readOfAnswers(asked, { kind: pick('none', 0.8) }), {
    asks: true,
    kind: 'none',
    by: []
  })
  assert.deepEqual(readOfAnswers(asked, { kind: pick('other', 0.75) }), {
    asks: false,
    kind: 'none',
    by: []
  })
  assert.equal(readOfAnswers(asked, { kind: pick('decided', 0.6) }), null)
  assert.equal(readOfAnswers(asked, {}), null)
})

test('told: a decision or an open question is logged, anything else is your Bobbin’s to answer', () => {
  const told = chat({ mode: 'told', kind: 'own', people: [] })
  assert.deepEqual(readOfAnswers(told, { kind: pick('decided', 0.9) }), {
    tells: true,
    kind: 'decided',
    by: []
  })
  assert.deepEqual(readOfAnswers(told, { kind: pick('open', 0.9) }), {
    tells: true,
    kind: 'open',
    by: []
  })
  assert.deepEqual(readOfAnswers(told, { kind: pick('asks', 0.9) }), {
    tells: false,
    kind: 'none',
    by: []
  })
  assert.deepEqual(readOfAnswers(told, { kind: pick('nothing', 0.9) }), {
    tells: false,
    kind: 'none',
    by: []
  })
  assert.equal(readOfAnswers(told, { kind: pick('maybe', 0.99) }), null)
})

test('the first read asks Jev once, and is null when Jev can’t answer', async () => {
  let n = 0
  const answered = async (): Promise<JevAnswers> => {
    n++
    return {
      usageId: null,
      answers: { team_work: yes(0.9), settles: yes(0.9), by1: yes(0), by2: yes(0) }
    }
  }
  assert.deepEqual(await jevLogFirst(answered)(chat()), { kind: 'decided', sure: 'sure', by: [] })
  assert.equal(n, 1)
  assert.equal(await jevLogFirst(async () => null)(chat()), null)
})
