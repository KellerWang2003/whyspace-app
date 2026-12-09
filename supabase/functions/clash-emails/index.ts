// Clash emails (Keller, Dec 8 2026, UX audit fix 8), built and kept off until Keller turns them on.
//
// When a clash becomes one both people see, the person whose decision it goes against is owed one
// email, "Keller's decision may go against yours" (supabase/migrations/20261209010000_clash_emails.sql).
// It waits ten minutes, and goes only if they still haven't seen the clash in Whyspace. Every open
// app asks the database whether one is due in its person's projects (clash_emails_waiting), and only
// then asks this function, which sends every one that's due:
//
//   POST, Authorization: Bearer <a person's own sign-in>
//     -> { sent: n }
//
// Who asks doesn't change what goes: the database hands over what's due, held for two minutes so
// two asks never send one twice, and the same key goes to Resend with every try. One Resend didn't
// take is tried again on a later ask, three times at most. While clash emails are off nothing is
// ever due, so this sends nothing, and the app never asks.
//
// Deployed with verify_jwt off, like Whyspace's other functions: it checks the sign-in itself and
// turns an AI tool's token away. It reads what's owed with the secret key, through the two database
// functions only it may call (clash_emails_claim, clash_email_sent).

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { appLink, sendEmail } from '../_shared/email.ts'
import { claimsOf, corsHeaders, noSession, reply, secretKey } from '../_shared/http.ts'
import { clashEmail, type ClashOwed } from './email.ts'

// How many one ask sends at most. The rest wait for the next ask.
const AT_MOST = 10

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), noSession)
  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!who.user) return reply(401, { error: 'Sign in first.' })
  // An AI tool's token names the tool. The emails go out when people's apps ask.
  if (claimsOf(token).client_id) return reply(403, { error: 'Open Whyspace to do this.' })

  // Without the email key nothing can go out. Stop before anything is held for sending.
  if (!Deno.env.get('RESEND_API_KEY')) {
    console.error('clash-emails: RESEND_API_KEY is not set, so the emails wait.')
    return reply(503, { error: "Email isn't set up yet." })
  }

  const claimed = await admin.rpc('clash_emails_claim', { p_limit: AT_MOST })
  if (claimed.error) {
    console.error('clash-emails: clash_emails_claim failed', claimed.error)
    return reply(502, { error: "Whyspace can't be reached right now." })
  }
  const due = (Array.isArray(claimed.data) ? claimed.data : []) as ClashOwed[]

  let sent = 0
  for (const owed of due) {
    const open = appLink(`/p/${owed.project_id}/decisions/${owed.decision_id}`)
    const result = await sendEmail(clashEmail(owed, open))
    if (result.ok) sent += 1
    else console.error('clash-emails: not sent', owed.clash_id, result.error)
    const marked = await admin.rpc('clash_email_sent', {
      p_clash_id: owed.clash_id,
      p_sent: result.ok
    })
    if (marked.error) console.error('clash-emails: could not mark', owed.clash_id, marked.error)
  }
  return reply(200, { sent })
}

Deno.serve(handle)
