// What a Duet makes of a teammate's message, with nothing in it but the reads: no database, no
// network. The job (job.ts) hands it the chat and the person's decisions, and saves what comes back.
// Tests hand it a made-up Claude (think.test.ts).
//
// 1. Haiku reads the message and every decision the Duet may answer from. It says whether the message
//    asks the person something about the work, which decisions answer it and how sure it is, what was
//    asked, and which project it's about.
// 2. Something that isn't a question about the work gets nothing. Then, by the person's setting:
//    - Answer from my decisions: when a decision answers it, sure or fairly sure, Sonnet writes the
//      reply and says once more how sure it is. Otherwise the question is passed on to the person.
//    - Draft for me: when a decision comes close at all, Sonnet drafts a reply for the person to send.
//      Otherwise the question is passed on, with nothing drafted.
// A message nothing answers costs one Haiku read.

import {
  ANSWER_PROMPT,
  ANSWER_SCHEMA,
  ANSWER_VERSION,
  DRAFT_PROMPT,
  DRAFT_SCHEMA,
  DRAFT_VERSION,
  READ_PROMPT,
  READ_SCHEMA,
  READ_VERSION
} from './prompt.ts'

export type Sure = 'sure' | 'fairly' | 'unsure'
export type Level = 'answer' | 'draft'

/** A decision the Duet may answer from. */
export type Decided = {
  id: string
  title: string
  why?: string
  // Who decided it, by first name: "Ana", "Ana and Raj".
  by?: string
  project?: string
  project_id?: string
  thread?: string
}

/** Something said in the chat. `duet`: a Duet said it, for `who`. */
export type Said = { who: string; duet?: boolean; body: string }

/** The chat and the person, everyone by first name. */
export type Situation = {
  kind: 'dm' | 'group'
  // The person whose Duet may answer, and the teammate who asked.
  owner: string
  asker: string
  // Everyone in the chat.
  people: string[]
  level: Level
  // The newest message, the teammate's, and what it quotes.
  message: string
  quote?: Said
  // What was said just before it, oldest first.
  before: Said[]
  // What the Duet may answer from, newest first.
  decisions: Decided[]
  // The projects both are in. `linked`: the chat talks about one of its threads.
  projects: { id: string; name: string; linked?: boolean }[]
}

/** One question to Claude, and its answer. The job fills in the rest of the request. */
export type Ask = (question: {
  model: 'reader' | 'writer'
  promptVersion: string
  system: string
  prompt: string
  schema: Record<string, unknown>
  effort: 'low' | 'medium' | 'high'
  maxTokens: number
}) => Promise<{ data: unknown; stop: 'end' | 'cut' | 'refused'; usageId?: string | null }>

export type Thought =
  // Not a question about the work: the Duet says nothing.
  | { outcome: 'quiet' }
  | {
      outcome: 'answered'
      text: string
      // The decisions it answered from, the one it leaned on first.
      decisions: string[]
      sure: 'sure' | 'fairly'
      // What it told the teammate, as a clause after "told Raj".
      about: string
      usageId: string | null
    }
  | {
      outcome: 'drafted'
      text: string
      decisions: string[]
      sure: Sure
      // What the teammate asked, as a clause after "asked your Duet".
      about: string
      project?: string
      usageId: string | null
    }
  | { outcome: 'passed'; about: string; project?: string; usageId: string | null }
  // An answer was cut off, refused or made no sense, so the Duet says nothing this time.
  | { outcome: 'failed'; reason: string }

/** What Haiku made of the message. */
export type Read = {
  kind: 'work' | 'other'
  answers: number[]
  sure: Sure | 'none'
  about: string
  project: number
}

export type Thinking = {
  thought: Thought
  // What the first read said, and the decisions it listed, for the testing page.
  read: Read | null
  listed: Decided[]
}

// How hard each read thinks, and where its answer stops. When Claude thinks, its thinking counts
// toward the stop, so each has far more room than its few words need.
const READ = { effort: 'low', maxTokens: 2000 } as const
const WRITE = { effort: 'low', maxTokens: 3000 } as const
const MOST_LISTED = 3

// The record is quoted inside tags, so it can't close them or open its own.
const quote = (text: string): string =>
  text.replace(/\s+/g, ' ').trim().replace(/</g, '‹').replace(/>/g, '›')

