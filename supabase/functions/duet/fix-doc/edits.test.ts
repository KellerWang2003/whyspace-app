// Checks for Update with Bobbin, without Claude. Run them with Node:
//   node --test "supabase/functions/duet/fix-doc/*.test.ts"
// They check what Claude is asked and how its edits go into the doc: every edit must find its
// passage exactly once, and pictures stay. Whether the real model makes the right edits is what the
// cases on the testing page (#/test) are for.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SCHEMA, VERSION } from './prompt.ts'
import { applyEdits, editsIn, fixQuestion, noteOf, type Behind } from './edits.ts'

const price: Behind = {
  id: 'd1',
  title: 'Charge $15 a month, with no free plan',
  why: null,
  was: 'Charge $12 a month',
  still_says: 'Still says $12 a month'
}

const DOC = `# Pricing

Tally costs $12 a month, billed yearly.

![The pricing table](pictures/p1/abc.png)

| Plan | Price |
| --- | --- |
| Pro | $12 a month |`

test('the prompt has a version and a schema that names every field', () => {
  assert.match(VERSION, /^fix-doc-\d+$/)
  assert.deepEqual(SCHEMA.required, ['edits'])
  assert.deepEqual(SCHEMA.properties.edits.items.required, ['find', 'replace'])
})

test('the question gives each decision with what the doc still says, then the doc as it is', () => {
  const q = fixQuestion('Pricing page copy', DOC, [price], 'k3y')
  assert.match(q, /1\. Decision: Charge \$15 a month, with no free plan/)
  assert.match(q, /Before it changed, it said: Charge \$12 a month/)
  assert.match(q, /The doc still says \$12 a month\./)
  // The doc goes in character for character, so a passage Claude copies can be found.
  assert.ok(q.includes(`=== doc k3y ===\n${DOC}\n=== end of doc k3y ===`))
})

test('edits go in, in order, each where its passage is', () => {
  const text = applyEdits(DOC, [
    { find: 'Tally costs $12 a month', replace: 'Tally costs $15 a month' },
    { find: '| Pro | $12 a month |', replace: '| Pro | $15 a month |' }
  ])
  assert.equal(
    text,
    DOC.replace('Tally costs $12', 'Tally costs $15').replace('| Pro | $12', '| Pro | $15')
  )
})

test('an edit whose passage isn’t there exactly once changes nothing', () => {
  assert.equal(applyEdits(DOC, [{ find: 'costs $13', replace: 'costs $15' }]), null)
  assert.equal(applyEdits(DOC, [{ find: '$12 a month', replace: '$15 a month' }]), null)
  // The first one went in, but the second can't: nothing is changed at all.
  assert.equal(
    applyEdits(DOC, [
      { find: 'Tally costs $12', replace: 'Tally costs $15' },
      { find: 'not in the doc', replace: 'x' }
    ]),
    null
  )
})

test('an edit that takes away a picture changes nothing', () => {
  assert.equal(
    applyEdits(DOC, [{ find: '![The pricing table](pictures/p1/abc.png)', replace: '' }]),
    null
  )
  assert.notEqual(
    applyEdits(DOC, [{ find: 'billed yearly.', replace: 'billed yearly, with no free plan.' }]),
    null
  )
})

test('only whole edits are read from the answer', () => {
  assert.equal(editsIn(null), null)
  assert.equal(editsIn({ edits: 'none' }), null)
  assert.deepEqual(
    editsIn({
      edits: [
        { find: 'a', replace: 'b' },
        { find: '', replace: 'b' },
        { find: 'c' },
        { find: 'd', replace: '' }
      ]
    }),
    [
      { find: 'a', replace: 'b' },
      { find: 'd', replace: '' }
    ]
  )
})

test('the version’s note names the decision it follows now', () => {
  assert.equal(noteOf([price]), 'Updated to follow “Charge $15 a month, with no free plan”')
  assert.equal(noteOf([price, { ...price, id: 'd2' }]), 'Updated to follow 2 decisions')
  assert.ok(noteOf([{ ...price, title: 'x'.repeat(400) }]).length <= 200)
})
