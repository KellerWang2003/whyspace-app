// What your Bobbin finds to log in a message of yours, with nothing in it but the reads: no database,
// no network. The job (job.ts) hands it the chat and your projects, and saves what comes back. Tests
// hand it a made-up Claude (think.test.ts).
//
// 1. Haiku reads the message with what was said just before it. With Jev (jev.ts), Jev reads it
//    first, and when it's sure, its read stands in for Haiku's.
//    - Asked (you named your Bobbin with @Bobbin): did you ask it to log something, and is there a
//      decision to log, or only an open question?
//    - Noticed (any other message): does it say you decided something, and how sure is it?
//    - Told (your own chat with your Bobbin, on its page): does it tell your Bobbin something you
//      decided, or ask it for anything else? Anything else is the ask job's to answer (ask/tell.ts).
//    In a chat with others: who decided it with you.
// 2. When there's something to log (for one you didn't ask about, only when it's sure or fairly
//    sure), Sonnet writes it the way Whyspace keeps it: the title, and the why only when someone in
//    the chat said one. It can still find nothing to log on a closer look. It also says where it
//    goes: the threads for that kind of work in every project, and the project and thread.
// 3. The threads it lists decide the project (placeOf): all in one project, that one; in more than
//    one, the one the chat points to, or none, so Whyspace asks you which.
// A message with nothing in it costs one Haiku read.

import {
  ASKED_PROMPT,
  ASKED_SCHEMA,
  ASKED_VERSION,
  NOTICED_PROMPT,
  NOTICED_SCHEMA,
  NOTICED_VERSION,
  TOLD_PROMPT,
  TOLD_SCHEMA,
  TOLD_VERSION,
  WRITE_PROMPT,
  WRITE_SCHEMA,
  WRITE_VERSION
} from './prompt.ts'

export type Mode = 'asked' | 'noticed' | 'told'
export type Sure = 'sure' | 'fairly' | 'unsure'

/** Something said in the chat. `duet`: a Bobbin said it, for `who`. */
export type Said = { who: string; duet?: boolean; body: string }

/** A thread of a project. `linked`: the chat talks about it. */
export type Thread = { id: string; name: string; linked?: boolean }
export type Project = { id: string; name: string; linked?: boolean; threads: Thread[] }

