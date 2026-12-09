// Checks for telling your Bobbin what you decided: which messages are read for a decision before
// they're answered, and the chat as the log job's reads take it. Run them with Node:
//   node --test "supabase/functions/duet/ask/*.test.ts"
// Whether the real models tell a decision from a question is what the told test chats on the
// testing page (#/test) are for.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mayTell, situationOf } from './told.ts'

test('a plain question, a request or a hello is answered with no read', () => {
  for (const message of [
    'What did we decide about pricing?',
    'what did we decide about pricing',
    'Why did we drop the free plan',
    'Is the launch still in June',
    'Didn’t we pick teal',
    'Isn’t the launch in June',
    'What’s left for the launch',
    "Where's the brand doc",
    'Summarize the pricing decisions',
    'Catch me up on Tally',
    'Tell me what’s open',
    'Thanks!',
    'ok',
    'Good morning',
    '“What’s left?”',
    ''
  ])
    assert.equal(mayTell(message), false, message)
})

test('anything else might tell your Bobbin something you decided', () => {
  for (const message of [
    'Let’s offer a 14-day free trial, with a card up front.',
    'We decided to go with Stripe for payments',
    'Log that we dropped the free plan',
    'Note that we still need to pick a launch date',
    'Do a free trial, 14 days',
    'Have Ana own the launch email',
    'Teal.',
    'Thanks, and we’re going with teal',
    'We’re going with yearly billing only.',
    "We're keeping the free plan",
    'We’ll launch on June 3',
    'It’s teal, not blue',
    'Draft the launch email'
  ])
    assert.equal(mayTell(message), true, message)
})

test('the chat as the reads take it: your own, with your Bobbin’s lines marked', () => {
  const s = situationOf(
    {
      act: true,
      person: { id: 'me', name: 'Maya Chen' },
      projects: [
        {
          id: 'p1',
          name: 'Tally',
          linked: true,
          threads: [
            { id: 't1', name: 'Pricing', linked: true },
            { id: 't2', name: 'Launch', linked: false }
          ]
        },
        { id: 'p2', name: 'Harbor', linked: false, threads: [] }
      ]
    },
    'Let’s offer a 14-day free trial.',
    [
      { role: 'member', body: 'one' },
      { role: 'duet', body: 'two'.repeat(200) },
      { role: 'member', body: 'three' },
      { role: 'duet', body: 'four' },
      { role: 'member', body: 'five' },
      { role: 'duet', body: 'six' },
      { role: 'member', body: 'seven' }
    ]
  )
  assert.equal(s.mode, 'told')
  assert.equal(s.kind, 'own')
  assert.equal(s.person, 'Maya')
  assert.deepEqual(s.people, [])
  // The last six things said, each cut to 400 characters.
  assert.equal(s.before.length, 6)
  assert.deepEqual(s.before[0], { who: 'Maya', duet: true, body: 'two'.repeat(200).slice(0, 400) })
  assert.deepEqual(s.before[5], { who: 'Maya', body: 'seven' })
  assert.deepEqual(s.projects, [
    {
      id: 'p1',
      name: 'Tally',
      linked: true,
      threads: [
        { id: 't1', name: 'Pricing', linked: true },
        { id: 't2', name: 'Launch' }
      ]
    },
    { id: 'p2', name: 'Harbor', threads: [] }
  ])
})
