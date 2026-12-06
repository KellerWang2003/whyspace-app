// Whyspace's GitHub App: who it is to GitHub, and how it reads.
//
// The App signs a short JSON Web Token with its private key to speak as itself, and trades it for
// an install's token to read that install's repos. It never asks for write access, and nothing
// here writes to GitHub. A person's GitHub sign-in is used once, to learn who they are and which
// installs they reach, then revoked: no GitHub token is kept.
//
// Secrets on Supabase: GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET,
// GITHUB_PRIVATE_KEY (the whole .pem GitHub gave, pasted as it is) and GITHUB_WEBHOOK_SECRET.

const API = 'https://api.github.com'

export function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing the ${name} secret`)
  return value
}

const encoder = new TextEncoder()

/** Bytes Web Crypto takes: what Uint8Array.from makes, whichever TypeScript reads this. */
type Bytes = ReturnType<typeof Uint8Array.from>

export function base64url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === 'string' ? encoder.encode(bytes) : bytes
  let text = ''
  for (const b of raw) text += String.fromCharCode(b)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64url(text: string): Bytes {
  const padded = text
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(text.length / 4) * 4, '=')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

// The private key ---------------------------------------------------------------------------
// GitHub gives a PKCS#1 key ("BEGIN RSA PRIVATE KEY"); Web Crypto reads only PKCS#8. A key pasted
// into a one-line field can also lose its line breaks or gain literal "\n"s, so only the base64
// between the two markers counts.

function derLength(n: number): Bytes {
  if (n < 0x80) return Uint8Array.of(n)
  const bytes: number[] = []
  while (n > 0) {
    bytes.unshift(n & 0xff)
    n >>= 8
  }
  return Uint8Array.of(0x80 | bytes.length, ...bytes)
}

function der(tag: number, ...parts: Uint8Array[]): Bytes {
  const length = parts.reduce((sum, p) => sum + p.length, 0)
  const head = derLength(length)
  const out = new Uint8Array(1 + head.length + length)
  out[0] = tag
  out.set(head, 1)
  let at = 1 + head.length
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

// PrivateKeyInfo { version 0, AlgorithmIdentifier { rsaEncryption, NULL }, OCTET STRING pkcs1 }
function pkcs1ToPkcs8(pkcs1: Uint8Array): Bytes {
  const version = Uint8Array.of(0x02, 0x01, 0x00)
  const rsaEncryption = Uint8Array.of(
    0x06,
    0x09,
    0x2a,
    0x86,
    0x48,
    0x86,
    0xf7,
    0x0d,
    0x01,
    0x01,
    0x01
  )
  const nothing = Uint8Array.of(0x05, 0x00)
  return der(0x30, version, der(0x30, rsaEncryption, nothing), der(0x04, pkcs1))
}

export function keyBytes(pem: string): Bytes {
  const text = pem.replace(/\\n/g, '\n')
  const marker = /-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/.exec(text)
  if (!marker) throw new Error('GITHUB_PRIVATE_KEY is not a PEM key')
  const body = Uint8Array.from(atob(marker[2].replace(/[^A-Za-z0-9+/=]/g, '')), (c) =>
    c.charCodeAt(0)
  )
  if (marker[1] === 'RSA PRIVATE KEY') return pkcs1ToPkcs8(body)
  if (marker[1] === 'PRIVATE KEY') return body
  throw new Error(`GITHUB_PRIVATE_KEY is a ${marker[1]}, not an RSA private key`)
}

let signingKey: Promise<CryptoKey> | null = null

function appKey(): Promise<CryptoKey> {
  signingKey ??= crypto.subtle.importKey(
    'pkcs8',
    keyBytes(env('GITHUB_PRIVATE_KEY')),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  )
  return signingKey
}

/** The App speaking as itself, for ten minutes at most (GitHub's limit). */
export async function appToken(key?: CryptoKey, issuer?: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const head = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const body = base64url(
    JSON.stringify({
      iat: now - 60,
      exp: now + 9 * 60,
      iss: issuer ?? Deno.env.get('GITHUB_CLIENT_ID') ?? env('GITHUB_APP_ID')
    })
  )
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key ?? (await appKey()),
    encoder.encode(`${head}.${body}`)
  )
  return `${head}.${body}.${base64url(new Uint8Array(signature))}`
}

// Reading GitHub ------------------------------------------------------------------------------

export class GitHubError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}

export async function gh<T>(
  path: string,
  token: string | null,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(path.startsWith('https://') ? path : `${API}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Whyspace',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {})
    }
  })
  if (res.status === 204) return undefined as T
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new GitHubError(res.status, `GitHub ${res.status} on ${path}: ${text.slice(0, 200)}`)
  }
  return (await res.json()) as T
}