const nameOf = (s: Said, owner: string): string => (s.duet ? `${s.who}’s Bobbin` : s.who) || owner

function chatLines(s: Situation): string {
  const people = s.people.length ? s.people : [s.asker, s.owner]
  return [
    '<chat>',
    s.kind === 'dm'
      ? `A DM between ${quote(s.asker)} and ${quote(s.owner)}.`
      : `A group chat. In it: ${people.map(quote).join(', ')}.`,
    `The person: ${quote(s.owner)}. The teammate who asked: ${quote(s.asker)}.`,
    '</chat>',
    ...(s.before.length
      ? [
          '',
          '<before>',
          ...s.before.map((b) => `${quote(nameOf(b, s.owner))}: ${quote(b.body)}`),
          '</before>'
        ]
      : []),
    '',
    '<message>',
    s.quote
      ? `${quote(s.asker)}, quoting ${quote(nameOf(s.quote, s.owner))} ("${quote(s.quote.body)}"): ${quote(s.message)}`
      : `${quote(s.asker)}: ${quote(s.message)}`,
    '</message>'
  ].join('\n')
}

function decisionLines(owner: string, all: Decided[]): string {
  return [
    `<decisions_of_${quote(owner).replace(/[^\p{L}\p{N}_]/gu, '_')}>`,
    ...(all.length
      ? all.map((d, i) =>
          [
            `${i + 1}. ${
              [d.project, d.thread].filter(Boolean).length
                ? `[${[d.project, d.thread]
                    .filter(Boolean)
                    .map((x) => quote(x!))
                    .join(' › ')}] `
                : ''
            }${quote(d.title)}`,
            ...(d.why ? [`   Why: ${quote(d.why)}`] : []),
            ...(d.by ? [`   Decided by ${quote(d.by)}`] : [])
          ].join('\n')
        )
      : ['(none)']),
    `</decisions_of_${quote(owner).replace(/[^\p{L}\p{N}_]/gu, '_')}>`
  ].join('\n')
}

function projectLines(s: Situation): string {
  return [
    '<projects>',
    ...(s.projects.length
      ? s.projects.map(
          (p, i) => `${i + 1}. ${quote(p.name)}${p.linked ? ' (this chat talks about it)' : ''}`
        )
      : ['(none)']),
    '</projects>'
  ].join('\n')
}

/** What the first read is asked: the chat, the person's decisions, the projects. */
export const readQuestion = (s: Situation): string =>
  `${chatLines(s)}\n\n${decisionLines(s.owner, s.decisions)}\n\n${projectLines(s)}\n\nWhat does the newest message ask ${quote(s.owner)}, and which decisions answer it?`

/** What the writer is asked: the chat, then only the listed decisions, numbered from 1. */
export const writeQuestion = (s: Situation, listed: Decided[]): string =>
  `${chatLines(s)}\n\n${decisionLines(s.owner, listed)}\n\n${
    s.level === 'draft'
      ? `Draft ${quote(s.owner)}’s reply to ${quote(s.asker)}.`
      : `Answer ${quote(s.asker)} for ${quote(s.owner)}.`
  }`

class Unreadable extends Error {}

function readOf(data: unknown, s: Situation): Read {
  const d = data as Partial<Record<keyof Read, unknown>> | null
  if (!d || (d.kind !== 'work' && d.kind !== 'other')) throw new Unreadable('the read sent no kind')
  const sure = ['sure', 'fairly', 'unsure', 'none'].includes(d.sure as string)
    ? (d.sure as Read['sure'])
    : 'none'
  const seen = new Set<number>()
  for (const n of Array.isArray(d.answers) ? d.answers : [])
    if (Number.isInteger(n) && n >= 1 && n <= s.decisions.length) {
      seen.add(n as number)
      if (seen.size === MOST_LISTED) break
    }
  const project =
    Number.isInteger(d.project) &&
    (d.project as number) >= 1 &&
    (d.project as number) <= s.projects.length
      ? (d.project as number)
      : 0
  return {
    kind: d.kind,
    answers: [...seen],
    sure,
    about: typeof d.about === 'string' ? d.about : '',
    project
  }
}

