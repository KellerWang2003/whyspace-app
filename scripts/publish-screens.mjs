// `npm run screens:publish`: puts up a small update, the screens alone, for every installed desktop app
// (src/main/screens/). Run it on an up-to-date main. It builds the screens, signs them with the key in this Mac's
// keychain (./screens-key.mjs), checks the result the way the app does, asks, and uploads to the `screens` release on
// whyspace-site. `npm run screens:pack` stops before asking, and leaves the files in dist/screens.
//
// To take one back, revert its commit on main and publish again: an app only ever takes newer code.
import { execFileSync, spawnSync } from 'node:child_process'
import { createPrivateKey } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { BRIDGE } from '../src/main/screens/bridge.ts'
import { SCREENS_KEY } from '../src/main/screens/key.ts'
import {
  pack,
  packMatches,
  packName,
  readNote,
  signPack,
  unpack
} from '../src/main/screens/package.ts'
import { privateKeyText } from './screens-keychain.mjs'

const REPO = 'KellerWang2003/whyspace-site'
const TAG = 'screens'
const packOnly = process.argv.includes('--pack-only')
const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const stop = (why) => {
  console.error(`\n${why}`)
  process.exit(1)
}

if (!SCREENS_KEY)
  stop('There’s no key yet. Run `npm run screens:key` and commit src/main/screens/key.ts.')
const secret = privateKeyText()
if (!secret) stop('The private key isn’t in this Mac’s keychain, so nothing can be signed here.')

// What goes out is always code on main, so it can be found again and the next one is always newer.
if (!packOnly) {
  if (git('status', '--porcelain', '--untracked-files=no'))
    stop('There are changes that aren’t committed. Publish from a clean main.')
  git('fetch', 'origin', 'main')
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'FETCH_HEAD'))
    stop('This isn’t the newest main. Switch to it and pull first.')
}

execFileSync('npm', ['run', 'build'], { stdio: 'inherit' })

const packed = pack(join(root, 'out/renderer'))
const files = unpack(packed)
// Without .env.local the build still works, but every app that took it would only say what's missing.
const scripts = [...files]
  .filter(([path]) => path.endsWith('.js'))
  .map(([, data]) => data.toString('utf8'))
if (
  !scripts.some(
    (s) => /sb_publishable_[\w-]{10,}/.test(s) && /https:\/\/[a-z0-9]{15,}\.supabase\.co/.test(s)
  )
)
  stop('The screens were built without Supabase’s address and key. Check .env.local.')

const build = Number(git('show', '-s', '--format=%ct', 'HEAD'))
const signed = signPack(
  packed,
  { build, bridge: BRIDGE },
  createPrivateKey({ key: Buffer.from(secret, 'base64'), format: 'der', type: 'pkcs8' })
)
const note = readNote(signed, SCREENS_KEY)
if (!note || !packMatches(note, packed))
  stop('The key in the keychain isn’t the one in src/main/screens/key.ts.')

const out = join(root, 'dist/screens')
if (existsSync(out)) rmSync(out, { recursive: true })
mkdirSync(out, { recursive: true })
writeFileSync(join(out, packName(build)), packed)
writeFileSync(join(out, 'screens.json'), JSON.stringify(signed))
if (JSON.parse(readFileSync(join(out, 'screens.json'), 'utf8')).note !== signed.note)
  stop('The note didn’t save.')

console.log(`
Small update ${build} (${new Date(build * 1000).toLocaleString()})
  Code    ${git('log', '-1', '--format=%h %s')}
  Size    ${(packed.length / 1024 / 1024).toFixed(1)} MB, ${files.size} files
  Needs   Mac side ${BRIDGE} or newer
  Files   dist/screens`)
if (packOnly) process.exit(0)

const ask = createInterface({ input: process.stdin, output: process.stdout })
const said = await ask.question('\nSend it to every installed app? Type yes: ')
ask.close()
if (said.trim().toLowerCase() !== 'yes') stop('Nothing was sent.')

const gh = (...args) => execFileSync('gh', [...args, '-R', REPO], { stdio: 'inherit' })
// A pre-release, so it's never the newest release: that one is the whole app, for updates and whyspace.app/download.
if (spawnSync('gh', ['release', 'view', TAG, '-R', REPO]).status !== 0)
  gh(
    'release',
    'create',
    TAG,
    '--prerelease',
    '--latest=false',
    '--title',
    'Small updates',
    '--notes',
    'New screens for the Whyspace app, which gets them on its own. To download Whyspace, use the latest release.'
  )
// The note goes last: until it's there, apps still read the one before.
gh('release', 'upload', TAG, join(out, packName(build)), '--clobber')
gh('release', 'upload', TAG, join(out, 'screens.json'), '--clobber')
console.log(
  '\nIt’s up. Apps look 10 seconds after opening and every 4 hours, then show Reload to update.'
)
