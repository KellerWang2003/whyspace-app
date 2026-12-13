import { createHash, createPublicKey, sign, verify, type KeyObject } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

// Small updates (Keller, Dec 12): the screens alone, about 2 MB, in place of the whole 219 MB app. This file is the
// part that knows no Electron: what a small update is, how it's signed and checked, and which one the app uses. It's
// shared by the app (./index.ts), `npm run screens:publish` and test/screens.test.ts.
//
// A small update is two files: the screens, packed into one, and a note about them with a signature. The note holds
// the pack's fingerprint, so the signature covers both, and nothing is used before both are checked.

export type Note = {
  // When its code was committed, in seconds, so a newer one is always a higher number.
  build: number
  // What it needs from the Mac side (./bridge.ts).
  bridge: number
  // The pack: its name beside the note, its size, and its fingerprint.
  file: string
  size: number
  sha256: string
}
// The note as the exact text that was signed, and the signature.
export type SignedNote = { note: string; signature: string }

// Far more than the screens need. A pack over it, or one that unpacks past it, is turned away.
export const MAX_PACK = 40 * 1024 * 1024
const MAX_UNPACKED = 150 * 1024 * 1024

const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex')
export const packName = (build: number): string => `screens-${build}.pack`

// Only plain paths inside the folder: no .., no absolute ones, nothing hidden.
const SAFE_PATH = /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/

