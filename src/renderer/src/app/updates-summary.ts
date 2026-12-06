import { useEffect, useState } from 'react'
import { summarizeUpdates } from '@/lib/data'
import { ME, PEOPLE, WORKSPACE } from '@/lib/workspace'
import type { Updates } from './latest-updates'

// The sentence that leads Latest updates (Keller, Nov 24): your Duet's one or two lines on what changed since you were
// last here. There's always one. With nothing new it says so, without asking Whyspace's AI. Otherwise your Duet writes
// it (the `updates` job of the duet Edge Function), and it's kept until something else changes, on this computer too,
// so opening Home again doesn't ask again. While AI is off, or when your Duet couldn't write it, the card says what
// changed in a plain sentence of its own.

export const NOTHING_NEW = 'Nothing new since you were last here.'
export const CAUGHT_UP = 'You’re all caught up.'

export type Said =
  // Your Duet is writing it.
  | { state: 'writing' }
  // Your Duet's own words.
  | { state: 'duet'; text: string }
  // Whyspace's plain sentence: nothing new, AI off, or your Duet couldn't write it.
  | { state: 'plain'; text: string }

/** What the sentences are about: when from, and every change in it. A new change asks again. */
export function keyOf(u: Updates): string {
  return [
    u.since,
    ...u.changes.map((c) => `${c.kind}:${c.id}:${c.at}`),
    ...u.artifacts.map((a) => `artifact:${a.id}:${a.at ?? ''}`)
  ].join('|')
}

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

// Your Duet's sentences, by project: what they were about and what it wrote. Kept on this computer, so a reload
// doesn't ask again while nothing has changed.
const KEY = 'whyspace.updates-said'
type Kept = Record<string, { key: string; text: string }>
function readKept(): Kept {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Kept) : {}
  } catch {
    return {}
  }
}
let kept = readKept()
function keep(projectId: string, key: string, text: string) {
  kept = { ...kept, [projectId]: { key, text } }
  try {
    localStorage.setItem(KEY, JSON.stringify(kept))
  } catch {
    /* storage blocked: it's asked again after a reload */
  }
}
// One question at a time for each set of changes, however many cards show it.
const asking = new Map<string, Promise<string | null>>()
function ask(projectId: string, key: string, since: string): Promise<string | null> {
  const id = `${projectId}|${key}`
  let p = asking.get(id)
  if (!p) {
    p = summarizeUpdates(projectId, since).then((text) => {
      if (text) keep(projectId, key, text)
      else asking.delete(id)
      return text
    })
    asking.set(id, p)
  }
  return p
}

/**
 * The sentence for a project's Latest updates. `caughtUp`: you dismissed it, so with nothing new since it says you're
 * caught up instead of "Nothing new".
 */
export function useUpdatesSentence(projectId: string, updates: Updates, caughtUp: boolean): Said {
  const key = keyOf(updates)
  const quiet = !updates.changes.length && !updates.artifacts.length
  // Off with AI, and once this month's AI credits are used: then the plain sentence.
  const aiOn = WORKSPACE.answersOn
  const ready = kept[projectId]?.key === key ? kept[projectId].text : undefined
  const [heard, setHeard] = useState<{ key: string; text: string | null } | null>(null)

  useEffect(() => {
    if (quiet || !aiOn || ready) return
    let live = true
    void ask(projectId, key, updates.since).then((text) => {
      if (live) setHeard({ key, text })
    })
    return () => {
      live = false
    }
  }, [projectId, key, quiet, aiOn, ready, updates.since])

  if (quiet) return { state: 'plain', text: caughtUp ? CAUGHT_UP : NOTHING_NEW }
  if (!aiOn) return { state: 'plain', text: plainSummary(updates) }
  if (ready) return { state: 'duet', text: ready }
  if (heard?.key === key)
    return heard.text
      ? { state: 'duet', text: heard.text }
      : { state: 'plain', text: plainSummary(updates) }
  return { state: 'writing' }
}
