// Ask your Duet. A person asks their Duet a question, and it answers from the decisions and docs
// they can see in the workspace. On the Bobbin page they can also tell it what they decided (Keller,
// Dec 8): a message that isn't plainly a question is read first, and one that says they decided
// something is logged in their name, with the decision's slip as the reply (ask/tell.ts).
//
//   POST { job: 'ask', workspace_id, question, chat_id?, about?, today?, dry? }
//     chat_id   the chat with their Duet the question is asked in. Without one, a new chat starts.
//     about     { decision_id } when it's asked from a decision, { project_id } from a project.
//     today     the person's own date, like 2026-11-23, so "today" means their today.
//     dry       true: answers without saving anything but its usage. For testing the prompt.
//
// What's wrong with the request comes back at once as JSON, like every function's errors:
//   400 { error }                    no question, or one over 2,000 characters
//   403 { error, code: 'ai_off' }    the owner turned AI off for the workspace
//   403 { error, code: 'no_credits' } the workspace has used this month's AI credits
//   404 { error }                    the workspace or the chat isn't theirs
//
// Otherwise the answer is sent as it is written, one event a line (text/event-stream):
//   { type: 'text', text }      the next words of the answer
//   { type: 'reading', doc }    the Duet opened a doc. What it wrote before isn't the answer.
//   { type: 'changing', doc }   it's suggesting a change to a Google Drive file (Keller, Dec 11). What
//                               it wrote before isn't the answer either.
//   { type: 'done', chat_id, question_id, answer_id, text, sure, refs, stop }
//                               the whole answer as it was saved: `sure` is sure, fairly, unsure
//                               or null, and `refs` are the decisions and docs it cites, in order.
//                               A dry run has no ids, and adds `usage` and `quotes`.
//                               Told a decision, it adds `logged: { log_id, decision_id, decided }`:
//                               the reply is the slip (no decision_id while it asks which project).
//                               Asked to change a Drive file, it adds `changes`: the ids of the changes
//                               it suggested, saved under the answer (a dry run: the changes themselves).
//   { type: 'error', error, code: 'failed' | 'ai_off' | 'no_credits' }
//                               nothing was saved, so the question can be asked again.
//
// The question and its answer are saved together at the end, so a chat never keeps a question
// whose answer failed. If the person closes the page first, the answer is still written and saved.

import {
  AI_OFF,
  AiOff,
  type Citation,
  ClaudeFailed,
  NO_CREDITS,
  NoCredits,
  type Turn,
  claude,
  memberLedger,
  roomFrom
} from '../../_shared/claude.ts'
import { corsHeaders, isUuid, refusal, reply } from '../../_shared/http.ts'
import type { Call, Job } from '../job.ts'
import { type Change, changeFile } from './drive.ts'
import { PROMPT, VERSION } from './prompt.ts'
import {
  type TeamRecord,
  changesFiles,
  docId,
  driveFileOf,
  loadRecord,
  openDoc,
  opensDocs
} from './record.ts'
import { mayTell, tell } from './tell.ts'

export const MAX_QUESTION = 2000
// How much of the chat so far goes with a question.
const HISTORY = 12
// A message holds up to 8,000 characters in the database.
const MAX_ANSWER = 8000

// What the Duet says by itself, in the app's own type: these are read in the chat.
export const COULDNT_ANSWER = 'I couldn’t answer that. Try again in a moment.'
// When it read a decision in what you told it and couldn't write it down.
export const COULDNT_LOG = 'I couldn’t log that. Try again in a moment.'
// When Claude's safety filters decline a question.
const DECLINED = 'I can’t help with that one.'
// When Claude wrote the last line and nothing above it.
const NOTHING_COVERS = 'I don’t have a decision or a doc that covers that.'
// The time an answer may take, as claude() gives it. After a read for a decision, what's left of it.
const ANSWER_MS = 65_000
// Where an answer stops when it may suggest a change to a Drive file: the new words count too.
const CHANGE_TOKENS = 3000

type Sure = 'sure' | 'fairly' | 'unsure'

