import { useEffect, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  DECISIONS,
  ME,
  MY_PROJECTS,
  TOOL_CHATS,
  change,
  loadWorkspace,
  useDataVersion,
  type Decision,
  type Status
} from '@/lib/workspace'
import { restoreDecision, toolChatNews, withdrawDecision } from '@/lib/data'
import { navigate, showInstead } from '@/lib/router'
import { useStatusOf } from '@/lib/work'
import { useDuetActivity } from './duet-state'

// What your AI tools logged: each session (one conversation in Claude or ChatGPT) with the decisions
// it logged. The ones that only need your yes wait together in one card in Today's Needs you, "From
// your AI tools", and its panel lists them all, grouped by session (app/needs-tools.tsx). Keller
// picked one short card, then a panel, on Nov 18, in place of a section of summary cards above
// Needs you.

export type ToolSession = {
  id: string
  tool: string
  // The session's own title, when the tool sent one.
  title?: string
  // When it last logged a decision.
  at: string
  // What it logged, in the order you decided it. Removed decisions are gone.
  decisions: Decision[]
}

// "Promo video plan", or "Your conversation in Claude" when the tool sent no title.
export const sessionName = (s: Pick<ToolSession, 'tool' | 'title'>): string =>
  s.title ?? `Your conversation in ${s.tool}`

// How many decisions the card shows before "N more" and "Review all".
export const TOOLS_PREVIEW = 3
// The panel's link: it opens over Today.
export const TOOLS_PANEL = '/today/ai-tools'

// Opening the panel adds a step to Back, so closing it takes that step back instead of adding
// another. A panel opened from a link closes to Today in its place.
let opened = false
window.addEventListener('hashchange', () => {
  if (!window.location.hash.endsWith(TOOLS_PANEL)) opened = false
})
export function openToolsPanel(): void {
  opened = true
  navigate(TOOLS_PANEL)
}
export function closeToolsPanel(): void {
  if (opened) {
    opened = false
    history.back()
  } else showInstead('/today')
}

// Your sessions, newest first, each with the decisions it logged in the projects showing. Only your
// own sessions load.
export function toolSessions(): ToolSession[] {
  const here = new Set(MY_PROJECTS.map((p) => p.id))
  return TOOL_CHATS.map((c) => ({
    id: c.id,
    tool: c.tool,
    title: c.title ?? undefined,
    at: c.last_logged_at,
    decisions: DECISIONS.filter((d) => d.chat === c.id && here.has(d.project)).sort((a, b) =>
      a.loggedAt.localeCompare(b.loggedAt)
    )
  }))
    .filter((s) => s.decisions.length > 0)
    .sort((a, b) => b.at.localeCompare(a.at))
}

// A guess of yours is yours to confirm, also one that builds on a confirmed decision (from precedent).
export const yoursToConfirm = (d: Decision, status: Status): boolean =>
  d.owner === ME.id && (status === 'inf' || status === 'prec')

// Decisions you just removed, while that saves: they leave every list at once, and come back if the
// save didn't work. Today's card, its panel and the rail badge share them.
let gone: ReadonlySet<string> = new Set()
let stamp = 0
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const setGone = (id: string, on: boolean) => {
  const next = new Set(gone)
  if (on) next.add(id)
  else next.delete(id)
  gone = next
  stamp += 1
  for (const listener of listeners) listener()
}

// A decision a tool logged that wasn't one leaves every list. Undo brings it back.
export function removeToolDecision(d: Decision): void {
  setGone(d.id, true)
  void change(() => withdrawDecision(d.id)).then((saved) => {
    setGone(d.id, false)
    if (saved)
      toast('Decision removed', {
        action: { label: 'Undo', onClick: () => void change(() => restoreDecision(d.id)) }
      })
  })
}

// The sessions with decisions that only need your yes, and only those decisions. A clash and a guess
// a teammate is waiting on keep cards of their own in Needs you, so they aren't here.
export function useToConfirm(): ToolSession[] {
  useDataVersion()
  useSyncExternalStore(subscribe, () => stamp)
  const statusOf = useStatusOf()
  const { asked } = useDuetActivity()
  const waiting = new Set(asked.flatMap((l) => (l.decision ? [l.decision] : [])))
  return toolSessions()
    .map((s) => ({
      ...s,
      decisions: s.decisions.filter(
        (d) => !gone.has(d.id) && !waiting.has(d.id) && yoursToConfirm(d, statusOf(d))
      )
    }))
    .filter((s) => s.decisions.length > 0)
}

// A tool logs while you're in another window, so Today looks for news by itself: when it opens,
// when you come back to Whyspace, and every few seconds while it's in view. It asks one small
// thing, your sessions and when each last logged, and loads everything again only when that answer
// is one the last load didn't have.
const NEWS_MS = 15_000

// The last answer acted on, so one piece of news loads everything once. It outlives Today, which
// comes and goes as you move between pages.
let seen = ''

export function useToolNews(): void {
  useEffect(() => {
    let live = true
    let looking = false
    const look = async (): Promise<void> => {
      if (looking || document.visibilityState !== 'visible') return
      looking = true
      try {
        const { news, loaded } = await toolChatNews()
        if (live && !loaded && news !== seen) await loadWorkspace()
        seen = news
      } catch {
        // The next look asks again.
      }
      looking = false
    }
    const back = (): void => void look()
    back()
    const every = window.setInterval(back, NEWS_MS)
    window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      live = false
      window.clearInterval(every)
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [])
}