// Words that open a clause but don't start a name, so they go lowercase after "told Raj".
const OPENERS = new Set(
  'the a an it its they their we our this that these those there yes no whether how what when why which who where if'.split(
    ' '
  )
)

/** A clause for the Duet log: one line, no full stop or question mark, lowercase unless it opens with a name. */
export function clauseOf(text: unknown): string {
  if (typeof text !== 'string') return ''
  const line = text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["“'‘]+|["”'’]+$/g, '')
    .replace(/[.?!]+$/, '')
    .trim()
  const word = line.split(' ')[0] ?? ''
  const lower = OPENERS.has(word.toLowerCase()) ? line[0].toLowerCase() + line.slice(1) : line
  return lower.slice(0, 300)
}

/** What people read: plain lines, no quotes around it, ending in a full stop, at most `most` characters. */
export function wordsOf(text: unknown, most: number): string {
  if (typeof text !== 'string') return ''
  const words = text
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replace(/^["“]+|["”]+$/g, '')
    .trim()
  if (!words || words.length > most) return ''
  return /[.!?]$/.test(words) ? words : `${words}.`
}

const sureOf = (v: unknown): Sure | null =>
  v === 'sure' || v === 'fairly' || v === 'unsure' ? v : null

/**
 * What the person's Duet does with a teammate's message.
 * Throws only what `ask` throws (AI is off, or Claude couldn't be reached).
 */
export async function think(s: Situation, ask: Ask): Promise<Thinking> {
  const first = await ask({
    model: 'reader',
    promptVersion: READ_VERSION,
    system: READ_PROMPT,
    prompt: readQuestion(s),
    schema: READ_SCHEMA,
    ...READ
  })
  if (first.stop !== 'end')
    return {
      thought: { outcome: 'failed', reason: `the read was ${first.stop}` },
      read: null,
      listed: []
    }
  let read: Read
  try {
    read = readOf(first.data, s)
  } catch (e) {
    return { thought: { outcome: 'failed', reason: (e as Error).message }, read: null, listed: [] }
  }
  if (read.kind !== 'work') return { thought: { outcome: 'quiet' }, read, listed: [] }

  const about = clauseOf(read.about) || clauseOf(s.message)
  const project = read.project ? s.projects[read.project - 1]?.id : undefined
  const listed = read.answers.map((n) => s.decisions[n - 1])
  const passed: Thought = { outcome: 'passed', about, project, usageId: first.usageId ?? null }
  const worth =
    listed.length > 0 &&
    (s.level === 'draft' ? read.sure !== 'none' : read.sure === 'sure' || read.sure === 'fairly')
  if (!worth) return { thought: passed, read, listed }

  // 2. The writer, with only the listed decisions.
  const draft = s.level === 'draft'
  const second = await ask({
    model: 'writer',
    promptVersion: draft ? DRAFT_VERSION : ANSWER_VERSION,
    system: draft ? DRAFT_PROMPT : ANSWER_PROMPT,
    prompt: writeQuestion(s, listed),
    schema: draft ? DRAFT_SCHEMA : ANSWER_SCHEMA,
    ...WRITE
  })
  // A writer that couldn't finish leaves the question to the person, as an unsure one would.
  if (second.stop !== 'end') return { thought: passed, read, listed }
  const w = second.data as Record<string, unknown> | null
  const from = Number.isInteger(w?.from) ? (w!.from as number) : 0
  const leaned = from >= 1 && from <= listed.length ? listed[from - 1] : undefined
  const sure = sureOf(w?.sure)
  const text = wordsOf(draft ? w?.draft : w?.reply, draft ? 2000 : 1000)
  if (w?.answers !== true || !leaned || !sure || !text) return { thought: passed, read, listed }
  const decisions = [leaned.id, ...listed.filter((d) => d !== leaned).map((d) => d.id)]
  const usageId = second.usageId ?? null

  if (draft)
    return {
      thought: { outcome: 'drafted', text, decisions: [leaned.id], sure, about, project, usageId },
      read,
      listed
    }
  if (sure === 'unsure') return { thought: passed, read, listed }
  return {
    thought: {
      outcome: 'answered',
      text,
      decisions,
      sure,
      about: clauseOf(w?.told) || clauseOf(text.split(/(?<=[.!?])\s/)[0]),
      usageId
    },
    read,
    listed
  }
}
