// Pictures in docs (Keller, Dec 6). A doc an AI tool saves can show pictures: a chart or diagram
// it drew (SVG), a screenshot it has (base64), or a picture already on the web. Each one is stored
// in Whyspace's doc-pictures store, beside the project, and the doc's text points at the stored
// copy as pictures/<project>/<sha256>.<ext>, the file's own path in the store, so wherever the text is shown
// it says which picture it is. The app shows that copy and never loads a picture from another
// site, so nobody's browser tells a stranger who opened the doc.
//
// The tool's token can't write to the store by itself: connector_reserve_pictures checks the tool
// and the project, and names the paths it may add for a few minutes (supabase/migrations:
// doc_pictures). A file's name is its content, so the same picture saved twice is one file.
import { createHash } from 'node:crypto'
import { lookup, type LookupAddress } from 'node:dns'
import { request, type RequestOptions } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { Readable } from 'node:stream'
import { SUPABASE_KEY, SUPABASE_URL } from './env.js'
import { PROBLEMS } from './words.js'
import { Refusal, call } from './whyspace.js'

export const STORE = 'doc-pictures'
/** The most pictures a doc stores at once. */
export const MAX_PICTURES = 12
/** The most one picture can be, as the store takes it. */
export const MAX_BYTES = 5 * 1024 * 1024
/** The most a tool can send in pictures with one call: Vercel takes 4.5 MB a request. */
export const MAX_SENT_BYTES = 3 * 1024 * 1024
const MAX_SVG_CHARS = 1_000_000
const FETCH_MS = 10_000

type Kind = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | 'image/svg+xml'
const EXT: Record<Kind, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg'
}

/** A picture the tool sent with a doc, under the name the text uses for it. */
export type PictureIn = { name: string; svg?: string | null; base64?: string | null }

type Picture = { bytes: Buffer; kind: Kind; sha: string }

// Addresses that aren't the web as everyone can reach it: this machine, private networks, the
// address a cloud keeps its own settings at (169.254.169.254), and the ranges set aside.
const NOT_PUBLIC = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3]
] as const)
  NOT_PUBLIC.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [
  ['::', 127], // unspecified and loopback
  ['64:ff9b::', 96], // an IPv4 address behind a translator
  ['fc00::', 7], // private
  ['fe80::', 10], // this link only
  ['ff00::', 8] // many at once
] as const)
  NOT_PUBLIC.addSubnet(net, bits, 'ipv6')

/** Whether an address is on the web as everyone can reach it. */
export function isPublicAddress(address: string): boolean {
  const kind = isIP(address)
  if (kind === 4) return !NOT_PUBLIC.check(address, 'ipv4')
  if (kind !== 6) return false
  // An IPv4 address written as IPv6 (::ffff:10.0.0.1) is judged as the IPv4 address it is.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)
  if (mapped) return !NOT_PUBLIC.check(mapped[1], 'ipv4')
  if (/^::ffff:/i.test(address)) return false
  return !NOT_PUBLIC.check(address, 'ipv6')
}

type Looked = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void

/**
 * Finds a name's addresses for the connection itself, and turns the name away when any of them
 * isn't public. The check and the connection use the same answer, so a name can't point somewhere
 * public for the check and at a private network a moment later.
 */
export function publicLookup(
  host: string,
  options: { all?: boolean },
  done: Looked,
  find: typeof lookup = lookup
): void {
  find(host, { all: true }, (error, addresses) => {
    if (error) return done(error, [])
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address)))
      return done(new Error(`${host} isn't on the public web.`), [])
    if (options.all) done(null, addresses)
    else done(null, addresses[0].address, addresses[0].family)
  })
}

/**
 * One GET over https, answered like fetch answers. It never follows a link on, and it connects
 * only where publicLookup lets it. `how` is for the tests, which stand in for DNS.
 */
export function httpsGet(
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
  how: RequestOptions = {}
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    const asked = request(
      url,
      { lookup: publicLookup, ...how, method: 'GET', headers: init.headers, signal: init.signal },
      (answer) => {
        const status = answer.statusCode ?? 502
        const headers = new Headers()
        for (const [name, value] of Object.entries(answer.headers))
          if (value !== undefined)
            headers.set(name, Array.isArray(value) ? value.join(', ') : value)
        // An answer that only points elsewhere is read for where it points. One with nothing
        // in it, or a status fetch has no answer for, counts as no picture.
        if (status >= 300 && status < 400) {
          answer.resume()
          return resolve(new Response(null, { status, headers }))
        }
        if (status < 200 || status === 204 || status === 205 || status > 599) {
          answer.resume()
          return resolve(new Response(null, { status: 502 }))
        }
        resolve(
          new Response(Readable.toWeb(answer) as ReadableStream<Uint8Array>, { status, headers })
        )
      }
    )
    asked.on('error', reject)
    asked.end()
  })
}

/** The way out to the web, apart so the tests can stand in for it. */
export const web = {
  fetch: (
    url: string,
    init: { signal: AbortSignal; headers: Record<string, string> }
  ): Promise<Response> => httpsGet(url, init)
}

