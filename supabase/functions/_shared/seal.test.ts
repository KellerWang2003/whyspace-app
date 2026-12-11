import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sealer } from './seal.ts'
import { open as granolaOpen, seal as granolaSeal } from '../granola/sealed.ts'

const SECRET = 'sb_secret_for_this_test'
const TOKEN = 'ya29.a-google-token_with-parts'
const drive = sealer('drive')

test('a sealed token opens to itself, and says nothing of itself while sealed', async () => {
  const sealed = await drive.seal(TOKEN, SECRET)
  assert.match(sealed, /^enc:v1:[\w-]+\.[\w-]+$/)
  assert.ok(!sealed.includes('ya29'))
  assert.equal(await drive.open(sealed, SECRET), TOKEN)
})

test('each use has its own key', async () => {
  const sealed = await drive.seal(TOKEN, SECRET)
  assert.equal(await sealer('granola').open(sealed, SECRET), null)
  assert.equal(await drive.open(await sealer('other').seal(TOKEN, SECRET), SECRET), null)
})

test("the use 'granola' opens what Granola's function sealed, and the other way round", async () => {
  const granola = sealer('granola')
  assert.equal(await granola.open(await granolaSeal(TOKEN, SECRET), SECRET), TOKEN)
  assert.equal(await granolaOpen(await granola.seal(TOKEN, SECRET), SECRET), TOKEN)
})

test('another key, or a sealed token that was changed, opens to nothing', async () => {
  const sealed = await drive.seal(TOKEN, SECRET)
  assert.equal(await drive.open(sealed, 'another secret'), null)
  assert.equal(await drive.open(`${sealed.slice(0, -2)}xx`, SECRET), null)
  assert.equal(await drive.open('enc:v1:', SECRET), null)
})

test('a token saved before sealing is read as it is, and one too long to seal stays as it is', async () => {
  assert.equal(await drive.open(TOKEN, SECRET), TOKEN)
  const long = 'x'.repeat(7000)
  assert.equal(await drive.seal(long, SECRET), long)
})
