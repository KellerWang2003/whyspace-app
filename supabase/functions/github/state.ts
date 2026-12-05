// The note Whyspace sends to GitHub and gets back, to finish a sign-in or an install.
//
// It says who started it, so the page GitHub sends people back to only finishes for that same
// person: nobody can get someone else's Whyspace connected to their GitHub with a link. It's
// signed, so it can't be changed on the way, and it ends after half an hour.

import { base64url, env, fromBase64url } from './app.ts'

export type Kind = 'connect' | 'install'

export type State = {
  /** The profile of the person who started it. */
  p: string
  k: Kind
  /** The workspace it's for, when it started from one. */
  w: string | null
  /** Where to go back to in Whyspace: a page's address, or 'desktop'. */
  b: string
  /** When it ends, in seconds. */
  e: number
  n: string
}

const LIFETIME = 30 * 60
const encoder = new TextEncoder()

async function stateKey(): Promise<CryptoKey> {
  // A key of its own for this, made from the client secret.
  const seed = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`whyspace github state:${env('GITHUB_CLIENT_SECRET')}`)
  )
  return crypto.subtle.importKey('raw', seed, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify'
  ])
}

export async function signState(state: Omit<State, 'e' | 'n'>): Promise<string> {
  const full: State = {
    ...state,
    e: Math.floor(Date.now() / 1000) + LIFETIME,
    n: base64url(crypto.getRandomValues(new Uint8Array(12)))
  }
  const body = base64url(JSON.stringify(full))
  const signature = await crypto.subtle.sign('HMAC', await stateKey(), encoder.encode(body))
  return `${body}.${base64url(new Uint8Array(signature))}`
}

/** The state, 'expired' when it ended, or null when it isn't one of ours. */
export async function readState(text: string): Promise<State | 'expired' | null> {
  const [body, signature, extra] = text.split('.')
  if (!body || !signature || extra !== undefined) return null
  let ok: boolean
  try {
    ok = await crypto.subtle.verify(
      'HMAC',
      await stateKey(),
      fromBase64url(signature),
      encoder.encode(body)
    )
  } catch {
    return null
  }
  if (!ok) return null
  try {
    const state = JSON.parse(new TextDecoder().decode(fromBase64url(body))) as State
    if (state.e < Math.floor(Date.now() / 1000)) return 'expired'
    return state
  } catch {
    return null
  }
}
