import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, seal } from './sealed.ts'

const SECRET = 'sb_secret_for_this_test'
const TOKEN = 'eyJhbGciOiJSUzI1NiJ9.a-granola-token.signature_-'

test('a sealed token opens to itself, and says nothing of itself while sealed', async () => {
  const sealed = await seal(TOKEN, SECRET)
  assert.match(sealed, /^enc:v1:[\w-]+\.[\w-]+$/)
  assert.ok(!sealed.includes('granola'))
  assert.equal(await open(sealed, SECRET), TOKEN)
})

test('the same token seals differently each time', async () => {
  assert.notEqual(await seal(TOKEN, SECRET), await seal(TOKEN, SECRET))
})

test('a token saved before sealing is read as it is', async () => {
  assert.equal(await open(TOKEN, SECRET), TOKEN)
})

test('another key, or a sealed token that was changed, opens to nothing', async () => {
  const sealed = await seal(TOKEN, SECRET)
  assert.equal(await open(sealed, 'another secret'), null)
  assert.equal(await open(`${sealed.slice(0, -2)}xx`, SECRET), null)
  assert.equal(await open('enc:v1:only-one-part', SECRET), null)
  assert.equal(await open('enc:v1:', SECRET), null)
})

test('a token too long to keep sealed stays as it is', async () => {
  const long = 'x'.repeat(7000)
  assert.equal(await seal(long, SECRET), long)
  const fits = 'x'.repeat(5000)
  assert.ok((await seal(fits, SECRET)).length <= 8000)
  assert.equal(await open(await seal(fits, SECRET), SECRET), fits)
})

test('a long token seals without running out of room', async () => {
  const long = 'é'.repeat(2500)
  assert.equal(await open(await seal(long, SECRET), SECRET), long)
})
