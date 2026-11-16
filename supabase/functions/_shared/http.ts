// What every Whyspace Edge Function needs to answer the app: the headers that
// let the web app call it, a JSON reply, and the project's keys.

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

export function reply(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  })
}

// The new key (sb_secret_... / sb_publishable_...) when the project has one,
// otherwise the legacy key of the same kind.
export function projectKey(newKeysVar: string, legacyVar: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(newKeysVar) ?? '{}')
    if (typeof keys.default === 'string' && keys.default) return keys.default
  } catch {
    // fall back to the legacy key
  }
  const legacy = Deno.env.get(legacyVar)
  if (!legacy) throw new Error(`Missing ${newKeysVar} and ${legacyVar}`)
  return legacy
}

/** The secret key: only ever read here, on Supabase's servers. */
export const secretKey = (): string =>
  projectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
/** The publishable key, the same one the app has. */
export const publishableKey = (): string =>
  projectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')

export const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

/** The request's JSON body, or null when it isn't a JSON object. */
export async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null
  } catch {
    return null
  }
}

/**
 * What a sign-in token says about itself. Only read after Supabase has checked
 * the token is real (auth.getUser), never to decide that it is.
 */
export function claimsOf(token: string): Record<string, unknown> {
  try {
    const part = token.split('.')[1] ?? ''
    const padded = part
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(part.length / 4) * 4, '=')
    const claims = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0)))
    )
    return claims && typeof claims === 'object' ? claims : {}
  } catch {
    return {}
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value)

// What the database says when one of our own functions refuses, with the
// status that fits. Each raises a sentence written for the person reading it.
const STATUS: Record<string, number> = {
  '42501': 403, // not allowed
  P0002: 404, // not here anymore
  '23505': 409, // already done
  '22023': 400, // something's missing or wrong
  '54000': 429 // too many
}

// Postgres's own wording for the same codes, which isn't for people to read.
const NOT_OURS =
  /^(permission denied|duplicate key|new row|null value|insert or update|update or delete|could not|canceling)/i

export const SOMETHING_WRONG = 'Something went wrong. Try again in a moment.'

/** Turns a database error into a reply: our own sentences pass through, anything else stays in the log. */
export function refusal(error: { code?: string; message?: string }, where: string): Response {
  const status = STATUS[error.code ?? '']
  if (status && error.message && !NOT_OURS.test(error.message)) {
    return reply(status, { error: error.message })
  }
  console.error(`${where} failed`, error)
  return reply(500, { error: SOMETHING_WRONG })
}

/** The same sentence without the reply, for a list of results. */
export function reason(error: { code?: string; message?: string }, where: string): string {
  if (STATUS[error.code ?? ''] && error.message && !NOT_OURS.test(error.message))
    return error.message
  console.error(`${where} failed`, error)
  return SOMETHING_WRONG
}
