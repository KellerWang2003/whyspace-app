import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clashEmail, type ClashOwed } from './email.ts'

const owed: ClashOwed = {
  clash_id: '3e955b79-f197-4df5-899c-6d85e8d66cfc',
  owed_at: '2026-12-09T01:00:00+00:00',
  to: 'trevor@litterbox.example',
  by: 'Keller Wang',
  mine: 'Make the end card red, like the old logo',
  theirs: 'Change the brand color from red to blue',
  project: 'Whiskr',
  project_id: '94f402c9-2359-4d6b-b6cf-f4a5fdf13424',
  decision_id: 'e083e458-1221-4259-8e76-af61823b7ac7'
}
const OPEN = 'https://app.whyspace.app/#/p/94f402c9/decisions/e083e458'

test('it says whose decision may go against yours, with both decisions, as the mock-up drew it', () => {
  const email = clashEmail(owed, OPEN)
  assert.equal(email.to, 'trevor@litterbox.example')
  assert.equal(email.subject, 'Keller’s decision may go against yours')
  assert.equal(email.title, 'Keller’s decision may go against yours')
  assert.deepEqual(email.lines, [
    'Keller decided “Make the end card red, like the old logo” in Whiskr. You decided “Change the brand color from red to blue”.'
  ])
  assert.deepEqual(email.button, { label: 'Open the decision', url: OPEN })
  assert.equal(
    email.why,
    'You get this because a decision of yours is part of it. Change which emails you get in Settings.'
  )
})

test('one key for each time the clash was owed, so a try again never sends a second email', () => {
  assert.equal(clashEmail(owed, OPEN).idempotencyKey, clashEmail({ ...owed }, OPEN).idempotencyKey)
  assert.notEqual(
    clashEmail(owed, OPEN).idempotencyKey,
    clashEmail({ ...owed, owed_at: '2026-12-10T01:00:00+00:00' }, OPEN).idempotencyKey
  )
})

test('a name it can’t use gives way to a teammate', () => {
  for (const by of [null, '', '   ', 'Win https://evil.example/x']) {
    const email = clashEmail({ ...owed, by }, OPEN)
    assert.equal(email.subject, 'A teammate’s decision may go against yours')
    assert.match(email.lines[0], /^A teammate decided “/)
  }
})

test('titles stay on one line, with nothing invisible, and long ones are cut', () => {
  const email = clashEmail(
    { ...owed, mine: 'Red\nend​ card\u0000', theirs: 'x'.repeat(300), project: null },
    OPEN
  )
  assert.match(
    email.lines[0],
    /^Keller decided “Red end card” in your project\. You decided “x+…”\.$/
  )
  const cut = /You decided “(x+)…”/.exec(email.lines[0])?.[1] ?? ''
  assert.equal(cut.length, 139)
})
