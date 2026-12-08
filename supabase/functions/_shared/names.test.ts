import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plainName } from './names.ts'

test('a plain name stays as it is', () => {
  assert.equal(plainName('Litterbox Labs', 'a workspace'), 'Litterbox Labs')
  assert.equal(plainName('  Ana   María  ', 'Someone'), 'Ana María')
  assert.equal(plainName('cal.com', 'a workspace'), 'cal.com')
  assert.equal(plainName('Q4 2026: v1.0.1', 'a project'), 'Q4 2026: v1.0.1')
})

test('a name with a link gives way', () => {
  assert.equal(plainName('Win a prize https://evil.example/x', 'a workspace'), 'a workspace')
  assert.equal(plainName('www.evil.example', 'a workspace'), 'a workspace')
  assert.equal(plainName('go to evil.example/claim now', 'Someone'), 'Someone')
  assert.equal(plainName('HTTP://EVIL.EXAMPLE', 'Someone'), 'Someone')
})

test('nothing invisible, one line, and not too long', () => {
  assert.equal(plainName('Ana​\nLee\u0000', 'Someone'), 'Ana Lee')
  const long = plainName('x'.repeat(200), 'a workspace')
  assert.equal(long.length, 60)
  assert.ok(long.endsWith('…'))
})

test('no name at all gives way', () => {
  assert.equal(plainName('', 'Someone'), 'Someone')
  assert.equal(plainName('   ', 'Someone'), 'Someone')
  assert.equal(plainName(null, 'Someone'), 'Someone')
})
