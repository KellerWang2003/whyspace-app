// Checks for writing a question for an older clash, with a made-up Claude and database. Run them with Node:
//   node --test "supabase/functions/duet/clash/*.test.ts"

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { questionPrompt, writeQuestion, type QuestionParts, type QuestionRead } from './question.ts'

const read: QuestionRead = {
  clash_id: 'c1',
  workspace_id: 'w1',
  ai_on: true,
  note: 'The banknote would use the 15, but the team chose the 12.',
  new: { title: 'Use the 15 register', why: 'It reads better' },
  earlier: { title: 'Use the 12 register', why: null }
}

const partsOf = (o: {
  read?: QuestionRead | null
  said?: unknown
  saved?: string[]
}): QuestionParts => ({
  read: () => Promise.resolve({ data: o.read === undefined ? read : o.read, error: null }),
  save: (_id: string, q: string) => {
    o.saved?.push(q)
    return Promise.resolve({ error: null })
  },
  asker: () => () => Promise.resolve({ data: o.said, stop: 'end' as const }),
  isOff: () => false
})

test('question: written and saved, tidied', async () => {
  const saved: string[] = []
  const got = await writeQuestion(
    'c1',
    partsOf({ said: { question: ' "Which register should the banknote use?" ' }, saved })
  )
  assert.deepEqual(got, { question: 'Which register should the banknote use?' })
  assert.deepEqual(saved, ['Which register should the banknote use?'])
})

test('question: nothing to write when the clash has one or is out of reach', async () => {
  const saved: string[] = []
  assert.deepEqual(await writeQuestion('c1', partsOf({ read: null, saved })), { question: null })
  assert.deepEqual(saved, [])
})

test('question: not a question is not saved', async () => {
  const saved: string[] = []
  assert.deepEqual(
    await writeQuestion('c1', partsOf({ said: { question: 'Use the 12' }, saved })),
    { question: null }
  )
  assert.deepEqual(saved, [])
})

test('question: AI off asks nothing', async () => {
  assert.deepEqual(await writeQuestion('c1', partsOf({ read: { ...read, ai_on: false } })), {
    off: true
  })
})

test('question: the prompt keeps the record inside its tags', () => {
  const p = questionPrompt(read)
  assert.deepEqual(
    p.includes('<new_decision>\nUse the 15 register\nWhy: It reads better\n</new_decision>'),
    true
  )
  assert.deepEqual(p.includes('<earlier_decision>\nUse the 12 register\n</earlier_decision>'), true)
})