// The last line of an answer, as the prompt asks for it, and what it's saved as.
const SURE_OF: { [line: string]: Sure | null } = {
  sure: 'sure',
  'fairly sure': 'fairly',
  'not sure': 'unsure',
  'no answer': null
}
const LINE_OF: { [sure in Sure]: string } = {
  sure: 'Sure',
  fairly: 'Fairly sure',
  unsure: 'Not sure'
}

/** A line as it compares with the ones in SURE_OF: no capitals, no full stop, no bold. */
const plain = (line: string): string =>
  line
    .trim()
    .toLowerCase()
    .replace(/^[*_`]+/, '')
    .replace(/[.*_`]+$/, '')
    .trim()

/** An answer without its last line, and what that line said. */
export function splitSure(text: string): { body: string; sure: Sure | null } {
  const whole = text.trim()
  const cut = whole.lastIndexOf('\n')
  const last = plain(whole.slice(cut + 1))
  if (!Object.hasOwn(SURE_OF, last)) return { body: whole, sure: null }
  return { body: whole.slice(0, Math.max(cut, 0)).trim(), sure: SURE_OF[last] }
}

/**
 * Passes an answer's words on as they arrive, except a last line that may still turn out to be
 * how sure the Duet is: that line is for the app's mark, never for the person to read.
 */
export function withoutLastLine(pass: (text: string) => void): {
  add(text: string): void
  clear(): void
} {
  let held = ''
  return {
    add(text) {
      held += text
      const cut = held.lastIndexOf('\n')
      const last = plain(held.slice(cut + 1))
      if (!Object.keys(SURE_OF).some((line) => line.startsWith(last))) {
        pass(held)
        held = ''
        return
      }
      // Everything before that line can go, apart from the line breaks that lead up to it.
      const ready = held.slice(0, cut + 1).trimEnd()
      if (ready) {
        pass(ready)
        held = held.slice(ready.length)
      }
    },
    clear() {
      held = ''
    }
  }
}

/** A reply that goes out one event at a time while the answer is written. */
function events(): {
  response: Response
  send(event: { type: string; [key: string]: unknown }): void
  close(): void
} {
  const encoder = new TextEncoder()
  let out: ReadableStreamDefaultController<Uint8Array> | null = null
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      out = controller
    },
    // The person closed the page. The answer is still written and saved.
    cancel() {
      out = null
    }
  })
  return {
    response: new Response(body, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no'
      }
    }),
    send(event) {
      try {
        out?.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      } catch {
        out = null
      }
    },
    close() {
      try {
        out?.close()
      } catch {
        // It was closed from the other side.
      }
      out = null
    }
  }
}

const LONG_DAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC'
})

/** The person's own date when they sent one that fits the server's, give or take a time zone. */
function dayOf(today: unknown, now: Date): string {
  if (typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)) {
    const theirs = new Date(`${today}T12:00:00Z`)
    if (Math.abs(theirs.getTime() - now.getTime()) < 36 * 3600_000) return LONG_DAY.format(theirs)
  }
  return LONG_DAY.format(now)
}

/** The line Whyspace puts in front of a question: who asks, when, and from where. */
function contextLine(name: string, day: string, about: unknown, record: TeamRecord): string {
  const from = about && typeof about === 'object' ? (about as { [key: string]: unknown }) : {}
  const decision = isUuid(from.decision_id) ? record.decisions.get(from.decision_id) : undefined
  const project = isUuid(from.project_id) ? record.projects.get(from.project_id) : undefined
  const where = decision
    ? ` They asked from ${record.names.get(decision.id)}, “${decision.title}”${decision.project ? `, in the project ${decision.project}` : ''}.`
    : project
      ? ` They asked from the project ${project.name}.`
      : ''
  return `[${name} is asking, on ${day}.${where}]`
}

type Said = { role: 'member' | 'duet'; body: string; sure: Sure | null }

/** The chat so far and the new question, as turns that start with the person and take turns. */
function turnsOf(history: Said[], asked: string): Turn[] {
  const turns: Turn[] = []
  const add = (role: Turn['role'], text: string): void => {
    const last = turns[turns.length - 1]
    if (last?.role === role) last.text += `\n\n${text}`
    else if (turns.length || role === 'user') turns.push({ role, text })
  }
  for (const said of history) {
    if (said.role === 'member') add('user', said.body)
    // An answer goes back the way it was written, with its last line.
    else add('assistant', said.sure ? `${said.body}\n${LINE_OF[said.sure]}` : said.body)
  }
  add('user', asked)
  return turns
}

