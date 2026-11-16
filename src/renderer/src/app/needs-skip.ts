import { useSyncExternalStore } from 'react'
import { skipNeed as saveSkip, unskipNeed as dropSkip, type SkipTarget } from '@/lib/data'
import { SKIPPED, change, useDataVersion } from '@/lib/workspace'

// Skipped Needs you cards: out of the stack for now, not done. They wait in the skipped list beside the stack
// until you put them back. Today, the thread page and the rail badge share them, and they're saved
// (skipped_needs), so they stay skipped on your next visit.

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
const set = (id: string, skipped: boolean | undefined) => {
  const next = { ...pending }
  if (skipped === undefined) delete next[id]
  else next[id] = skipped
  pending = next
  stamp += 1
  for (const listener of listeners) listener()
}

export function skipNeed(id: string) {
  const target = targetOf(id)
  if (!target) return
  set(id, true)
  void change(() => saveSkip(target)).then(() => set(id, undefined))
}

export function unskipNeed(id: string) {
  const saved = SKIPPED.find((s) => cardIdOf(s) === id)
  set(id, false)
  void change(() => (saved ? dropSkip(saved.id) : Promise.resolve())).then(() => set(id, undefined))
}

export function useSkipped() {
  useDataVersion()
  useSyncExternalStore(subscribe, () => stamp)
  const saved = new Set(SKIPPED.map(cardIdOf))
  return (r: { id: string }) => pending[r.id] ?? saved.has(r.id)
}
