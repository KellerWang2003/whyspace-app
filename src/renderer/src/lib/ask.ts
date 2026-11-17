// Send a question to your Duet from anywhere on the page:
// the Duet tab opens and answers in the chat that's open, or in a new chat when `fresh` is set.
// `askId` names a teammate's question (a DuetLine) you are about to answer, so the next message you
// type is passed on to them.
import { useSyncExternalStore } from 'react'

const EVENT = 'ask-whyspace'

export const ASK_LABEL = 'Ask your Duet'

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

export function askWhyspace(question: string, askId?: string, fresh?: boolean) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { question, askId, fresh } }))
}

export function onAskWhyspace(
  handler: (question: string, askId?: string, fresh?: boolean) => void
) {
  const listener = (e: Event) => {
    const { question, askId, fresh } = (
      e as CustomEvent<{ question: string; askId?: string; fresh?: boolean }>
    ).detail
    handler(question, askId, fresh)
  }
  window.addEventListener(EVENT, listener)
  heard(1)
  return () => {
    window.removeEventListener(EVENT, listener)
    heard(-1)
  }
}

// On the Decisions tab, Ask's answers filter the table to the decisions it cited.
const FILTER = 'ask-whyspace-filter'

export function filterDecisions(ids: string[], question: string) {
  window.dispatchEvent(new CustomEvent(FILTER, { detail: { ids, question } }))
}

export function onFilterDecisions(handler: (ids: string[], question: string) => void) {
  const listener = (e: Event) => {
    const { ids, question } = (e as CustomEvent<{ ids: string[]; question: string }>).detail
    handler(ids, question)
  }
  window.addEventListener(FILTER, listener)
  return () => window.removeEventListener(FILTER, listener)
}