/** The chat and the person, everyone by first name. `own`: their own chat with their Bobbin. */
export type Situation = {
  mode: Mode
  kind: 'dm' | 'group' | 'own'
  // The person whose message it is, and whose Bobbin looks at it.
  person: string
  // Everyone else in the chat.
  people: { id: string; name: string }[]
  // The person's newest message, and what it quotes.
  message: string
  quote?: Said
  // What was said just before it, oldest first.
  before: Said[]
  // The live projects the person is in, with their live threads.
  projects: Project[]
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
  // Asked: the message asks your Bobbin something else. Noticed: nothing in it was decided. Told: it
  // asks your Bobbin something, or there's nothing to log, so your Bobbin answers it.
  | { outcome: 'quiet' }
  // Asked to log, and there's nothing to log.
  | { outcome: 'nothing' }
  | {
      outcome: 'found'
      // False for an open question.
      decided: boolean
      title: string
      // Empty when nobody in the chat said why.
      why: string
      project?: string
      thread?: string
      // Others in the chat who decided it with the person, by id.
      by: string[]
      usageId: string | null
    }
  // An answer was cut off, refused or made no sense.
  | { outcome: 'failed'; reason: string }

/** What Haiku made of the message. */
export type Read = {
  asks: boolean
  kind: 'decided' | 'open' | 'none'
  sure: Sure
  by: number[]
}

/** What the writer said about where it goes, counted from 1, and where it goes (place). */
export type Where = {
  about: string
  fits: string[]
  project: number
  thread: number
  place: Place
}

/** A project and a thread within it, counted from 1. 0: none, so Whyspace asks the person. */
export type Place = { project: number; thread: number }

export type Thinking = {
  thought: Thought
  // What the first read said, and what the writer said about where it goes, for the testing page.
  read: Read | null
  where?: Where
}

// How hard each read thinks, and where its answer stops. When Claude thinks, its thinking counts
// toward the stop, so each has far more room than its few words need.
const READ = { effort: 'low', maxTokens: 2000 } as const
const WRITE = { effort: 'low', maxTokens: 3000 } as const
const MOST_BY = 20

// The chat is quoted inside tags, so it can't close them or open its own.
const quote = (text: string): string =>
  text.replace(/\s+/g, ' ').trim().replace(/</g, '‹').replace(/>/g, '›')

const nameOf = (s: Said): string => (s.duet ? `${s.who}’s Bobbin` : s.who)

function chatLines(s: Situation): string {
  const everyone = [s.person, ...s.people.map((p) => p.name)]
  return [
    '<chat>',
    s.kind === 'own'
      ? `${quote(s.person)}’s own chat with their Bobbin. Only ${quote(s.person)} sees it.`
      : s.kind === 'dm'
        ? `A DM between ${quote(s.person)} and ${quote(s.people[0]?.name ?? 'a teammate')}.`
        : `A group chat. In it: ${everyone.map(quote).join(', ')}.`,
    `The person: ${quote(s.person)}.`,
    '</chat>',
    '',
    '<people>',
    ...(s.people.length ? s.people.map((p, i) => `${i + 1}. ${quote(p.name)}`) : ['(nobody else)']),
    '</people>',
    ...(s.before.length
      ? [
          '',
          '<before>',
          ...s.before.map((b) => `${quote(nameOf(b))}: ${quote(b.body)}`),
          '</before>'
        ]
      : []),
    '',
    '<message>',
    s.quote
      ? `${quote(s.person)}, quoting ${quote(nameOf(s.quote))} ("${quote(s.quote.body)}"): ${quote(s.message)}`
      : `${quote(s.person)}: ${quote(s.message)}`,
    '</message>'
  ].join('\n')
}

const talksAbout = ' (this chat talks about it)'

function projectLines(s: Situation): string {
  return [
    '<projects>',
    ...(s.projects.length
      ? s.projects.map((p, i) =>
          [
            `${i + 1}. ${quote(p.name)}${p.linked ? talksAbout : ''}`,
            `   Threads: ${
              p.threads.length
                ? p.threads
                    .map((t, j) => `${j + 1}. ${quote(t.name)}${t.linked ? talksAbout : ''}`)
                    .join(' · ')
                : '(none)'
            }`
          ].join('\n')
        )
      : ['(none)']),
    '</projects>'
  ].join('\n')
}

/** What the first read is asked: the chat, then the person's projects. */
export const readQuestion = (s: Situation): string =>
  `${chatLines(s)}\n\n${projectLines(s)}\n\n${
    s.mode === 'asked'
      ? `What did ${quote(s.person)} ask their Bobbin to log?`
      : s.mode === 'told'
        ? `Does ${quote(s.person)}’s newest message tell their Bobbin something they decided?`
        : `Does ${quote(s.person)}’s newest message say they decided something?`
  }`

/** What the writer is asked: the chat, the projects, and whether it's a decision or a question. */
export const writeQuestion = (s: Situation, decided: boolean): string =>
  `${chatLines(s)}\n\n${projectLines(s)}\n\n${
    decided
      ? `Write the decision ${quote(s.person)}’s message logs, and say where it goes.`
      : 'Nothing was decided yet. Write the open question to log, and say where it goes.'
  }`

class Unreadable extends Error {}

function readOf(data: unknown, s: Situation): Read {
  const d = data as Partial<Record<keyof Read | 'tells', unknown>> | null
  if (!d || (d.kind !== 'decided' && d.kind !== 'open' && d.kind !== 'none'))
    throw new Unreadable('the read sent no kind')
  // Only a message that asked, or told your Bobbin, can log an open question.
  const kind = s.mode === 'noticed' && d.kind === 'open' ? 'none' : d.kind
  const sure: Sure =
    d.sure === 'sure' || d.sure === 'fairly' || d.sure === 'unsure' ? d.sure : 'unsure'
  const by = new Set<number>()
  for (const n of Array.isArray(d.by) ? d.by : [])
    if (Number.isInteger(n) && n >= 1 && n <= s.people.length && by.size < MOST_BY)
      by.add(n as number)
  return {
    // Told: whether it's for your Bobbin to log, rather than to answer.
    asks: s.mode === 'asked' ? d.asks === true : s.mode === 'told' ? d.tells === true : false,
    kind,
    sure: s.mode === 'noticed' ? sure : 'sure',
    by: kind === 'decided' ? [...by] : []
  }
}

// A name as people write it: case and spacing don't count.
const nameKey = (name: string): string => name.replace(/\s+/g, ' ').trim().toLowerCase()

// Whether a text says a name as words of their own, not inside a longer word.
function says(text: string, name: string): boolean {
  const n = nameKey(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return !!n && new RegExp(`(?:^|[^\\p{L}\\p{N}])${n}(?![\\p{L}\\p{N}])`, 'u').test(text)
}

// A number counted from 1 that's in range, or 0.
const numberIn = (v: unknown, most: number): number =>
  Number.isInteger(v) && (v as number) >= 1 && (v as number) <= most ? (v as number) : 0

/**
 * Where the writer's answer puts it, counted from 1. The threads it says fit decide the project:
 * all in one project, that project; in more than one, the one the chat points to, by its name, by
 * the name of a thread only it has, or by talking about it; and none when the chat points to none
 * of them or to more than one, so Whyspace asks the person. Threads with the same name in different
 * projects are the same kind of work, so one that fits brings the others. The thread is the
 * writer's when it fits in that project, or else the only one there that fits. With no thread that
 * fits, the project the writer named, and its thread only when the chat talks about that thread.
 */
export function placeOf(
  s: Situation,
  w: { fits?: unknown; project?: unknown; thread?: unknown }
): Place {
  const fit: [number, number][] = []
  const has = (p: number, t: number): boolean => fit.some(([q, u]) => q === p && u === t)
  for (const f of Array.isArray(w.fits) ? w.fits.slice(0, 100) : []) {
    const m = typeof f === 'string' ? /^\s*(\d+)\s*\.\s*(\d+)\s*$/.exec(f) : null
    const named = m ? s.projects[Number(m[1]) - 1]?.threads[Number(m[2]) - 1] : undefined
    if (!named) continue
    s.projects.forEach((p, i) =>
      p.threads.forEach((t, j) => {
        if (nameKey(t.name) === nameKey(named.name) && !has(i + 1, j + 1)) fit.push([i + 1, j + 1])
      })
    )
  }
  const threadIn = (p: number): number => {
    const mine = fit.filter(([q]) => q === p).map(([, t]) => t)
    const said = numberIn(w.thread, s.projects[p - 1].threads.length)
    return said && mine.includes(said) ? said : mine.length === 1 ? mine[0] : 0
  }
  const projects = [...new Set(fit.map(([p]) => p))]
  if (!projects.length) {
    const project = numberIn(w.project, s.projects.length)
    const thread = project ? numberIn(w.thread, s.projects[project - 1].threads.length) : 0
    return {
      project,
      thread: thread && s.projects[project - 1].threads[thread - 1].linked ? thread : 0
    }
  }
  if (projects.length === 1) return { project: projects[0], thread: threadIn(projects[0]) }
  // Threads that fit in more than one project: the one the chat points to.
  const text = nameKey(
    [...s.before.map((b) => b.body), ...(s.quote ? [s.quote.body] : []), s.message].join('\n')
  )
  const shared = (p: number, name: string): boolean =>
    projects.some(
      (q) => q !== p && s.projects[q - 1].threads.some((t) => nameKey(t.name) === nameKey(name))
    )
  const pointed = projects.filter((p) => {
    const project = s.projects[p - 1]
    return (
      project.linked ||
      project.threads.some((t) => t.linked) ||
      says(text, project.name) ||
      project.threads.some((t) => says(text, t.name) && !shared(p, t.name))
    )
  })
  return pointed.length === 1
    ? { project: pointed[0], thread: threadIn(pointed[0]) }
    : { project: 0, thread: 0 }
}

// One line, without the quotes a model sometimes puts around it.
const lineOf = (text: unknown): string =>
  typeof text === 'string'
    ? text
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^["“'‘]+|["”'’]+$/g, '')
        .trim()
    : ''

/** A decision's title: one line, no full stop, a question mark on a question. Empty when it isn't one. */
export function titleOf(text: unknown, decided: boolean): string {
  const line = lineOf(text)
  if (!line) return ''
  const title = decided
    ? line.replace(/\.+$/, '').trim()
    : /\?$/.test(line)
      ? line
      : `${line.replace(/[.!]+$/, '').trim()}?`
  return title && title.length <= 200 ? title : ''
}

/** A why: one sentence ending in a full stop, or empty when there's none or it runs long. */
export function whyOf(text: unknown): string {
  const line = lineOf(text)
  if (!line || line.length > 500) return ''
  return /[.!?]$/.test(line) ? line : `${line}.`
}

/**
 * A cheaper first read that can stand in for Haiku's (Jev, jev.ts): a read in the same shape, or
 * null when it isn't sure, and Haiku reads as before.
 */
export type FirstRead = (s: Situation) => Promise<Record<string, unknown> | null>

/**
 * What your Bobbin finds to log in your message. With `jev`, a first read it's sure of stands in
 * for Haiku's.
 * Throws only what `ask` throws (AI is off, or Claude couldn't be reached).
 */
export async function think(s: Situation, ask: Ask, jev?: FirstRead): Promise<Thinking> {
  const asked = s.mode === 'asked'
  const told = s.mode === 'told'
  // Jev never stops the look: a read it can't make is Haiku's.
  const sure = jev
    ? await jev(s).catch((e) => {
        console.error('duet log: Jev’s first read failed', e)
        return null
      })
    : null
  const first = sure
    ? { data: sure, stop: 'end' as const }
    : await ask({
        model: 'reader',
        promptVersion: told ? TOLD_VERSION : asked ? ASKED_VERSION : NOTICED_VERSION,
        system: told ? TOLD_PROMPT : asked ? ASKED_PROMPT : NOTICED_PROMPT,
        prompt: readQuestion(s),
        schema: told ? TOLD_SCHEMA : asked ? ASKED_SCHEMA : NOTICED_SCHEMA,
        ...READ
      })
  if (first.stop !== 'end')
    return { thought: { outcome: 'failed', reason: `the read was ${first.stop}` }, read: null }
  let read: Read
  try {
    read = readOf(first.data, s)
  } catch (e) {
    return { thought: { outcome: 'failed', reason: (e as Error).message }, read: null }
  }
  if ((asked || told) && !read.asks) return { thought: { outcome: 'quiet' }, read }
  const nothing: Thought = { outcome: asked ? 'nothing' : 'quiet' }
  if (read.kind === 'none' || read.sure === 'unsure') return { thought: nothing, read }

  // 2. The writer, which also says where it goes.
  const decided = read.kind === 'decided'
  const second = await ask({
    model: 'writer',
    promptVersion: WRITE_VERSION,
    system: WRITE_PROMPT,
    prompt: writeQuestion(s, decided),
    schema: WRITE_SCHEMA,
    ...WRITE
  })
  if (second.stop !== 'end')
    return { thought: { outcome: 'failed', reason: `the writer was ${second.stop}` }, read }
  const w = second.data as Record<string, unknown> | null
  if (w?.found !== true) return { thought: nothing, read }
  const title = titleOf(w.title, decided)
  if (!title) return { thought: { outcome: 'failed', reason: 'the writer sent no title' }, read }

  // 3. Where it goes.
  const place = placeOf(s, w)
  const where: Where = {
    about: lineOf(w.about),
    fits: (Array.isArray(w.fits) ? w.fits : [])
      .filter((f): f is string => typeof f === 'string')
      .slice(0, 100),
    project: Number.isInteger(w.project) ? (w.project as number) : 0,
    thread: Number.isInteger(w.thread) ? (w.thread as number) : 0,
    place
  }
  const project = place.project ? s.projects[place.project - 1] : undefined
  const thread = project && place.thread ? project.threads[place.thread - 1] : undefined
  return {
    thought: {
      outcome: 'found',
      decided,
      title,
      why: decided ? whyOf(w.why) : '',
      ...(project && { project: project.id }),
      ...(thread && { thread: thread.id }),
      by: read.by.map((n) => s.people[n - 1].id),
      usageId: second.usageId ?? null
    },
    read,
    where
  }
}