// ![what it shows](target "title"). The target can sit in <...>.
const IMAGE = /!\[([^\]\n]*)\]\(\s*(<[^>\n]*>|[^\s()]+)(\s+"[^"\n]*")?\s*\)/g
/** Already stored in Whyspace: kept as it is. */
export const STORED = /^pictures\/[0-9a-f-]{36}\/[0-9a-f]{64}\.(png|jpg|webp|gif|svg)$/

const targetOf = (raw: string): string => raw.replace(/^<|>$/g, '').trim()

/** What kind of picture these bytes are, by how they start, or null. */
export function kindOf(bytes: Buffer): Kind | null {
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg'
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('latin1')))
    return 'image/gif'
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'image/webp'
  const start = bytes
    .subarray(0, 2048)
    .toString('utf8')
    .replace(/^\uFEFF/, '')
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(start))
    return 'image/svg+xml'
  return null
}

/**
 * An SVG Whyspace will keep, or null. Pictures are only ever drawn as pictures, where nothing in an
 * SVG runs, but a stored file can be opened on its own too, so nothing that could run or reach
 * elsewhere goes in.
 */
export function safeSvg(text: string): string | null {
  const svg = text.replace(/^\uFEFF/, '').trim()
  if (!svg || svg.length > MAX_SVG_CHARS) return null
  if (kindOf(Buffer.from(svg.slice(0, 2048))) !== 'image/svg+xml') return null
  if (!/<\/svg>\s*$/i.test(svg)) return null
  if (
    /<(script|foreignObject|iframe|embed|object|audio|video|handler|listener)\b/i.test(svg) ||
    /\son[a-z]+\s*=/i.test(svg) ||
    /javascript:|data:text\/html/i.test(svg) ||
    /(?:xlink:)?href\s*=\s*["']\s*(?!#)/i.test(svg) ||
    /url\(\s*["']?\s*(?!#)/i.test(svg) ||
    /@import/i.test(svg) ||
    /<!ENTITY/i.test(svg)
  )
    return null
  // A picture of an SVG needs to say it is one.
  return /<svg[^>]*\sxmlns\s*=/i.test(svg)
    ? svg
    : svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"')
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

function picture(bytes: Buffer, name: string): Picture {
  if (!bytes.length) throw new Refusal('refused', PROBLEMS.pictureKind(name))
  if (bytes.length > MAX_BYTES) throw new Refusal('refused', PROBLEMS.pictureSize(name))
  let kind = kindOf(bytes)
  if (!kind) throw new Refusal('refused', PROBLEMS.pictureKind(name))
  if (kind === 'image/svg+xml') {
    const svg = safeSvg(bytes.toString('utf8'))
    if (!svg) throw new Refusal('refused', PROBLEMS.pictureSvg(name))
    bytes = Buffer.from(svg)
    kind = 'image/svg+xml'
  }
  return { bytes, kind, sha: sha256(bytes) }
}

function fromBase64(text: string, name: string): Picture {
  const clean = text.replace(/^data:[^,]*,/, '').replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(clean))
    throw new Refusal('refused', PROBLEMS.pictureKind(name))
  return picture(Buffer.from(clean, 'base64'), name)
}

/** A picture written into the text itself, as data:image/...;base64,... */
function fromDataLink(link: string): Picture | null {
  const m = /^data:image\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*;base64,([\s\S]+)$/i.exec(link)
  return m ? fromBase64(m[2], 'A picture in the text') : null
}

// The web as everyone can reach it: never this machine or a private network. This reads the
// link as written; where its name really leads is checked when the connection is made (publicLookup).
function publicHttps(link: string): URL | null {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (!host.includes('.') && !host.includes(':')) ||
    /^(0|10|127)\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
    host.includes(':') || // An IPv6 address: names only.
    (isIP(host) !== 0 && !isPublicAddress(host))
  )
    return null
  return url
}

/** A picture already on the web, copied into Whyspace, or null when it can't be. */
async function fromWeb(link: string): Promise<Picture | null> {
  let url = publicHttps(link)
  try {
    for (let hop = 0; url && hop < 4; hop++) {
      // web.fetch never follows a link on by itself: each next address is read here first.
      const response = await web.fetch(url.href, {
        signal: AbortSignal.timeout(FETCH_MS),
        headers: { Accept: 'image/*' }
      })
      if (response.status >= 300 && response.status < 400) {
        const next = response.headers.get('location')
        url = next ? publicHttps(new URL(next, url).href) : null
        continue
      }
      if (!response.ok || !response.body) return null
      if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) return null
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.length
        if (size > MAX_BYTES) return null
        chunks.push(Buffer.from(chunk))
      }
      return picture(Buffer.concat(chunks), link)
    }
  } catch {
    return null
  }
  return null
}

