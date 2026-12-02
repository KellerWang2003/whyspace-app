import { useEffect } from 'react'
import { toast } from 'sonner'
import {
  DECISIONS,
  ME,
  MY_PROJECTS,
  TOOL_CHATS,
  change,
  loadWorkspace,
  previewRows,
  useDataVersion,
  type Decision
} from '@/lib/workspace'
import { reviewToolChats, toolChatNews } from '@/lib/data'
import { navigate, showInstead } from '@/lib/router'

// What your AI tools logged: each session (one conversation in Claude or ChatGPT) with the decisions
// it logged. A decision is decided the moment it's logged (Nov 25), and what came in since you last
// looked waits together in one card in Today's Needs you, "From your AI tools", so you can look it
// over: edit what's off, archive what wasn't a decision, and say it looks right. Its panel lists them
// all, grouped by session (app/needs-tools.tsx). Keller picked one short card, then a panel, on
// Nov 18, in place of a section of summary cards above Needs you.

export type ToolSession = {
  id: string
  tool: string
  // The session's own title, when the tool sent one.
  title?: string
  // When it last logged a decision.
  at: string
  // When you last looked over what it logged: up to the newest decision you saw then.
  reviewedAt?: string
  // What it logged, in the order you decided it. Archived decisions are gone.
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
    reviewedAt: c.reviewed_at ?? undefined,
    decisions: DECISIONS.filter((d) => d.chat === c.id && here.has(d.project)).sort((a, b) =>
      a.loggedAt.localeCompare(b.loggedAt)
    )
  }))
    .filter((s) => s.decisions.length > 0)
    .sort((a, b) => b.at.localeCompare(a.at))
}

// What came in since you last looked: the decisions each session logged after its reviewedAt. A
// decision with an open clash keeps a card of its own in Needs you, so it isn't here.
const cameIn = (d: Decision, s: ToolSession): boolean =>
  d.owner === ME.id &&
  !!d.loggedByTool &&
  !d.clashId &&
  (!s.reviewedAt || Date.parse(d.loggedAt) > Date.parse(s.reviewedAt))

export function useCameIn(): ToolSession[] {
  useDataVersion()
  return toolSessions()
    .map((s) => ({ ...s, decisions: s.decisions.filter((d) => cameIn(d, s)) }))
    .filter((s) => s.decisions.length > 0)
}

// "Looks right": you've looked over what these sessions logged, up to the newest decision of each. The
// card leaves at once, and the toast can bring it back.
export function lookedOver(sessions: ToolSession[]): void {
  const upTo = Object.fromEntries(
    sessions.map((s) => [
      s.id,
      s.decisions
        .map((d) => d.loggedAt)
        .sort()
        .at(-1) ?? s.at
    ])
  )
  const before = Object.fromEntries(
    sessions.map((s) => [s.id, TOOL_CHATS.find((c) => c.id === s.id)?.reviewed_at ?? null])
  )
  const save = (to: Record<string, string | null>) =>
    change(() => reviewToolChats(to), undefined, {
      preview: previewRows('toolChats', (chats) =>
        chats.map((c) => (c.id in to ? { ...c, reviewed_at: to[c.id] } : c))
      ),
      failed: 'Couldn’t save that. Try again.'
    })
  void save(upTo)
  const n = sessions.reduce((sum, s) => sum + s.decisions.length, 0)
  toast(n > 1 ? `Looked over ${n} decisions` : 'Looked over', {
    action: { label: 'Undo', onClick: () => void save(before) }
  })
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
