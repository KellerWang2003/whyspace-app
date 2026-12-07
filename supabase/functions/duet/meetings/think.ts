// What your Bobbin finds in one of your meetings, with nothing in it but the read: no database, no
// network. The job (job.ts) hands it the meeting and your projects, and saves what comes back. Tests
// hand it a made-up Claude (think.test.ts).
//
// One Sonnet read per meeting lists what was decided in it, each with a title, a why only when the
// notes give one, and where it goes. The threads it says fit decide the project (placeOf): all in
// one project, that one; in more than one, the one the meeting names, or none, so the person picks.

import { MEETINGS_PROMPT, MEETINGS_SCHEMA, MEETINGS_VERSION } from './prompt.ts'

export type Thread = { id: string; name: string }
export type Project = { id: string; name: string; brief?: string; threads: Thread[] }

/** One meeting, and the person whose meeting it is. */
export type Situation = {
  person: string
  title: string
  /** When it was, as Granola says it. */
  at: string | null
  people: string[]
  summary: string
  notes: string
  // The live projects the person is in, in the workspace that's showing, with their live threads.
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

/** A decision found, with the project's and thread's ids when it could tell. */
export type Found = { title: string; why: string; project?: string; thread?: string }

export type Thought =
  | { outcome: 'found'; decisions: Found[]; usageId: string | null }
  // The answer was cut off, refused or made no sense.
  | { outcome: 'failed'; reason: string }

/** A project and a thread within it, counted from 1. 0: none, so the person picks. */
export type Place = { project: number; thread: number }

// How hard the read thinks, and where its answer stops. When Claude thinks, its thinking counts
// toward the stop, so it has far more room than its few lines need.
const READ = { effort: 'low', maxTokens: 6000 } as const
const MOST = 8

// The notes are quoted inside tags, so they can't close them or open their own. Line breaks stay:
// a summary's headings and lists say what belongs together.
const quote = (text: string): string =>
  text
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .replace(/[ \t]+/g, ' ')
    .trim()
const line = (text: string): string => quote(text.replace(/\s+/g, ' '))

function when(at: string | null): string {
  if (!at) return ''
  const d = new Date(at)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      })
}

/** What the read is asked: the meeting, then the person's projects. */
export function question(s: Situation): string {
  const day = when(s.at)
  return [
    '<meeting>',
    `Title: ${line(s.title)}`,
    ...(day ? [`When: ${day}`] : []),
    `Whose notes: ${line(s.person)}`,
    ...(s.people.length ? [`Who was there: ${s.people.map(line).join(', ')}`] : []),
    '',
    '<summary>',
    s.summary ? quote(s.summary) : '(none)',
    '</summary>',
    ...(s.notes ? ['', `<notes by="${line(s.person)}">`, quote(s.notes), '</notes>'] : []),
    '</meeting>',
    '',
    '<projects>',
    ...(s.projects.length
      ? s.projects.map((p, i) =>
          [
            `${i + 1}. ${line(p.name)}${p.brief ? ` — ${line(p.brief)}` : ''}`,
            `   Threads: ${
              p.threads.length
                ? p.threads.map((t, j) => `${j + 1}. ${line(t.name)}`).join(' · ')
                : '(none)'
            }`
          ].join('\n')
        )
      : ['(none)']),
    '</projects>',
    '',
    `What was decided in ${line(s.person)}’s meeting?`
  ].join('\n')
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
 * Where the read puts a decision, counted from 1. The threads it says fit decide the project: all
 * in one project, that project; in more than one, the one the meeting names, by its name or the
 * name of a thread only it has; and none when it names none of them or more than one, so the person
 * picks. Threads with the same name in different projects are the same kind of work, so one that
 * fits brings the others. The thread is the read's when it fits in that project, or else the only
 * one there that fits. With no thread that fits, the project the read named, with no thread.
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
  if (!projects.length) return { project: numberIn(w.project, s.projects.length), thread: 0 }
  if (projects.length === 1) return { project: projects[0], thread: threadIn(projects[0]) }
  // Threads that fit in more than one project: the one the meeting names.
  const text = nameKey([s.title, s.summary, s.notes].join('\n'))
  const shared = (p: number, name: string): boolean =>
    projects.some(
      (q) => q !== p && s.projects[q - 1].threads.some((t) => nameKey(t.name) === nameKey(name))
    )
  const named = projects.filter((p) => {
    const project = s.projects[p - 1]
    return (
      says(text, project.name) ||
      project.threads.some((t) => says(text, t.name) && !shared(p, t.name))
    )
  })
  return named.length === 1
    ? { project: named[0], thread: threadIn(named[0]) }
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

/** A decision's title: one line, no full stop. Empty when it isn't one. */
export function titleOf(text: unknown): string {
  const title = lineOf(text).replace(/\.+$/, '').trim()
  return title && title.length <= 200 ? title : ''
}

/** A why: one sentence ending in a full stop, or empty when there's none or it runs long. */
export function whyOf(text: unknown): string {
  const why = lineOf(text)
  if (!why || why.length > 500) return ''
  return /[.!?]$/.test(why) ? why : `${why}.`
}

/** Whether there's anything to read: a meeting with no summary and no notes has nothing. */
export const readable = (s: Situation): boolean => !!(s.summary.trim() || s.notes.trim())

/**
 * What your Bobbin finds in your meeting.
 * Throws only what `ask` throws (AI is off, or Claude couldn't be reached).
 */
export async function think(s: Situation, ask: Ask): Promise<Thought> {
  const answer = await ask({
    model: 'writer',
    promptVersion: MEETINGS_VERSION,
    system: MEETINGS_PROMPT,
    prompt: question(s),
    schema: MEETINGS_SCHEMA,
    ...READ
  })
  if (answer.stop !== 'end') return { outcome: 'failed', reason: `the read was ${answer.stop}` }
  const d = answer.data as { decisions?: unknown } | null
  if (!d || !Array.isArray(d.decisions))
    return { outcome: 'failed', reason: 'the read sent no list' }
  const decisions: Found[] = []
  const seen = new Set<string>()
  for (const item of d.decisions) {
    if (decisions.length >= MOST) break
    const w = item as Record<string, unknown> | null
    const title = titleOf(w?.title)
    if (!w || !title || seen.has(nameKey(title))) continue
    seen.add(nameKey(title))
    const place = placeOf(s, w)
    const project = place.project ? s.projects[place.project - 1] : undefined
    const thread = project && place.thread ? project.threads[place.thread - 1] : undefined
    decisions.push({
      title,
      why: whyOf(w.why),
      ...(project && { project: project.id }),
      ...(thread && { thread: thread.id })
    })
  }
  return { outcome: 'found', decisions, usageId: answer.usageId ?? null }
}