/** Puts one picture in the store with the tool's own token, on the path Whyspace reserved for it. */
async function upload(token: string, path: string, item: Picture): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${SUPABASE_URL}/storage/v1/object/${STORE}/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_KEY,
        'Content-Type': item.kind,
        'Cache-Control': 'max-age=31536000',
        'x-upsert': 'false'
      },
      body: new Uint8Array(item.bytes),
      signal: AbortSignal.timeout(20_000)
    })
  } catch {
    throw new Refusal('down', "Whyspace can't be reached right now. Try again in a moment.")
  }
  if (response.ok) return
  const said = await response.text().catch(() => '')
  // Someone stored the same picture a moment ago: it's there.
  if (/duplicate|already exists/i.test(said)) return
  if (response.status >= 500)
    throw new Refusal('down', "Whyspace can't be reached right now. Try again in a moment.")
  console.error('whyspace: storing a doc picture failed', response.status, said.slice(0, 300))
  throw new Refusal('failed', "Whyspace couldn't store the doc's pictures. Try again in a moment.")
}

export type Pictured = {
  /** The text, each picture pointing at its stored copy. */
  text: string
  /** How many pictures the doc shows from Whyspace. */
  stored: number
  /** Pictures on the web Whyspace couldn't copy, left as links. */
  left_out: string[]
}

/** Whether the text has pictures to store, so the doc's project is only looked up when needed. */
export function needsStoring(text: string, pictures: PictureIn[] | null | undefined): boolean {
  if (pictures?.length) return true
  for (const m of text.matchAll(IMAGE)) if (!STORED.test(targetOf(m[2]))) return true
  return false
}

/**
 * Stores the doc's pictures and points the text at them: the ones sent in pictures by name, the
 * ones written into the text as data links, and the ones on the web.
 */
export async function storePictures(
  token: string,
  projectId: string,
  text: string,
  pictures: PictureIn[] | null | undefined
): Promise<Pictured> {
  const sent = new Map<string, PictureIn>()
  for (const p of pictures ?? []) {
    const name = p.name.trim()
    if (sent.has(name)) throw new Refusal('refused', PROBLEMS.pictureTwice(name))
    if (!p.svg === !p.base64) throw new Refusal('refused', PROBLEMS.pictureSvgOrBase64(name))
    sent.set(name, p)
  }

  const targets = [...text.matchAll(IMAGE)].map((m) => targetOf(m[2]))
  for (const name of sent.keys())
    if (!targets.includes(name)) throw new Refusal('refused', PROBLEMS.pictureNotInText(name))

  // Each target in the text, and the picture it becomes.
  const found = new Map<string, Picture>()
  const leftOut: string[] = []
  const fromWebToo: string[] = []
  for (const target of new Set(targets)) {
    if (STORED.test(target)) continue
    const mine = sent.get(target)
    if (mine) {
      found.set(
        target,
        mine.svg ? picture(Buffer.from(mine.svg), target) : fromBase64(mine.base64 ?? '', target)
      )
      continue
    }
    if (/^data:/i.test(target)) {
      const inText = fromDataLink(target)
      if (!inText) throw new Refusal('refused', PROBLEMS.pictureKind('A picture in the text'))
      found.set(target, inText)
      continue
    }
    if (/^https?:\/\//i.test(target)) {
      fromWebToo.push(target)
      continue
    }
    throw new Refusal('refused', PROBLEMS.pictureMissing(target))
  }
  if (found.size + fromWebToo.length > MAX_PICTURES) throw new Refusal('refused', PROBLEMS.pictures)
  const sentBytes = [...found.values()].reduce((sum, p) => sum + p.bytes.length, 0)
  if (sentBytes > MAX_SENT_BYTES) throw new Refusal('refused', PROBLEMS.picturesSize)

  const copied = await Promise.all(fromWebToo.map((link) => fromWeb(link)))
  fromWebToo.forEach((link, i) => {
    const got = copied[i]
    if (got) found.set(link, got)
    else leftOut.push(link)
  })

  const unique = new Map<string, Picture>()
  for (const p of found.values()) unique.set(`${p.sha}.${EXT[p.kind]}`, p)
  const paths = new Map<string, string>()
  if (unique.size) {
    const reserved = await call<{ pictures: { sha: string; path: string; stored: boolean }[] }>(
      token,
      'connector_reserve_pictures',
      {
        p_project_id: projectId,
        p_pictures: [...unique.values()].map((p) => ({
          sha: p.sha,
          type: p.kind,
          bytes: p.bytes.length
        }))
      }
    )
    const items = [...unique.values()]
    await Promise.all(
      reserved.pictures.map(async (r, i) => {
        const item = items.find((p) => r.path.endsWith(`/${p.sha}.${EXT[p.kind]}`)) ?? items[i]
        if (!r.stored) await upload(token, r.path, item)
        paths.set(`${item.sha}.${EXT[item.kind]}`, `pictures/${r.path}`)
      })
    )
  }

  const pointed = text.replace(
    IMAGE,
    (whole, alt: string, raw: string, title: string | undefined) => {
      const p = found.get(targetOf(raw))
      const path = p && paths.get(`${p.sha}.${EXT[p.kind]}`)
      return path ? `![${alt}](${path}${title ?? ''})` : whole
    }
  )
  const stored = [...pointed.matchAll(IMAGE)].filter((m) => STORED.test(targetOf(m[2]))).length
  return { text: pointed, stored, left_out: leftOut }
}