type Ref = { decision_id: string } | { artifact_id: string; version?: number }

/** What an answer cites, as the app saves it: each decision and doc once, in order. */
function refsOf(citations: Citation[], record: TeamRecord): Ref[] {
  const refs: Ref[] = []
  for (const citation of citations) {
    const source = record.sources.get(citation.source)
    if (source?.kind === 'decision') refs.push({ decision_id: source.id })
    else if (source?.kind === 'doc') {
      const version = record.versions.get(source.id)
      refs.push(version ? { artifact_id: source.id, version } : { artifact_id: source.id })
    }
  }
  return refs
}

/**
 * The changes to Drive files an answer suggested, saved under it (drive_change_proposed): the ids of those
 * that saved. The answer is saved already, so one that doesn't save is left out of it, and logged.
 */
async function saveChanges(db: Call['db'], answerId: string, kept: Change[]): Promise<string[]> {
  const ids: string[] = []
  for (const c of kept) {
    const { data, error } = await db.rpc('drive_change_proposed', {
      p_message_id: answerId,
      p_artifact_id: c.artifact_id,
      p_how: c.how,
      p_passage: c.passage ?? null,
      p_body: c.body ?? null,
      p_rows: c.rows ?? null,
      p_sheet: c.sheet ?? null,
      p_summary: c.summary,
      p_blocked: c.blocked ?? null
    })
    if (error) console.error('duet ask: saving a change to a Drive file', error.message)
    else if (typeof data === 'string') ids.push(data)
  }
  return ids
}

// Supabase keeps a function going for work handed to it this way, even after its reply has ended.
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined

