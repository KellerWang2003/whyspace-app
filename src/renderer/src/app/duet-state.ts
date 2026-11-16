import { useSyncExternalStore } from 'react'
import { ME, PEOPLE, SETTINGS, decisionById, useDataVersion } from '@/lib/workspace'
import { useStore } from '@/lib/store'
import { duetOf, sureOf, type DuetLine, type Sure } from './duet'

export const first = (id: string) => PEOPLE[id]?.name.split(' ')[0] ?? id

// A line of what your Duet did: "told Kelly …" or "took …", lowercase so a sentence can start with it.
// `byYou`: you answered it yourself; otherwise `sure` says how sure your Duet was.
export type Handled = {
  id: string
  who: string
  text: string
  decision?: string
  project: string
  when: string
  at: string
  day: DuetLine['day']
  byYou?: boolean
  kind?: DuetLine['kind']
  where?: string
  sure?: Sure
}

// What your Duet did and what waits on you, in one project or all of them. A question is handled
// once you answered it, or once you confirmed the decision that answers it.
export function useDuetActivity(projectId?: string): { asked: DuetLine[]; handled: Handled[] } {
  useDataVersion()
  const { confirmed } = useStore()
  const asked: DuetLine[] = []
  const handled: Handled[] = []
  for (const l of duetOf(ME.id)) {
    if (projectId && l.project !== projectId) continue
    if (l.kind === 'answered')
      handled.push({ ...l, text: `told ${first(l.who)} ${l.text}`, sure: sureOf(l) })
    else if (l.kind === 'precedent') handled.push({ ...l, text: `took ${l.text}`, sure: sureOf(l) })
    else if (l.answer)
      handled.push({ ...l, text: `told ${first(l.who)}: ${l.answer}`, byYou: true })
    // You confirmed the decision that answers it, so your Duet passed it on word for word.
    else if (
      l.decision &&
      (confirmed[l.decision] || ['conf', 'chg'].includes(decisionById(l.decision)?.status ?? ''))
    )
      handled.push({
        ...l,
        text: `told ${first(l.who)}: ${decisionById(l.decision)?.title ?? l.text}`,
        sure: 'sure'
      })
    else asked.push(l)
  }
  // Latest first.
  return { asked, handled: handled.sort((a, b) => b.at.localeCompare(a.at)) }
}

// How your Duet treats a teammate's question (your settings): answer from your confirmed decisions,
// draft a reply for you to send, or pass every question straight to you.
export type Level = 'answer' | 'draft' | 'off'
export const levelNow = (): Level => SETTINGS?.duet_level ?? 'answer'

// The reply window (reply-dialog.tsx): which teammate's question is open. Today, While you were away
// and the Duet tab all open the same one.
let replyId: string | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
export const openReply = (id: string) => {
  replyId = id
  tell()
}
export const closeReply = () => {
  replyId = null
  tell()
}
export function useReply(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => replyId
  )
}