export function pack(dir: string): Buffer {
  const files: Record<string, string> = {}
  const walk = (at: string): void => {
    for (const entry of readdirSync(join(dir, at), { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : 1
    )) {
      const path = at ? `${at}/${entry.name}` : entry.name
      if (entry.name.startsWith('.') || entry.name.endsWith('.map')) continue
      if (entry.isDirectory()) walk(path)
      else if (!SAFE_PATH.test(path)) throw new Error(`A file's name can't be packed: ${path}`)
      else files[path] = readFileSync(join(dir, path)).toString('base64')
    }
  }
  walk('')
  if (!files['index.html']) throw new Error(`No index.html in ${dir}`)
  return gzipSync(JSON.stringify(files), { level: 9 })
}

export function unpack(packed: Buffer): Map<string, Buffer> {
  const text = gunzipSync(packed, { maxOutputLength: MAX_UNPACKED }).toString('utf8')
  const files = new Map<string, Buffer>()
  for (const [path, data] of Object.entries(JSON.parse(text) as Record<string, unknown>)) {
    if (!SAFE_PATH.test(path) || typeof data !== 'string') throw new Error('Not a pack of screens')
    files.set(path, Buffer.from(data, 'base64'))
  }
  if (!files.has('index.html')) throw new Error('Not a pack of screens')
  return files
}

export function signPack(
  packed: Buffer,
  about: Pick<Note, 'build' | 'bridge'>,
  privateKey: KeyObject
): SignedNote {
  const note = JSON.stringify({
    build: about.build,
    bridge: about.bridge,
    file: packName(about.build),
    size: packed.length,
    sha256: sha256(packed)
  } satisfies Note)
  return { note, signature: sign(null, Buffer.from(note), privateKey).toString('base64') }
}

// The note, when it was signed with the key and says everything it should; otherwise null.
export function readNote(signed: unknown, publicKey: string): Note | null {
  if (!publicKey || !signed || typeof signed !== 'object') return null
  const { note, signature } = signed as Partial<SignedNote>
  if (typeof note !== 'string' || typeof signature !== 'string') return null
  try {
    const key = createPublicKey({
      key: Buffer.from(publicKey, 'base64'),
      format: 'der',
      type: 'spki'
    })
    if (key.asymmetricKeyType !== 'ed25519') return null
    if (!verify(null, Buffer.from(note), key, Buffer.from(signature, 'base64'))) return null
    const n = JSON.parse(note) as Note
    const whole = [n.build, n.bridge, n.size].every((x) => Number.isSafeInteger(x) && x > 0)
    if (!whole || n.size > MAX_PACK || n.file !== packName(n.build)) return null
    return typeof n.sha256 === 'string' ? n : null
  } catch {
    return null
  }
}

export const packMatches = (note: Note, packed: Buffer): boolean =>
  packed.length === note.size && sha256(packed) === note.sha256

type Saved = {
  // The small update in use. `tries` counts the times it opened before its page said it's up (`works`).
  using?: { build: number; tries: number; works: boolean }
  // One that's downloaded, taken the next time the app opens or on Reload.
  next?: number
  // Ones that didn't work here, never taken again.
  refused: number[]
}

// One that twice doesn't get as far as its page is refused. Once can be someone quitting right away.
const TRIES = 2

// The small updates kept on this computer, in the app's own folder. The app always has the screens it came with, and
// goes back to them whenever the ones here can't be used.
export class ScreensStore {
  private saved: Saved
  private readonly dir: string
  private readonly publicKey: string
  private readonly own: { build: number; bridge: number }

  constructor(dir: string, publicKey: string, own: { build: number; bridge: number }) {
    this.dir = dir
    this.publicKey = publicKey
    this.own = own
    this.saved = { refused: [] }
    try {
      const saved = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as Partial<Saved>
      const { using, next, refused } = saved
      this.saved = {
        using:
          using && Number.isSafeInteger(using.build)
            ? { build: using.build, tries: Number(using.tries) || 0, works: using.works === true }
            : undefined,
        next: Number.isSafeInteger(next) ? next : undefined,
        refused: Array.isArray(refused) ? refused.filter((b) => Number.isSafeInteger(b)) : []
      }
    } catch {
      // Nothing kept yet, or a file that can't be read: start from the app's own screens.
    }
  }

  get waiting(): boolean {
    return this.saved.next !== undefined
  }

  // Whether its page still has to say it's up.
  get onTrial(): boolean {
    return Boolean(this.saved.using && !this.saved.using.works)
  }

  // Whether a note is for something newer than everything here that this app can run.
  wants(note: Note): boolean {
    const newest = Math.max(this.own.build, this.saved.using?.build ?? 0, this.saved.next ?? 0)
    return (
      note.build > newest &&
      note.bridge <= this.own.bridge &&
      !this.saved.refused.includes(note.build)
    )
  }

  // Keeps one that was downloaded, for the next time the app opens. Says whether it did.
  keep(signed: SignedNote, packed: Buffer): boolean {
    const note = readNote(signed, this.publicKey)
    if (!note || !this.wants(note) || !packMatches(note, packed)) return false
    unpack(packed)
    const home = join(this.dir, String(note.build))
    rmSync(home, { recursive: true, force: true })
    mkdirSync(home, { recursive: true })
    writeFileSync(join(home, 'pack'), packed)
    writeFileSync(join(home, 'note.json'), JSON.stringify(signed))
    this.save({ ...this.saved, next: note.build })
    return true
  }

  // The folder of screens to show, or null for the app's own. Everything is checked again each time, and the files
  // are written out fresh, so one that was changed or damaged on the computer is never shown.
  take(): string | null {
    const { next, refused } = this.saved
    let using = this.saved.using
    if (next !== undefined) using = { build: next, tries: 0, works: false }
    if (!using) return null
    if (!using.works) using = { ...using, tries: using.tries + 1 }
    if (using.tries > TRIES && !using.works) {
      this.save({ refused: [...refused, using.build] })
      return null
    }
    try {
      const home = join(this.dir, String(using.build))
      const note = readNote(
        JSON.parse(readFileSync(join(home, 'note.json'), 'utf8')),
        this.publicKey
      )
      const packed = readFileSync(join(home, 'pack'))
      // A full release that's newer, or older than it needs, uses its own screens.
      if (
        !note ||
        note.build !== using.build ||
        note.build <= this.own.build ||
        note.bridge > this.own.bridge ||
        !packMatches(note, packed)
      )
        throw new Error('Not usable')
      const files = join(home, 'files')
      rmSync(files, { recursive: true, force: true })
      for (const [path, data] of unpack(packed)) {
        mkdirSync(dirname(join(files, path)), { recursive: true })
        writeFileSync(join(files, path), data)
      }
      // Counted before its page opens: one that takes the app down with it has still had its try.
      this.save({ using, refused })
      return files
    } catch {
      this.save({ refused })
      return null
    }
  }

  // Its page is up: it stays.
  worked(): void {
    const { using } = this.saved
    if (using && !using.works) this.save({ ...this.saved, using: { ...using, works: true } })
  }

  // It broke while opening: never again.
  refuse(): void {
    const { using, next, refused } = this.saved
    if (using) this.save({ next, refused: [...refused, using.build] })
  }

  // Clears out what's no longer used. Only as the app opens: until then a page may still be reading its files.
  tidy(): void {
    if (!existsSync(this.dir)) return
    const keep = [this.saved.using?.build, this.saved.next].map(String)
    for (const entry of readdirSync(this.dir, { withFileTypes: true }))
      if (entry.isDirectory() && !keep.includes(entry.name))
        rmSync(join(this.dir, entry.name), { recursive: true, force: true })
  }

  private save(saved: Saved): void {
    this.saved = { ...saved, refused: [...new Set(saved.refused)].slice(-20) }
    mkdirSync(this.dir, { recursive: true })
    // Written beside and moved into place, so a quit halfway never leaves half a file.
    const file = join(this.dir, 'state.json')
    writeFileSync(`${file}.new`, JSON.stringify(this.saved))
    renameSync(`${file}.new`, file)
  }
}
