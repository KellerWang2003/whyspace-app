// Signing in to Google for someone, so Whyspace can open the Drive files they pick (Keller, Dec 8 and 11).
//
// Whyspace asks only for drive.file: Google then opens to Whyspace just the files someone picks in
// Google's picker (and nothing else in their Drive), which Google counts as a non-sensitive permission.
// openid and email say which Google account it is, for Settings. Google sends people back to
// app.whyspace.app/drive with a code, which becomes their sign-in: an access token that lasts an hour
// and a refresh token that renews it. Whyspace's own Google client (its id and secret, kept in this
// function's secrets) makes the trade, with a PKCE secret made from the signed note as well.
//
// The note (state) says who started, so only that same person can finish: nobody can tie their
// Google Drive to someone else's Whyspace with a link. It's signed with a key made from the project's
// secret key, and it ends after half an hour.

import { secretKey } from '../_shared/http.ts'

/** Where Google sends people back to: the web app finishes, or hands it to the desktop app. */
export const REDIRECT_URI = 'https://app.whyspace.app/drive'
export const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file'
const SCOPE = `openid email ${DRIVE_FILE}`
const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const REVOKE = 'https://oauth2.googleapis.com/revoke'

/** Whyspace's Google settings, from this function's secrets. Null until they're all set. */
export function google(): {
  clientId: string
  secret: string
  pickerKey: string
  appId: string
} | null {
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID') ?? ''
  const secret = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? ''
  const pickerKey = Deno.env.get('GOOGLE_PICKER_KEY') ?? ''
  const appId = Deno.env.get('GOOGLE_PROJECT_NUMBER') ?? ''
  return clientId && secret && pickerKey && appId ? { clientId, secret, pickerKey, appId } : null
}

// The note ---------------------------------------------------------------------------------------

export type State = {
  /** The profile of the person who started it. */
  p: string
  /** Where to go back to in Whyspace: a page's address, or 'desktop'. */
  b: string
  /** When it ends, in seconds. */
  e: number
  n: string
}

const LIFETIME = 30 * 60
const encoder = new TextEncoder()

export function base64url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === 'string' ? encoder.encode(bytes) : bytes
  let text = ''
  for (const b of raw) text += String.fromCharCode(b)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(text: string): ReturnType<typeof Uint8Array.from> {
  const padded = text
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(text.length / 4) * 4, '=')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

async function key(use: string): Promise<CryptoKey> {
  // A key of its own for each use, made from the project's secret key.
  const seed = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`whyspace drive ${use}:${secretKey()}`)
  )
  return crypto.subtle.importKey('raw', seed, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify'
  ])
}

async function signState(state: Omit<State, 'e' | 'n'>): Promise<string> {
  const full: State = {
    ...state,
    e: Math.floor(Date.now() / 1000) + LIFETIME,
    n: base64url(crypto.getRandomValues(new Uint8Array(12)))
  }
  const body = base64url(JSON.stringify(full))
  const signature = await crypto.subtle.sign('HMAC', await key('state'), encoder.encode(body))
  return `${body}.${base64url(new Uint8Array(signature))}`
}

/** The state, 'expired' when it ended, or null when it isn't one of ours. */
export async function readState(text: string): Promise<State | 'expired' | null> {
  const [body, signature, extra] = text.split('.')
  if (!body || !signature || extra !== undefined) return null
  try {
    const ok = await crypto.subtle.verify(
      'HMAC',
      await key('state'),
      fromBase64url(signature),
      encoder.encode(body)
    )
    if (!ok) return null
    const state = JSON.parse(new TextDecoder().decode(fromBase64url(body))) as State
    if (typeof state.p !== 'string' || typeof state.b !== 'string') return null
    if (state.e < Math.floor(Date.now() / 1000)) return 'expired'
    return state
  } catch {
    return null
  }
}

// The PKCE secret, made from the note itself, so nothing has to be kept between start and finish.
async function verifierOf(state: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', await key('pkce'), encoder.encode(state))
  return base64url(new Uint8Array(mac))
}

async function challengeOf(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))))
}

// The trip -----------------------------------------------------------------------------------------

/** Google's page to choose an account and allow Whyspace. */
export async function authorizeUrl(
  clientId: string,
  profile: string,
  back: string
): Promise<string> {
  const state = await signState({ p: profile, b: back })
  const url = new URL(AUTHORIZE)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', REDIRECT_URI)
  url.searchParams.set('scope', SCOPE)
  // A refresh token, so Whyspace can read files again later, asked for every time so it always comes.
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent select_account')
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', await challengeOf(await verifierOf(state)))
  url.searchParams.set('code_challenge_method', 'S256')
  return url.toString()
}

export type Tokens = {
  access: string
  refresh: string | null
  /** When the access token ends. */
  expires: string | null
  /** The Google account's email, when Google said. */
  account: string | null
  /** What they allowed, as Google said. Someone can leave Drive unticked on Google's page. */
  scopes: string[]
}

async function tokenRequest(form: Record<string, string>): Promise<Tokens | 'refused'> {
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(10000)
  })
  const body = await res.json().catch(() => ({}))
  if (res.status === 400 || res.status === 401) {
    console.error('Google refused a sign-in', res.status, body.error)
    return 'refused'
  }
  if (!res.ok || typeof body.access_token !== 'string') {
    throw new Error(`Google's sign-in failed: ${res.status} ${body.error ?? ''}`)
  }
  const seconds = Number(body.expires_in)
  return {
    access: body.access_token,
    refresh: typeof body.refresh_token === 'string' ? body.refresh_token : null,
    expires: Number.isFinite(seconds)
      ? new Date(Date.now() + Math.max(0, seconds - 60) * 1000).toISOString()
      : null,
    account: emailOf(body.id_token),
    scopes: typeof body.scope === 'string' ? body.scope.split(/\s+/) : []
  }
}

// The email in the ID token Google sends with the sign-in. It came straight from Google over HTTPS,
// so it's only read here, for what Settings shows and to tell what a file shared with it lets them do.
function emailOf(idToken: unknown): string | null {
  if (typeof idToken !== 'string') return null
  try {
    const claims = JSON.parse(new TextDecoder().decode(fromBase64url(idToken.split('.')[1] ?? '')))
    return typeof claims.email === 'string' ? claims.email.slice(0, 320) : null
  } catch {
    return null
  }
}

/** Trades the code Google sent back for a sign-in, or 'refused' when it's used or expired. */
export async function trade(
  app: { clientId: string; secret: string },
  code: string,
  state: string
): Promise<Tokens | 'refused'> {
  return tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: app.clientId,
    client_secret: app.secret,
    code_verifier: await verifierOf(state)
  })
}

/** Renews a sign-in, or 'refused' when Google doesn't take it anymore. */
export function renew(
  app: { clientId: string; secret: string },
  refresh: string
): Promise<Tokens | 'refused'> {
  return tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: refresh,
    client_id: app.clientId,
    client_secret: app.secret
  })
}

/** Tells Google to end a sign-in, so Whyspace is gone from their Google account too. */
export async function revoke(token: string): Promise<void> {
  try {
    await fetch(REVOKE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(8000)
    })
  } catch (e) {
    console.error('Telling Google to end a sign-in failed', e)
  }
}
