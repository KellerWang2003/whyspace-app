// Granola's tokens are sealed before the database keeps them (the engineering audit, Dec 8 2026).
// Unlike GitHub's, Whyspace keeps this sign-in, since it reads meetings for you later, so a copy of
// the database (a backup, an export) must not be enough to read someone's meetings. The key comes
// from the project's secret key, which lives only on Supabase's servers and never in the database.
//
// A sealed token is `enc:v1:<iv>.<what AES-256-GCM made of it>`, both as base64url. A token saved
// before sealing has no such start and is read as it is, then sealed the next time it's renewed.
// If the project's secret key ever changes, sealed tokens can't be opened: `open` says so with
// null, and the person is asked to reconnect Granola.

const START = 'enc:v1:'
// The database keeps a token of up to 8,000 characters (private.granola_links).
const LONGEST = 8000
const encoder = new TextEncoder()

const toText = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

function toBytes(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '=')), (c) =>
    c.charCodeAt(0)
  )
}

async function keyFrom(secret: string): Promise<CryptoKey> {
  const seed = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`whyspace granola tokens v1:${secret}`)
  )
  return crypto.subtle.importKey('raw', seed, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

/** A token as the database keeps it. One too long to keep sealed is kept as it is. */
export async function seal(token: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const made = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await keyFrom(secret),
    encoder.encode(token)
  )
  const sealed = `${START}${toText(iv)}.${toText(new Uint8Array(made))}`
  return sealed.length <= LONGEST ? sealed : token
}

/** The token itself, or null when it was sealed with another key or isn't whole. */
export async function open(kept: string, secret: string): Promise<string | null> {
  if (!kept.startsWith(START)) return kept
  try {
    const [iv, made] = kept.slice(START.length).split('.')
    const token = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toBytes(iv ?? '') },
      await keyFrom(secret),
      toBytes(made ?? '')
    )
    return new TextDecoder().decode(token)
  } catch {
    return null
  }
}
