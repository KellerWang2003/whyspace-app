// Run with `npm test`. Small updates to the desktop app (src/main/screens/package.ts): only ones signed with
// Whyspace's key are used, and one that doesn't open gives way to the app's own screens.
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { gzipSync } from 'node:zlib'
import { BRIDGE } from '../src/main/screens/bridge.ts'
import {
  pack,
  packMatches,
  readNote,
  ScreensStore,
  signPack,
  unpack,
  type SignedNote
} from '../src/main/screens/package.ts'

const pair = (): {
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey']
  publicKey: string
} => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  return {
    privateKey: privateKey as never,
    publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
  }
}
const KEY = pair()
const OWN = { build: 100, bridge: 2 }

function folder(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'whyspace-screens-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function screens(t: TestContext, words: string): Buffer {
  const dir = folder(t)
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'index.html'), words)
  writeFileSync(join(dir, 'assets/app-1.js'), 'run()')
  writeFileSync(join(dir, 'assets/app-1.js.map'), '{}')
  return pack(dir)
}

const signed = (packed: Buffer, build: number, bridge = 1, key = KEY): SignedNote =>
  signPack(packed, { build, bridge }, key.privateKey as never)
const open = (dir: string, own = OWN, key = KEY.publicKey): ScreensStore =>
  new ScreensStore(dir, key, own)
const shown = (at: string | null): string | null =>
  at && readFileSync(join(at, 'index.html'), 'utf8')

test('a pack comes back as it went in, without source maps', (t) => {
  const files = unpack(screens(t, 'hello'))
  assert.deepEqual([...files.keys()].sort(), ['assets/app-1.js', 'index.html'])
  assert.equal(files.get('index.html')?.toString(), 'hello')
})

test('a pack that would write outside its folder is turned away', () => {
  for (const path of ['../evil.js', '/etc/evil', 'a/../../evil', '.hidden', 'a\\b', 'a//b'])
    assert.throws(() => unpack(gzipSync(JSON.stringify({ 'index.html': '', [path]: '' }))), path)
})

test('a note counts only with the right signature, over exactly what it says', (t) => {
  const note = signed(screens(t, 'hello'), 200)
  assert.equal(readNote(note, KEY.publicKey)?.build, 200)
  assert.equal(readNote(note, pair().publicKey), null)
  assert.equal(readNote(note, ''), null)
  assert.equal(
    readNote({ ...note, note: note.note.replace('"build":200', '"build":999') }, KEY.publicKey),
    null
  )
  assert.equal(readNote({ note: note.note }, KEY.publicKey), null)
  assert.equal(readNote(null, KEY.publicKey), null)
})

test('a pack that was changed no longer matches its note', (t) => {
  const packed = screens(t, 'hello')
  const note = readNote(signed(packed, 200), KEY.publicKey)!
  assert.ok(packMatches(note, packed))
  const changed = Buffer.from(packed)
  changed[40] ^= 1
  assert.ok(!packMatches(note, changed))
})

test('with nothing kept, the app shows its own screens', (t) => {
  const store = open(join(folder(t), 'none'))
  store.tidy()
  assert.equal(store.take(), null)
  assert.equal(store.waiting, false)
})

test('one that is kept shows the next time, and stays once its page is up', (t) => {
  const dir = folder(t)
  const packed = screens(t, 'new')
  const first = open(dir)
  assert.ok(first.keep(signed(packed, 200), packed))
  assert.ok(first.waiting)
  const next = open(dir)
  assert.equal(shown(next.take()), 'new')
  assert.ok(next.onTrial && !next.waiting)
  next.worked()
  for (let i = 0; i < 5; i++) {
    const again = open(dir)
    assert.equal(shown(again.take()), 'new')
    assert.ok(!again.onTrial)
  }
})

test('unsigned, changed, older and too-new ones are never kept', (t) => {
  const dir = folder(t)
  const packed = screens(t, 'new')
  const store = open(dir)
  assert.ok(!store.keep(signed(packed, 200, 1, pair()), packed))
  assert.ok(!store.keep(signed(packed, 200), screens(t, 'other')))
  assert.ok(!store.keep(signed(packed, 100), packed))
  assert.ok(!store.keep(signed(packed, 200, 3), packed))
  assert.equal(open(dir).take(), null)
})

test('one that never gets to its page is tried twice, then refused for good', (t) => {
  const dir = folder(t)
  const packed = screens(t, 'broken')
  open(dir).keep(signed(packed, 200), packed)
  assert.equal(shown(open(dir).take()), 'broken')
  assert.equal(shown(open(dir).take()), 'broken')
  const third = open(dir)
  assert.equal(third.take(), null)
  assert.ok(!third.keep(signed(packed, 200), packed))
  const fixed = screens(t, 'fixed')
  assert.ok(third.keep(signed(fixed, 300), fixed))
  assert.equal(shown(open(dir).take()), 'fixed')
})

test('one that fails to open is refused at once', (t) => {
  const dir = folder(t)
  const packed = screens(t, 'broken')
  const store = open(dir)
  store.keep(signed(packed, 200), packed)
  store.take()
  store.refuse()
  assert.equal(open(dir).take(), null)
  assert.ok(!open(dir).keep(signed(packed, 200), packed))
})

test('files changed on the computer are put right, and a changed pack is not used', (t) => {
  const dir = folder(t)
  const packed = screens(t, 'new')
  const store = open(dir)
  store.keep(signed(packed, 200), packed)
  const at = store.take()!
  store.worked()
  writeFileSync(join(at, 'index.html'), 'evil')
  assert.equal(shown(open(dir).take()), 'new')
  writeFileSync(join(dir, '200/pack'), screens(t, 'evil'))
  assert.equal(open(dir).take(), null)
})

test('a newer full release uses its own screens', (t) => {
  const dir = folder(t)
  const packed = screens(t, 'new')
  const store = open(dir)
  store.keep(signed(packed, 200), packed)
  store.take()
  store.worked()
  const later = open(dir, { build: 250, bridge: 2 })
  assert.equal(later.take(), null)
  later.tidy()
  assert.ok(!existsSync(join(dir, '200')))
})

test('a state file that cannot be read means the app’s own screens', (t) => {
  const dir = folder(t)
  writeFileSync(join(dir, 'state.json'), '{"using":')
  assert.equal(open(dir).take(), null)
})

// When this fails, the preload gained or lost a channel. If screens need it, raise BRIDGE in
// src/main/screens/bridge.ts so apps without it wait for a full release. Either way, write the new list here.
test('the preload’s channels are the ones this BRIDGE number stands for', () => {
  const preload = readFileSync(new URL('../src/preload/index.ts', import.meta.url), 'utf8')
  const channels = [...new Set(preload.match(/'(?:app|overlay|updates):[a-z-]+'/g))]
    .map((c) => c.slice(1, -1))
    .sort()
  assert.deepEqual(
    { bridge: BRIDGE, channels },
    {
      bridge: 1,
      channels: CHANNELS
    }
  )
})

const CHANNELS = [
  'app:link',
  'app:navigate',
  'app:take-links',
  'app:wheel',
  'app:wheel-watch',
  'overlay:alert',
  'overlay:drag',
  'overlay:fold',
  'overlay:open',
  'overlay:open-app',
  'overlay:out',
  'overlay:pill',
  'overlay:reload',
  'overlay:set-mode',
  'overlay:size',
  'overlay:state',
  'overlay:status',
  'updates:alive',
  'updates:install',
  'updates:state'
]
