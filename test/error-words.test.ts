// Run with `npm test`. Checks that an error report carries no ids, email addresses or one-time codes.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plain, routeOf, wordsOf } from '../src/renderer/src/lib/error-words.ts'

test('ids and email addresses come out of an error’s words', () => {
  assert.equal(
    plain('No row 6dee0aa2-62bd-4474-a597-fa854ee6dd67 for sam@example.com.'),
    'No row :id for :email.'
  )
  assert.equal(
    plain("TypeError: Cannot read properties of undefined (reading 'name')"),
    "TypeError: Cannot read properties of undefined (reading 'name')"
  )
})

test('a page’s link keeps its shape and loses its ids and what follows a ?', () => {
  assert.equal(
    routeOf('#/p/a952ac94-6da1-4078-87d6-8f96c0082b23/t/6dee0aa2-62bd-4474-a597-fa854ee6dd67'),
    '#/p/:id/t/:id'
  )
  assert.equal(routeOf('#/join?code=abc123&email=sam@example.com'), '#/join')
  assert.equal(routeOf('#/today'), '#/today')
  assert.equal(routeOf(''), '#/')
  assert.equal(routeOf('#access_token=abc&refresh_token=def'), '')
  assert.equal(routeOf('#/allow&token=abc'), '#/allow')
  assert.equal(routeOf('#/' + 'x'.repeat(400)).length, 200)
})

test('something thrown says only its name, message and code', () => {
  assert.equal(
    wordsOf(new TypeError('x is not a function')).message,
    'TypeError: x is not a function'
  )
  assert.equal(wordsOf('It broke.').message, 'It broke.')
  assert.equal(
    wordsOf({ code: '42501', message: 'Not allowed.', details: 'what someone wrote' }).message,
    '42501: Not allowed.'
  )
  assert.equal(
    wordsOf({ body: 'what someone wrote' }).message,
    'Something that isn’t an error was thrown.'
  )
  assert.equal(wordsOf(undefined).message, 'Thrown: undefined')
})
