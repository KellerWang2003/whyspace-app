import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  DECISIONS,
  TOOL_CHATS,
  change,
  loadWorkspace,
  useDataVersion,
  type Decision
} from '@/lib/workspace'
import { restoreDecision, reviewToolChat, toolChatNews, withdrawDecision } from '@/lib/data'
import { daysAgo } from '@/lib/format'

// The summary cards: what you decided in each chat with an AI tool, to confirm (chat-summary.tsx).
// A chat has a card from the moment a tool logs a decision from it until you press Done. The
// database brings the card back when the same chat logs again, so nothing here guesses when a chat
// has ended.

export type ChatSummary = {
  id: string
  tool: string
  // The chat's own title, when the tool sent one.
  title?: string
  // When it last logged a decision.
  at: string
  // What it logged, in the order you decided it. Removed decisions are gone.
  decisions: Decision[]
}

const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h23'
})
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
// "11:51", "Yesterday", "Nov 11": the same words Handled uses.
export const chatWhen = (at: string): string => {
  const ago = daysAgo(at)
  return ago <= 0 ? clock.format(new Date(at)) : ago === 1 ? 'Yesterday' : day.format(new Date(at))
}
export const chatName = (c: Pick<ChatSummary, 'tool' | 'title'>): string =>
  c.title ?? `Your chat in ${c.tool}`

// Your chats, newest first, each with the decisions it logged. `reviewed` keeps the ones you
// already went through, for the Components screen.
export function chatSummaries(reviewed = false): ChatSummary[] {
  return TOOL_CHATS.filter((c) => reviewed || !c.reviewed_at)
    .map((c) => ({
      id: c.id,
      tool: c.tool,
      title: c.title ?? undefined,
      at: c.last_logged_at,
      decisions: DECISIONS.filter((d) => d.chat === c.id).sort((a, b) =>
        a.loggedAt.localeCompare(b.loggedAt)
      )
    }))
    .filter((c) => c.decisions.length > 0)
    .sort((a, b) => b.at.localeCompare(a.at))
}

// A tool logs while you're in another window, so Today looks for news by itself: when it opens,
// when you come back to Whyspace, and every few seconds while it's in view. It asks one small
// thing, your chats and when each last logged, and loads everything again only when that answer is
// one the last load didn't have.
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

// The cards on Today, with what you just did to them shown at once: a card you finished and a
// guess you removed leave before the save comes back, and return if it didn't work.
export function useChatSummaries() {
  useDataVersion()
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const hide = (id: string) => setGone((all) => new Set(all).add(id))
  const show = (id: string) =>
    setGone((all) => {
      const next = new Set(all)
      next.delete(id)
      return next
    })
  const chats = chatSummaries()
    .filter((c) => !gone.has(c.id))
    .map((c) => ({ ...c, decisions: c.decisions.filter((d) => !gone.has(d.id)) }))
    .filter((c) => c.decisions.length > 0)

  return {
    chats,
    // Done: the card is put away. Guesses you left unconfirmed wait in Needs you. Once the save is
    // back the lists say whether it's put away, so a chat that logs again later shows again.
    done: (chat: ChatSummary) => {
      hide(chat.id)
      void change(() => reviewToolChat(chat.id)).then(() => show(chat.id))
    },
    // A guess that wasn't a decision leaves every list. Undo brings it back.
    remove: (d: Decision) => {
      hide(d.id)
      void change(() => withdrawDecision(d.id)).then((saved) => {
        show(d.id)
        if (saved)
          toast('Decision removed', {
            action: { label: 'Undo', onClick: () => void change(() => restoreDecision(d.id)) }
          })
      })
    }
  }
}
export type Summaries = ReturnType<typeof useChatSummaries>
