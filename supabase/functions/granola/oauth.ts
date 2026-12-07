// Signing in to Granola for someone, so their Bobbin can read their meetings (Keller, Dec 7).
//
// Granola's MCP server (mcp.granola.ai) takes OAuth sign-ins on any Granola plan. Whyspace registers
// itself once with Granola's sign-in server (dynamic client registration, kept in
// private.granola_client), then each person signs in there and Granola sends them back to
// app.whyspace.app/granola with a code, which becomes their Granola sign-in (an access token that
// lasts a while and a refresh token that renews it). No secret is needed: Whyspace is a public
// client, and the code only works with the PKCE secret made here from the signed note.
//
// The note (state) says who started, so only that same person can finish: nobody can tie their
// Granola to someone else's Whyspace with a link. It's signed with a key made from the project's
// secret key, and it ends after half an hour.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { secretKey } from '../_shared/http.ts'

/** Granola's MCP server, which the sign-in is for. */
export const RESOURCE = 'https://mcp.granola.ai/mcp'
/** Where Granola sends people back to: the web app finishes, or hands it to the desktop app. */
export const REDIRECT_URI = 'https://app.whyspace.app/granola'
const SCOPE = 'openid email profile offline_access'

// Granola's sign-in server, as it describes itself. These are what it said on Dec 7 2026, used when
// it can't be asked.
type Server = { authorize: string; token: string; register: string }
const KNOWN: Server = {
  authorize: 'https://mcp-auth.granola.ai/oauth2/authorize',
  token: 'https://mcp-auth.granola.ai/oauth2/token',
  register: 'https://mcp-auth.granola.ai/oauth2/register'
}
let server: Server | null = null

async function granolaServer(): Promise<Server> {
  if (server) return server
  try {
    const res = await fetch('https://mcp.granola.ai/.well-known/oauth-authorization-server', {
      signal: AbortSignal.timeout(8000)
    })
    if (res.ok) {
      const meta = await res.json()
      const https = (v: unknown, fallback: string): string =>
        typeof v === 'string' && v.startsWith('https://') ? v : fallback
      server = {
        authorize: https(meta.authorization_endpoint, KNOWN.authorize),
        token: https(meta.token_endpoint, KNOWN.token),
        register: https(meta.registration_endpoint, KNOWN.register)
      }
      return server
    }
  } catch (e) {
    console.error("Reading Granola's sign-in server failed", e)
  }
  return KNOWN
}

// Whyspace's registration ----------------------------------------------------------------------

/** Whyspace's client id with Granola, registering the first time. */
export async function clientId(admin: SupabaseClient): Promise<string> {
  const { data } = await admin.rpc('granola_client')
  const kept = data as { client_id?: string; redirect_uri?: string } | null
  if (kept?.client_id && kept.redirect_uri === REDIRECT_URI) return kept.client_id
  const res = await fetch((await granolaServer()).register, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_name: 'Whyspace',
      client_uri: 'https://whyspace.app',
      redirect_uris: [REDIRECT_URI],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: SCOPE
    }),
    signal: AbortSignal.timeout(10000)
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || typeof body.client_id !== 'string') {
    throw new Error(`Granola didn't register Whyspace: ${res.status} ${JSON.stringify(body)}`)
  }
  const { error } = await admin.rpc('granola_client_saved', {
    p_client_id: body.client_id,
    p_redirect_uri: REDIRECT_URI
  })
  if (error) throw new Error(`Saving the registration failed: ${error.message}`)
  return body.client_id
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
    encoder.encode(`whyspace granola ${use}:${secretKey()}`)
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

/** Granola's page to sign in and allow Whyspace. */
export async function authorizeUrl(
  admin: SupabaseClient,
  profile: string,
  back: string
): Promise<string> {
  const client = await clientId(admin)
  const state = await signState({ p: profile, b: back })
  const url = new URL((await granolaServer()).authorize)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', client)
  url.searchParams.set('redirect_uri', REDIRECT_URI)
  url.searchParams.set('scope', SCOPE)
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', await challengeOf(await verifierOf(state)))
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('resource', RESOURCE)
  return url.toString()
}

export type Tokens = {
  access: string
  refresh: string | null
  /** When the access token ends, or null when Granola didn't say. */
  expires: string | null
  /** The Granola account's email, when Granola said. */
  account: string | null
}

async function tokenRequest(form: Record<string, string>): Promise<Tokens | 'refused'> {
  const res = await fetch((await granolaServer()).token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ ...form, resource: RESOURCE }),
    signal: AbortSignal.timeout(10000)
  })
  const body = await res.json().catch(() => ({}))
  if (res.status === 400 || res.status === 401) {
    console.error('Granola refused a sign-in', res.status, body.error)
    return 'refused'
  }
  if (!res.ok || typeof body.access_token !== 'string') {
    throw new Error(`Granola's sign-in failed: ${res.status} ${body.error ?? ''}`)
  }
  const seconds = Number(body.expires_in)
  return {
    access: body.access_token,
    refresh: typeof body.refresh_token === 'string' ? body.refresh_token : null,
    expires: Number.isFinite(seconds)
      ? new Date(Date.now() + Math.max(0, seconds - 30) * 1000).toISOString()
      : null,
    account: emailOf(body.id_token)
  }
}

// The email in the ID token Granola sends with the sign-in. It came straight from Granola over
// HTTPS, so it's only read here, never trusted for anything but what Settings shows.
function emailOf(idToken: unknown): string | null {
  if (typeof idToken !== 'string') return null
  try {
    const claims = JSON.parse(new TextDecoder().decode(fromBase64url(idToken.split('.')[1] ?? '')))
    return typeof claims.email === 'string' ? claims.email.slice(0, 320) : null
  } catch {
    return null
  }
}

/** Trades the code Granola sent back for a sign-in, or 'refused' when it's used or expired. */
export async function trade(
  admin: SupabaseClient,
  code: string,
  state: string
): Promise<(Tokens & { client: string }) | 'refused'> {
  const client = await clientId(admin)
  const tokens = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: client,
    code_verifier: await verifierOf(state)
  })
  return tokens === 'refused' ? tokens : { ...tokens, client }
}

/** Renews a sign-in, or 'refused' when Granola doesn't take it anymore. */
export function renew(client: string, refresh: string): Promise<Tokens | 'refused'> {
  return tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh, client_id: client })
}
