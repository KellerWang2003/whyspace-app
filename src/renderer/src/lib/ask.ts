// Send a question to your Duet from anywhere on the page:
// the Duet tab opens and answers in the chat that's open, or in a new chat when `fresh` is set.
// `askId` names a teammate's question (a DuetLine) you are about to answer, so the next message you
// type is passed on to them. `about` says where it was asked from, a decision's window or a
// project, so your Duet answers about that first.
import { useSyncExternalStore } from 'react'

export type AskedAbout = { decision?: string; project?: string }

const EVENT = 'ask-whyspace'

export const ASK_LABEL = 'Ask your Bobbin'

// How many places are listening for a question. The app's one listener (DuetListener in
// app/duet-page.tsx) is on every page once you're signed in. A button that asks only shows while
// something listens (useCanAsk), so a question never goes nowhere.
let listening = 0
const watchers = new Set<() => void>()
const watch = (watcher: () => void): (() => void) => {
  watchers.add(watcher)
  return () => watchers.delete(watcher)
}
const heard = (by: number): void => {
  listening += by
  watchers.forEach((watcher) => watcher())
}

// True while a question would get an answer.
export function useCanAsk(): boolean {
  return useSyncExternalStore(watch, () => listening > 0)
}

export function askWhyspace(question: string, askId?: string, fresh?: boolean, about?: AskedAbout) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { question, askId, fresh, about } }))
}

export function onAskWhyspace(
  handler: (question: string, askId?: string, fresh?: boolean, about?: AskedAbout) => void
) {
  const listener = (e: Event) => {
    const { question, askId, fresh, about } = (
      e as CustomEvent<{ question: string; askId?: string; fresh?: boolean; about?: AskedAbout }>
    ).detail
    handler(question, askId, fresh, about)
  }
  window.addEventListener(EVENT, listener)
  heard(1)
  return () => {
    window.removeEventListener(EVENT, listener)
    heard(-1)
  }
}

// On the Decisions tab, an answer filters the table to the decisions it cited ("See these in
// Decisions" under the answer). The tab may only be opening when the filter is asked for, so the
// filter waits a moment for it.
const FILTER = 'ask-whyspace-filter'
const WAITS_MS = 5000
type Asked = { ids: string[]; question: string }
let waiting: (Asked & { until: number }) | null = null

export function filterDecisions(ids: string[], question: string) {
  waiting = { ids, question, until: Date.now() + WAITS_MS }
  window.dispatchEvent(new CustomEvent(FILTER, { detail: { ids, question } }))
}

export function onFilterDecisions(handler: (ids: string[], question: string) => void) {
  const listener = (e: Event) => {
    const { ids, question } = (e as CustomEvent<Asked>).detail
    waiting = null
    handler(ids, question)
  }
  window.addEventListener(FILTER, listener)
  // One asked for just before this tab opened.
  const asked = waiting
  waiting = null
  if (asked && asked.until >= Date.now()) handler(asked.ids, asked.question)
  return () => window.removeEventListener(FILTER, listener)
}
