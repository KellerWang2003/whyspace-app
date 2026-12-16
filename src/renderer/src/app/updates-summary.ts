import { useEffect, useState, useSyncExternalStore } from 'react'
import { summarizeUpdates } from '@/lib/data'
import { ME, PEOPLE, WORKSPACE } from '@/lib/workspace'
import type { Updates } from './latest-updates'

// The sentence that leads Latest updates (Keller, Nov 24): your Duet's one or two lines on what changed since you were
// last here. There's always one. With nothing new it says so, without asking Whyspace's AI. Otherwise your Duet writes
// it (the `updates` job of the duet Edge Function) and keeps it, on this computer too. When it writes a new one is
// below (Keller, Dec 7). While AI is off, or when your Duet couldn't write it, the card says what changed in a plain
// sentence of its own.

export const NOTHING_NEW = 'Nothing new since you were last here.'
// What it says once you've marked the project as seen and nothing came in since (Keller, Dec 11).
export const CAUGHT_UP = 'You’re all caught up. Nothing new since you marked it as seen.'

export type Said =
  // Your Duet is writing it.
  | { state: 'writing' }
  // Your Duet's own words.
  | { state: 'duet'; text: string }
  // Whyspace's plain sentence: nothing new, AI off, or your Duet couldn't write it.
  | { state: 'plain'; text: string }

