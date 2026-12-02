// Checks for Latest updates' summary job, without Claude or a database. Run them with Node:
//   node --test "supabase/functions/duet/updates/*.test.ts"
// They check what Claude is given and how its words are kept. Whether the sentences read well is
// for real answers on a signed-in Home.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanSummary, isQuiet, linesOf, type Changes } from './changes.ts'

const ME = 'me'
const SINCE = '2026-11-19T12:00:00.000Z'

function changes(over: Partial<Changes> = {}): Changes {
  return {
    decisions: [],
    older: new Map(),
    clashes: [],
    precedent: new Set(),
    knots: [],
    artifacts: [],
    versions: [],
    threads: new Map([['t-marketing', 'Marketing']]),
    people: new Map([
      ['trevor', 'Trevor Lee'],
      ['kelly', 'Kelly']
    ]),
    total: 0,
    ...over
  }
}

const decision = (over: Partial<Changes['decisions'][number]>): Changes['decisions'][number] => ({
  id: 'd1',
  title: 'Make the promo video 15 seconds',
  why: null,
  state: 'inferred',
  author_id: ME,
  confirmed_by: null,
  created_at: '2026-11-22T15:00:00.000Z',
  confirmed_at: null,
  logged_by_tool: null,
  thread_id: 't-marketing',
  replaces_id: null,
  ...over
})

test('nothing changed is quiet, so Claude is never asked', () => {
  assert.equal(isQuiet(changes()), true)
  assert.equal(isQuiet(changes({ decisions: [decision({})] })), false)
})

test('the person reading is "you", teammates go by their first names', () => {
  const lines = linesOf(
    changes({
      decisions: [
        decision({ why: 'Cats lose interest fast', logged_by_tool: 'Claude' }),
        decision({
          id: 'd2',
          title: 'Launch in Austin first',
          author_id: 'trevor',
          created_at: '2026-11-20T10:00:00.000Z',
          thread_id: null
        })
      ]
    }),
    SINCE,
    ME
  )
  assert.deepEqual(lines, [
    '- Trevor logged a decision: “Launch in Austin first”. Mark: Guess, not confirmed yet.',
    '- You logged a decision with Claude in the thread Marketing: “Make the promo video 15 seconds”. Mark: Guess, not confirmed yet. Why: Cats lose interest fast.'
  ])
})

test('a teammate confirming your older decision is news, your own confirming is not', () => {
  const older = decision({
    created_at: '2026-11-10T10:00:00.000Z',
    state: 'confirmed',
    confirmed_by: 'kelly',
    confirmed_at: '2026-11-21T09:00:00.000Z'
  })
  assert.deepEqual(linesOf(changes({ decisions: [older] }), SINCE, ME), [
    '- Kelly confirmed your decision “Make the promo video 15 seconds”.'
  ])
  const mine = { ...older, author_id: 'kelly', confirmed_by: ME }
  assert.deepEqual(linesOf(changes({ decisions: [mine] }), SINCE, ME), [])
})

test('a clash names both decisions and Whyspace’s reason, and marks the decision', () => {
  const red = decision({ id: 'red', title: 'Make the end card red' })
  const lines = linesOf(
    changes({
      decisions: [red],
      older: new Map([
        [
          'blue',
          {
            id: 'blue',
            title: 'Change the brand color from red to blue',
            state: 'confirmed',
            author_id: 'trevor'
          }
        ]
      ]),
      clashes: [
        {
          decision_id: 'red',
          clashes_with_id: 'blue',
          note: "The brand changed to blue because cats can't see red",
          created_at: '2026-11-22T15:00:01.000Z'
        }
      ]
    }),
    SINCE,
    ME
  )
  assert.match(lines[0], /Mark: Clash\./)
  assert.equal(
    lines[1],
    "- Clash: your decision “Make the end card red” goes against Trevor’s confirmed decision “Change the brand color from red to blue”. Whyspace says why: The brand changed to blue because cats can't see red."
  )
})

test('a doc kept in Whyspace lists each version saved since, anything else that it was updated', () => {
  const lines = linesOf(
    changes({
      artifacts: [
        {
          id: 'plan',
          name: 'Promo video plan',
          kind: 'doc',
          source: 'Whyspace',
          owner_id: ME,
          thread_id: 't-marketing',
          updated_at: '2026-11-23T10:00:00.000Z'
        },
        {
          id: 'proto',
          name: 'Whiskr prototype',
          kind: 'prototype',
          source: 'Link',
          owner_id: 'kelly',
          thread_id: null,
          updated_at: '2026-11-21T10:00:00.000Z'
        }
      ],
      versions: [
        {
          artifact_id: 'plan',
          number: 3,
          note: 'Added the end card',
          saved_by: 'kelly',
          tool: 'ChatGPT',
          created_at: '2026-11-23T10:00:00.000Z'
        }
      ]
    }),
    SINCE,
    ME
  )
  assert.deepEqual(lines, [
    '- Kelly’s prototype “Whiskr prototype” was updated.',
    '- Kelly saved version 3 of the doc “Promo video plan” with ChatGPT in the thread Marketing. What changed: Added the end card.'
  ])
})

test('what Claude wrote is kept as plain sentences, and a cut one is dropped', () => {
  assert.equal(
    cleanSummary('  **You** planned the\npromo video.  '),
    'You planned the promo video.'
  )
  assert.equal(cleanSummary('“Kelly updated the prototype.”'), 'Kelly updated the prototype.')
  assert.equal(cleanSummary('You planned the promo video and'), '')
  assert.equal(cleanSummary(''), '')
  const long = `${'Kelly updated the prototype and the app design. '.repeat(8)}`
  const kept = cleanSummary(long)
  assert.ok(kept.length <= 320 && kept.endsWith('.'))
})