async function run({ body, db, userId }: Call): Promise<Response> {
  const workspaceId = body.workspace_id
  if (!isUuid(workspaceId)) return reply(400, { error: 'Say which workspace this is in.' })
  const question = typeof body.question === 'string' ? body.question.trim() : ''
  if (!question) return reply(400, { error: 'Ask a question first.' })
  if (question.length > MAX_QUESTION)
    return reply(400, { error: 'A question holds up to 2,000 characters.' })
  const chatId = body.chat_id ?? null
  if (chatId !== null && !isUuid(chatId))
    return reply(404, { error: "That chat isn't here anymore." })
  const dry = body.dry === true
  const askedAt = new Date()

  // Everything is read as the person asking, so the access rules decide what Claude is given.
  const [me, workspace, chat, said] = await Promise.all([
    db.from('profiles').select('id, name').eq('user_id', userId).maybeSingle(),
    db.from('workspaces').select('id, ai_on').eq('id', workspaceId).maybeSingle(),
    chatId
      ? db
          .from('duet_chats')
          .select('id')
          .eq('id', chatId)
          .eq('workspace_id', workspaceId)
          .maybeSingle()
      : null,
    chatId
      ? db
          .from('duet_messages')
          .select('role, body, sure')
          .eq('chat_id', chatId)
          .order('created_at', { ascending: false })
          .limit(HISTORY)
      : null
  ])
  for (const read of [me, workspace, chat, said])
    if (read?.error) return refusal(read.error, 'duet ask: reading who asks')
  if (!me.data) return reply(401, { error: 'Sign in first.' })
  if (!workspace.data) return reply(404, { error: "That workspace isn't here anymore." })
  if (workspace.data.ai_on !== true) return reply(403, { error: AI_OFF, code: 'ai_off' })
  // An answer waits for next month once this month's credits are used.
  const room = await roomFrom(db, 'ai_room', workspaceId)
  if (room === 'out' || room === 'stopped')
    return reply(403, { error: NO_CREDITS, code: 'no_credits' })
  if (chat && !chat.data) return reply(404, { error: "That chat isn't here anymore." })

  let record: TeamRecord
  try {
    record = await loadRecord(db, workspaceId)
  } catch (e) {
    return refusal(e as { code?: string; message?: string }, 'duet ask: reading the record')
  }

  const history = ((said?.data ?? []) as Said[]).reverse()
  const turns = turnsOf(
    history,
    `${contextLine(me.data.name, dayOf(body.today, askedAt), body.about, record)}\n\n${question}`
  )

  const out = events()
  const words = withoutLastLine((text) => out.send({ type: 'text', text }))
  // The switch and the credits were read a moment ago, with the workspace.
  const ledger = {
    ...memberLedger(db, workspaceId),
    aiOn: () => Promise.resolve(true),
    room: () => Promise.resolve(room)
  }
  // Asked on the Bobbin page, not from a decision or a project: it may tell your Bobbin something you
  // decided. A test run only tests answers.
  const tells = !dry && !body.about && mayTell(question)
  const started = Date.now()
  // The changes to Drive files it suggests, saved under the answer once it's saved.
  const kept: Change[] = []
  const changes = changesFiles(record)

  const work = (async (): Promise<void> => {
    try {
      if (tells) {
        const told = await tell({
          db,
          workspaceId,
          chatId,
          message: question,
          history,
          askedAt,
          ledger
        })
        if (told.told === 'failed') {
          out.send({ type: 'error', error: COULDNT_LOG, code: 'failed' })
          return
        }
        if (told.told === 'saved') {
          const { text, log_id, decision_id, ...ids } = told.saved
          out.send({
            type: 'done',
            text,
            sure: null,
            refs: [],
            stop: 'end',
            ...ids,
            logged: { log_id, decision_id: decision_id ?? null, decided: told.decided }
          })
          return
        }
      }
      const answer = await claude(
        {
          job: 'ask',
          promptVersion: VERSION,
          model: 'writer',
          system: PROMPT,
          messages: turns,
          record: record.entries,
          // Each tool is only there when there is something for it: a doc to open, a Drive file to change.
          tools: [
            ...(opensDocs(record) ? [openDoc(db, record)] : []),
            ...(changes ? [changeFile(db, (id) => driveFileOf(id, record), kept)] : [])
          ],
          ...(changes && { maxTokens: CHANGE_TOKENS }),
          onText: (text) => words.add(text),
          onTool(name, input) {
            words.clear()
            const id = docId(input.id, record)
            out.send({
              type: name === 'change_file' ? 'changing' : 'reading',
              doc: (id && record.docs.get(id)?.name) || null
            })
          },
          ...(tells && { deadlineMs: ANSWER_MS - (Date.now() - started) })
        },
        ledger
      )

      const split =
        answer.stop === 'refused' ? { body: DECLINED, sure: null } : splitSure(answer.text)
      // An answer that was cut off before it said anything is no answer.
      if (!split.body && answer.stop === 'cut')
        throw new Error('The answer was cut off before it began.')
      const text = (split.body || NOTHING_COVERS).slice(0, MAX_ANSWER)
      const refs = refsOf(answer.citations, record)
      const done = { type: 'done', text, sure: split.sure, refs, stop: answer.stop }

      if (dry) {
        out.send({
          ...done,
          usage: answer.usage,
          quotes: answer.citations,
          ...(kept.length > 0 && { changes: kept })
        })
        return
      }
      const saved = await db.rpc('duet_save_answer', {
        p_workspace_id: workspaceId,
        p_chat_id: chatId,
        p_question: question,
        p_answer: text,
        p_sure: split.sure,
        p_refs: refs,
        p_usage_id: answer.usageId,
        p_asked_at: askedAt.toISOString()
      })
      if (saved.error) throw saved.error
      const ids = saved.data as { [key: string]: string }
      out.send({
        ...done,
        ...ids,
        ...(kept.length > 0 && { changes: await saveChanges(db, ids.answer_id, kept) })
      })
    } catch (e) {
      if (e instanceof NoCredits) out.send({ type: 'error', error: NO_CREDITS, code: 'no_credits' })
      else if (e instanceof AiOff) out.send({ type: 'error', error: AI_OFF, code: 'ai_off' })
      else {
        // claude() has logged its own failures. Anything else is logged here.
        if (!(e instanceof ClaudeFailed)) console.error('duet ask failed', e)
        out.send({ type: 'error', error: COULDNT_ANSWER, code: 'failed' })
      }
    } finally {
      out.close()
    }
  })()
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work)

  return out.response
}

export const ask: Job = { run }