/** null when GitHub says there's nothing there (or nothing this token may see). */
export async function ghMaybe<T>(path: string, token: string | null): Promise<T | null> {
  try {
    return await gh<T>(path, token)
  } catch (e) {
    if (e instanceof GitHubError && (e.status === 404 || e.status === 403)) return null
    throw e
  }
}

const installTokens = new Map<number, { token: string; until: number }>()

/** An install's own token, to read its repos. Kept until a few minutes before it ends. */
export async function installToken(installation: number): Promise<string> {
  const kept = installTokens.get(installation)
  if (kept && kept.until > Date.now()) return kept.token
  const made = await gh<{ token: string; expires_at: string }>(
    `/app/installations/${installation}/access_tokens`,
    await appToken(),
    { method: 'POST' }
  )
  installTokens.set(installation, {
    token: made.token,
    until: new Date(made.expires_at).getTime() - 5 * 60 * 1000
  })
  return made.token
}

export type Repo = {
  id: number
  name: string
  full_name: string
  private: boolean
  html_url: string
  description: string | null
  pushed_at: string | null
  default_branch: string
  owner: { id: number; login: string; type: string }
}

export type Pull = {
  number: number
  title: string
  body: string | null
  html_url: string
  state: 'open' | 'closed'
  draft?: boolean
  merged?: boolean
  merged_at: string | null
  closed_at: string | null
  created_at: string
  updated_at: string
  user: { id: number; login: string } | null
  merged_by?: { id: number; login: string } | null
  head: { ref: string; repo: { id: number } | null }
}

/** Which install of the App reads a repo, or null when the App isn't on it. */
export async function installOn(owner: string, name: string): Promise<number | null> {
  const found = await ghMaybe<{ id: number }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/installation`,
    await appToken()
  )
  return found?.id ?? null
}

// "owner/name", a GitHub link to the repo or anything in it, or a clone address.
export function repoOf(text: string): { owner: string; name: string } | null {
  const t = text.trim()
  const m =
    /^(?:https?:\/\/)?(?:www\.)?github\.com[/:]([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/i.exec(
      t
    ) ??
    /^git@github\.com:([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?$/i.exec(t) ??
    /^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?$/.exec(t)
  return m ? { owner: m[1], name: m[2] } : null
}

// A person's GitHub sign-in ------------------------------------------------------------------

export async function trade(code: string): Promise<string | null> {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'Whyspace'
    },
    body: JSON.stringify({
      client_id: env('GITHUB_CLIENT_ID'),
      client_secret: env('GITHUB_CLIENT_SECRET'),
      code
    })
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string }
  if (body.access_token) return body.access_token
  if (body.error && body.error !== 'bad_verification_code')
    console.error('GitHub sign-in failed', body.error)
  return null
}

/** Ends a person's GitHub sign-in as soon as Whyspace has what it needed from it. */
export async function revoke(userToken: string): Promise<void> {
  try {
    await fetch(`${API}/applications/${env('GITHUB_CLIENT_ID')}/token`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Whyspace',
        Authorization: `Basic ${btoa(`${env('GITHUB_CLIENT_ID')}:${env('GITHUB_CLIENT_SECRET')}`)}`
      },
      body: JSON.stringify({ access_token: userToken })
    })
  } catch (e) {
    console.error('Revoking a GitHub sign-in failed', e)
  }
}

// GitHub's webhooks ----------------------------------------------------------------------------

/** Whether a delivery really came from GitHub: its X-Hub-Signature-256 over the raw body. */
export async function signedByGitHub(raw: ArrayBuffer, header: string | null): Promise<boolean> {
  if (!header?.startsWith('sha256=')) return false
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env('GITHUB_WEBHOOK_SECRET')),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  )
  const hex = header.slice('sha256='.length)
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false
  const signature = Uint8Array.from(hex.match(/../g)!.map((b) => parseInt(b, 16)))
  return crypto.subtle.verify('HMAC', key, signature, raw)
}
