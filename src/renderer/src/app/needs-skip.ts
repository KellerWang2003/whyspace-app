import { useSyncExternalStore } from 'react'
import { skipNeeds as saveSkips, unskipNeeds as dropSkips, type SkipTarget } from '@/lib/data'
import { SKIPPED, change, useDataVersion } from '@/lib/workspace'

// Skipped Needs you cards: out of the stack for now, not done. They wait in the skipped list beside the stack
// until you put them back. Today, the thread page and the rail badge share them, and they're saved
// (skipped_needs), so they stay skipped on your next visit. Skipping From your AI tools saves a skip
// for each decision in it, so a decision that arrives later brings the card back.

// A card's id says what it's about: d- a decision, t- a knot, i- a notice, q- a question to your Duet.
const TARGET = { d: 'decision_id', t: 'knot_id', i: 'notice_id', q: 'duet_action_id' } as const
const targetOf = (cardId: string): SkipTarget | null => {
  const key = TARGET[cardId[0] as keyof typeof TARGET]
  return key && cardId[1] === '-' ? { [key]: cardId.slice(2) } : null
}
const cardIdOf = (s: (typeof SKIPPED)[number]) =>
  s.decision_id
    ? `d-${s.decision_id}`
    : s.knot_id
      ? `t-${s.knot_id}`
      : s.notice_id
        ? `i-${s.notice_id}`
        : `q-${s.duet_action_id}`

// What you just skipped or put back, while it saves.
let pending: Record<string, boolean> = {}
let stamp = 0
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const set = (ids: string[], skipped: boolean | undefined) => {
  const next = { ...pending }
  for (const id of ids) {
    if (skipped === undefined) delete next[id]
    else next[id] = skipped
  }
  pending = next
  stamp += 1
  for (const listener of listeners) listener()
}

// Skips cards, in one save: one card, or each decision in From your AI tools.
export function skipNeeds(ids: string[]) {
  const targets = ids.flatMap((id) => {
    const target = targetOf(id)
    return target ? [{ id, target }] : []
  })
  if (!targets.length) return
  const skipping = targets.map((t) => t.id)
  set(skipping, true)
  void change(() => saveSkips(targets.map((t) => t.target))).then(() => set(skipping, undefined))
}

export function unskipNeeds(ids: string[]) {
  const saved = SKIPPED.filter((s) => ids.includes(cardIdOf(s))).map((s) => s.id)
  set(ids, false)
  void change(() => (saved.length ? dropSkips(saved) : Promise.resolve())).then(() =>
    set(ids, undefined)
  )
}

export function useSkipped() {
  useDataVersion()
  useSyncExternalStore(subscribe, () => stamp)
  const saved = new Set(SKIPPED.map(cardIdOf))
  const one = (id: string) => pending[id] ?? saved.has(id)
  // A card that stands for several (From your AI tools, one card for many decisions) is skipped
  // when each of them is.
  return (r: { id: string; parts?: string[] }) => (r.parts?.length ? r.parts.every(one) : one(r.id))
}
