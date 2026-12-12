// Run with `npm test`. Checks how a decision's words read as they change: the old ones gone, the new ones added.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rewording } from '../src/renderer/src/lib/rewording.ts'

test('a changed value reads as the old word, then the new one', () => {
  assert.deepEqual(rewording('Charge $12 a month', 'Charge $15 a month'), [
    { text: 'Charge ' },
    { text: '$12 ', gone: true },
    { text: '$15 ', added: true },
    { text: 'a month' }
  ])
})

test('an exception written into its rule is only the words it adds', () => {
  assert.deepEqual(
    rewording(
      'Use the brand blue on every button',
      'Use the brand blue on every button, except Delete account, which is red'
    ),
    [
      { text: 'Use the brand blue on every button, ' },
      { text: 'except Delete account, which is red', added: true }
    ]
  )
})

test('punctuation at the end of a word is no change', () => {
  assert.deepEqual(rewording('Ship it on Friday.', 'Ship it on Friday'), [
    { text: 'Ship it on Friday' }
  ])
})

test('the same words read as they are', () => {
  assert.deepEqual(rewording('Use Stripe', 'Use Stripe'), [{ text: 'Use Stripe' }])
  assert.deepEqual(rewording('', 'Use Stripe'), [{ text: 'Use Stripe', added: true }])
})
