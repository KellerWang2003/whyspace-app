// The "Claude can now use your Whyspace" email.
//
// The connector (connector/src/whyspace.ts) asks for it, with the AI tool's own token, the first
// time a newly connected tool talks to it. The email goes to the member the token belongs to and
// to nobody else, once for each connection: the database keeps count (tool_connections), and only
// a tool the member still allows gets past connector_hello.
//
//   POST, Authorization: Bearer <the AI tool's token>
//     -> { sent: true }   the email went out
//     -> { sent: false }  it already went out for this connection
//
// The email goes out first and is marked as sent after. One that Resend couldn't take is tried
// again the next time the connector says hello, and the same key goes with every try, so two tries
// never become two emails.
//
// Deployed with verify_jwt off: the token is checked where the connector's own calls are, by the
// API (Supabase signed it, and it hasn't run out) and by the database (the member still allows the
// tool). The function needs no secret key. Everything it reads and writes goes through the
// connector's own database functions, as the member.

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { appLink, sendEmail, type Email } from '../_shared/email.ts'
import { claimsOf, noSession, publishableKey } from '../_shared/http.ts'

// Only the connector calls this, from its own server, so no web page needs to be let in.
const json = (status: number, body: Record<string, unknown>): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  })

// What the database calls a tool it can't name (private.tool_name).
const UNNAMED_TOOL = 'AI tool'

/** A tool's name as the database gives it, safe on a subject line: one line, nothing invisible. */
function toolName(name: unknown): string {
  const clean =
    typeof name === 'string'
      ? name.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim()
      : ''
  return clean || UNNAMED_TOOL
}

/** The email: which tool, what it can do, and where to take that back. */
export function connectedEmail(o: { to: string; tool: string; key: string }): Email {
  const named = o.tool !== UNNAMED_TOOL
  const It = named ? o.tool : 'An AI tool'
  return {
    to: o.to,
    subject: `${It} can now use your Whyspace`,
    art: 'tool-connected',
    title: `${It} is connected`,
    lines: ['It can now read your projects and decisions, and log new ones as you work.'],
    // A notice, so no button: the footnote links to Connectors, just in case.
    footnote: "Wasn't you? Disconnect it in Connectors.",
    link: { words: 'Connectors', label: 'Open Connectors', url: appLink('/settings/connectors') },
    why: `${It} was connected to the Whyspace account for ${o.to}.`,
    idempotencyKey: o.key
  }
}

type Hello = { tool?: string; email_owed?: boolean }

export async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' })
  const [kind, token] = (req.headers.get('Authorization') ?? '').split(' ')
  if (kind?.toLowerCase() !== 'bearer' || !token)
    return json(401, { error: "Send the AI tool's token." })

  // Without the email key nothing can go out. Stop before anything is marked as sent, so the
  // email still goes out once the key is there.
  if (!Deno.env.get('RESEND_API_KEY')) {
    console.error('tool-connected: RESEND_API_KEY is not set, so the email waits.')
    return json(503, { error: "Email isn't set up yet." })
  }

  const member = createClient(Deno.env.get('SUPABASE_URL')!, publishableKey(), {
    ...noSession,
    global: { headers: { Authorization: `Bearer ${token}` } }
  })

  // One check, the same one every call of the connector's goes through. The API only takes a
  // token Supabase signed that hasn't run out, and the database only answers a tool the member
  // still allows. It also says whether the email is owed.
  const hello = await member.rpc('connector_hello')
  if (hello.error) {
    if (hello.status === 401) return json(401, { error: "That token doesn't work." })
    // 42501: not an AI tool's token, like a person's own sign-in.
    if (hello.error.code === '42501')
      return json(403, { error: 'Only a connected AI tool can ask for this.' })
    // 28000: the member disconnected the tool, or never allowed it.
    if (hello.error.code === '28000')
      return json(403, { error: "This tool isn't connected to Whyspace any more." })
    console.error('tool-connected: connector_hello failed', hello.status, hello.error)
    return json(502, { error: "Whyspace can't be reached right now." })
  }
  const { tool, email_owed: owed } = (hello.data ?? {}) as Hello
  if (!owed) return json(200, { sent: false })

  // The token is real, so what it says about itself can be read now. Supabase writes the member's
  // email into every token, and is asked when one comes without.
  const claims = claimsOf(token)
  const to =
    typeof claims.email === 'string' && claims.email
      ? claims.email
      : ((await member.auth.getUser(token)).data?.user?.email ?? '')
  if (!to) {
    console.error('tool-connected: no email address for this member, so nothing was sent.')
    return json(200, { sent: false })
  }

  // One key for each sign-in of the tool: Resend sends one email for it, however often it's asked.
  const session =
    typeof claims.session_id === 'string' && claims.session_id
      ? claims.session_id
      : String(claims.iat ?? '')
  const sent = await sendEmail(
    connectedEmail({
      to,
      tool: toolName(tool),
      key: `tool-connected/${claims.sub}/${claims.client_id}/${session}`
    })
  )
  // Not marked as sent, so the connector's next hello asks again.
  if (!sent.ok) return json(502, { error: sent.error })

  const claim = await member.rpc('connector_claim_email')
  if (claim.error)
    console.error('tool-connected: the email went out but could not be marked', claim.error)
  return json(200, { sent: true })
}

Deno.serve(handle)
