// `npm run screens:key`: makes the key that signs small updates (src/main/screens/). The private half goes straight
// into this Mac's keychain and is never shown or written to a file; the public half goes into
// src/main/screens/key.ts, to commit. Run it once. A second run changes nothing: apps out there only know the first
// key, so a new one would leave them without small updates until their next full release.
import { execFileSync, spawnSync } from 'node:child_process'
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SERVICE, ACCOUNT, privateKeyText } from './screens-keychain.mjs'

if (process.platform !== 'darwin')
  throw new Error('This keeps the key in a Mac keychain, so run it on a Mac.')

let secret = privateKeyText()
if (secret) console.log('The key is already in your keychain, so it stays.')
else {
  const { privateKey } = generateKeyPairSync('ed25519')
  secret = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
  // Through stdin, so the key never shows in the list of running programs.
  const added = spawnSync('security', ['-i'], {
    input: `add-generic-password -a ${ACCOUNT} -s ${SERVICE} -l "Whyspace small updates key" -w ${secret}\n`,
    encoding: 'utf8'
  })
  if (added.status !== 0 || privateKeyText() !== secret)
    throw new Error('The keychain didn’t take the key. Unlock it and run this again.')
  console.log(`Made the key. It’s in your keychain as ${SERVICE}.`)
}

const publicKey = createPublicKey(
  createPrivateKey({ key: Buffer.from(secret, 'base64'), format: 'der', type: 'pkcs8' })
)
  .export({ format: 'der', type: 'spki' })
  .toString('base64')
const file = fileURLToPath(new URL('../src/main/screens/key.ts', import.meta.url))
const before = readFileSync(file, 'utf8')
const after = before.replace(/SCREENS_KEY = '[^']*'/, `SCREENS_KEY = '${publicKey}'`)
if (after === before) console.log('src/main/screens/key.ts already has its public half.')
else {
  writeFileSync(file, after)
  console.log('Wrote its public half into src/main/screens/key.ts. Commit that file.')
}
execFileSync('git', ['--no-pager', 'diff', '--stat', '--', file], { stdio: 'inherit' })