// "You", "you and Kelly", "Kelly, Trevor and you", "Kelly and 3 others".
function peopleWords(ids: string[]): string {
  const unique = [...new Set(ids.filter(Boolean))]
  const names = unique
    .filter((id) => id !== ME.id)
    .map((id) => (PEOPLE[id]?.name ?? 'Someone').trim().split(/\s+/)[0])
  if (unique.includes(ME.id)) names.unshift('you')
  if (names.length > 3) return `${names[0]} and ${names.length - 1} others`
  if (names.length <= 1) return names[0] ?? 'Someone'
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * What changed, in Whyspace's own plain words, for when your Duet can't write it: who did what, by the counts.
 * "You added 3 decisions, and Kelly updated 2 artifacts."
 */
export function plainSummary(u: Updates): string {
  const added: string[] = []
  const decided: string[] = []
  const edited: string[] = []
  const tied: string[] = []
  for (const c of u.changes) {
    if (c.kind === 'tied') tied.push(c.task.owner || c.task.createdBy || '')
    else if (c.how === 'decided') decided.push(c.by)
    else if (c.how === 'edited') edited.push(c.by)
    else added.push(c.by)
  }
  const updated = u.artifacts.map((a) => a.versions?.[0]?.by ?? a.owner)
  const parts = [
    added.length && `${peopleWords(added)} added ${plural(added.length, 'decision', 'decisions')}`,
    decided.length &&
      `${peopleWords(decided)} decided ${plural(decided.length, 'open question', 'open questions')}`,
    edited.length &&
      `${peopleWords(edited)} edited ${plural(edited.length, 'decision', 'decisions')}`,
    tied.length && `${peopleWords(tied)} finished ${plural(tied.length, 'task', 'tasks')}`,
    updated.length &&
      `${peopleWords(updated)} updated ${plural(updated.length, 'artifact', 'artifacts')}`
  ].filter((p): p is string => !!p)
  if (!parts.length) return NOTHING_NEW
  // Each part has its own subject, so a comma goes before the "and".
  const joined =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`
}

// When your Bobbin writes it (Keller, Dec 7): not every time something lands, since AI tools log decisions all day.
// It keeps its sentence, and writes a new one by itself only when you open the project and the one it kept is more
// than 8 hours old. Otherwise it waits for Refresh on the card. Until then the card stays on the time that sentence
// starts from, and the count of changes and the updated artifacts under it keep coming in.
export const FRESH_FOR_MS = 8 * 60 * 60 * 1000

// One sentence a project, shown on its Home and on the Projects overview alike (Keller, Dec 16). The board kept one
// of its own about today before then, so a 'board' sentence still kept on a computer is simply never read.
export type Scope = 'home'

// Your Bobbin's sentences, by place and project: where they start, when they were written and what they say. Kept on
// this computer, so opening the app again within 8 hours shows the same one without asking.
const KEY = 'whyspace.updates-summary'
type Summary = { since: string; at: string; text: string }
export type Kept = Record<string, Summary>
function readKept(): Kept {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Kept) : {}
  } catch {
    return {}
  }
}
let kept = readKept()
const fresh = (k: Summary | undefined, now = Date.now()): k is Summary =>
  !!k && now - new Date(k.at).getTime() < FRESH_FOR_MS
const idOf = (scope: Scope, projectId: string) => `${scope}:${projectId}`

// Every card showing the same sentence hears when it changes.
let version = 0
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const told = () => {
  version += 1
  for (const l of listeners) l()
}

function keep(id: string, summary: Summary) {
  kept = { ...kept, [id]: summary }
  try {
    localStorage.setItem(KEY, JSON.stringify(kept))
  } catch {
    /* storage blocked: it's asked again after a reload */
  }
}

/** Puts away a project's sentences, Home's and the board's, when you mark it as seen. Returns them for Undo. */
export function forgetSummaries(projectId: string): Kept {
  const gone: Kept = {}
  const rest: Kept = {}
  for (const [id, s] of Object.entries(kept)) (id.endsWith(`:${projectId}`) ? gone : rest)[id] = s
  if (!Object.keys(gone).length) return gone
  kept = rest
  try {
    localStorage.setItem(KEY, JSON.stringify(kept))
  } catch {
    /* storage blocked */
  }
  told()
  return gone
}
/** Brings back sentences forgetSummaries put away. */
export function keepSummaries(sentences: Kept): void {
  for (const [id, s] of Object.entries(sentences)) keep(id, s)
  if (Object.keys(sentences).length) told()
}

// One question at a time for each sentence, however many cards show it. `missed`: your Bobbin couldn't write it, so
// the card says it in plain words until Refresh.
const asking = new Set<string>()
const missed = new Set<string>()
function ask(id: string, projectId: string, since: string) {
  if (asking.has(id)) return
  asking.add(id)
  missed.delete(id)
  told()
  void summarizeUpdates(projectId, since).then((text) => {
    asking.delete(id)
    if (text) keep(id, { since, at: new Date().toISOString(), text })
    else missed.add(id)
    told()
  })
}

/**
 * Where a card's news starts: from the sentence your Bobbin kept, while it's fresh, so the sentence and the news under
 * it are about the same stretch. Otherwise from `visit`, your last visit. Settled once when the card opens, so a
 * sentence that turns 8 hours old while you're looking stays until you open the project again or press Refresh. Mark as
 * seen moves `visit` and puts the sentence away, so it starts again from then.
 */
export function useSummarySince(scope: Scope, projectId: string, visit: string): string {
  const id = idOf(scope, projectId)
  const pick = () => {
    const k = kept[id]
    return { id, visit, since: fresh(k) ? k.since : visit }
  }
  const [settled, setSettled] = useState(pick)
  // Again when your last visit moves: you marked the project as seen, or undid it.
  if (settled.id !== id || settled.visit !== visit) {
    const next = pick()
    setSettled(next)
    return next.since
  }
  return settled.since
}

/**
 * The sentence for a project's Latest updates, and `refresh` to have your Bobbin write it again now (null while
 * there's nothing for it to write: nothing new, or AI off).
 */
export function useUpdatesSentence(
  scope: Scope,
  projectId: string,
  updates: Updates
): { said: Said; refresh: (() => void) | null } {
  useSyncExternalStore(subscribe, () => version)
  const id = idOf(scope, projectId)
  const quiet = !updates.changes.length && !updates.artifacts.length
  // Off with AI, and once this month's AI credits are used: then the plain sentence.
  const aiOn = WORKSPACE.answersOn
  const since = updates.since

  // Opening the project: a sentence that's missing or more than 8 hours old is written again, once. Refresh is the
  // only other way.
  useEffect(() => {
    const k = kept[id]
    if (quiet || !aiOn || (fresh(k) && k.since === since) || missed.has(id)) return
    ask(id, projectId, since)
  }, [id, projectId, since, quiet, aiOn])

  if (quiet) return { said: { state: 'plain', text: NOTHING_NEW }, refresh: null }
  if (!aiOn) return { said: { state: 'plain', text: plainSummary(updates) }, refresh: null }
  const refresh = () => ask(id, projectId, since)
  if (asking.has(id)) return { said: { state: 'writing' }, refresh }
  const k = kept[id]
  if (k?.since === since) return { said: { state: 'duet', text: k.text }, refresh }
  if (missed.has(id)) return { said: { state: 'plain', text: plainSummary(updates) }, refresh }
  return { said: { state: 'writing' }, refresh }
}
