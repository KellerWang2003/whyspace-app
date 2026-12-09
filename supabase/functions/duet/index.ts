// Whyspace's own AI, in one function. It is the only way to Claude: the key lives here as the
// secret ANTHROPIC_API_KEY, and the one file that uses it is _shared/claude.ts. The app never has
// the key, so it asks this function, signed in.
//
//   POST { job, ... }, Authorization: Bearer <the person's sign-in>
//
// Each job is a folder beside this file, with its prompt in it, and one line in JOBS:
//
//   ask    Ask your Duet. Answers a question from the decisions and docs the person can see.
//          See ask/job.ts for what it takes and sends back.
//   clash  The clash check. Reads one decision against every decided one that stands in its
//          project and says whether it goes against one. See clash/index.ts.
//   updates  Latest updates. Sums up in one or two sentences what changed in a project since the
//          person was last there, for the top of its Home. See updates/job.ts.
//   context  Context docs. Writes the short doc at the top of a thread or a project's Home, and
//          writes it again after the work changes, keeping people's edits. See context/job.ts.
//   reply  Your Duet in chats. When a teammate asks someone a question about the work while they're
//          away, their Duet answers from their decisions, drafts a reply for them, or passes it on,
//          by their setting. See reply/job.ts.
//   log    Your Bobbin logs decisions from chats. Asked with @Bobbin, it logs what was decided in
//          your name; otherwise it asks, only for you, whether to log a decision your message says
//          you made. See log/job.ts.
//   meetings  Your Bobbin reads your Granola meetings. While Whyspace is open it reads the meetings
//          you had since you connected Granola and puts what was decided in each on one card in
//          Needs you, only for you, to log or not. See meetings/job.ts.
//   docs   Docs follow decisions. Reads a decision that was just decided or changed against its
//          project's docs: which reach it, and which still say what it changed. See docs/job.ts.
//   fix-doc  Update with Bobbin. Changes only what the decisions make wrong in a doc Whyspace found
//          out of date, and saves it as the doc's next version. See fix-doc/job.ts.
//
// Everything a job reads and writes goes through the caller's own sign-in, so the database's access
// rules decide what Claude is given. The secret key is used for one thing: asking the database for
// a proof (duet_proof) once the sign-in is checked. The proof goes along with everything the job
// does, as the header x-whyspace-proof, and the steps that save Bobbin's work only run with it, so
// nobody can call them straight with words of their own. It never leaves this function.
//
// An AI tool connected to Whyspace signs in with a token of its own, which names the tool. It is
// turned away here, so a connected tool can't spend the key, unless the job says `tools`: such a
// job is called by the connector itself and checks the tool in the database.
//
// When the owner has turned AI off, a job answers 403 { error, code: 'ai_off' }. When the workspace
// has used this month's AI credits it answers 403 { error, code: 'no_credits' }. When Claude can't
// be reached it answers 502 { error, code: 'failed' }.
//
// Deployed with verify_jwt off: the function checks the sign-in itself.

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { AI_OFF, AiOff, ClaudeFailed, NO_CREDITS, NoCredits } from '../_shared/claude.ts'
import {
  SOMETHING_WRONG,
  claimsOf,
  corsHeaders,
  noSession,
  publishableKey,
  readBody,
  reply,
  secretKey
} from '../_shared/http.ts'
import { ask } from './ask/job.ts'
import { clash } from './clash/index.ts'
import { context } from './context/job.ts'
import { docsJob } from './docs/job.ts'
import { fixDocJob } from './fix-doc/job.ts'
import { logJob } from './log/job.ts'
import { meetingsJob } from './meetings/job.ts'
import { replyJob } from './reply/job.ts'
import { updates } from './updates/job.ts'
import type { Job } from './job.ts'

// One line for each job.
const JOBS: Record<string, Job> = {
  ask,
  clash,
  context,
  updates,
  reply: replyJob,
  log: logJob,
  meetings: meetingsJob,
  docs: docsJob,
  'fix-doc': fixDocJob
}

const AI_FAILED = "Whyspace's AI couldn't be reached. Try again in a moment."

// The proof that what this call saves comes from here, for the person whose sign-in was just
// checked. A database that doesn't have duet_proof yet (the function went live before the
// migration only_bobbin_saves_bobbins_work) needs none, so the call goes on without. Any other
// failure stops the call: with the migration in, nothing it did could be saved or counted.
async function proofFor(url: string, userId: string): Promise<string | null> {
  const admin = createClient(url, secretKey(), noSession)
  const { data, error } = await admin.rpc('duet_proof', { p_user_id: userId })
  if (error?.code === 'PGRST202') return null
  if (error) throw error
  if (typeof data !== 'string' || !data) throw new Error('duet_proof gave no proof')
  return data
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return reply(401, { error: 'Sign in first.' })
  const url = Deno.env.get('SUPABASE_URL')!
  const signedIn = { Authorization: `Bearer ${token}` }
  const { data: who } = await createClient(url, publishableKey(), {
    ...noSession,
    global: { headers: signedIn }
  }).auth.getUser(token)
  if (!who.user) return reply(401, { error: 'Sign in first.' })

  let proof: string | null
  try {
    proof = await proofFor(url, who.user.id)
  } catch (e) {
    console.error('duet: no proof', e)
    return reply(500, { error: SOMETHING_WRONG })
  }
  const db = createClient(url, publishableKey(), {
    ...noSession,
    global: { headers: proof ? { ...signedIn, 'x-whyspace-proof': proof } : signedIn }
  })

  const body = await readBody(req)
  if (!body) return reply(400, { error: 'Send JSON.' })
  const job =
    typeof body.job === 'string' && Object.hasOwn(JOBS, body.job) ? JOBS[body.job] : undefined
  if (!job) return reply(400, { error: 'Unknown job.' })

  // The token is real, so what it says about itself can be read now.
  const client = claimsOf(token).client_id
  const clientId = typeof client === 'string' && client ? client : null
  if (clientId && !job.tools) return reply(403, { error: 'Open Whyspace to do this.' })

  try {
    return await job.run({ req, body, token, db, userId: who.user.id, clientId })
  } catch (e) {
    // NoCredits is a kind of AiOff, so it's asked first.
    if (e instanceof NoCredits) return reply(403, { error: NO_CREDITS, code: 'no_credits' })
    if (e instanceof AiOff) return reply(403, { error: AI_OFF, code: 'ai_off' })
    if (e instanceof ClaudeFailed) return reply(502, { error: AI_FAILED, code: 'failed' })
    console.error(`duet: ${String(body.job)} failed`, e)
    return reply(500, { error: SOMETHING_WRONG })
  }
}

Deno.serve(handle)
