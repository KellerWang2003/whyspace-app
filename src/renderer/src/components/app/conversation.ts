import { useEffect, useRef } from 'react'
import { CircleCheck, History } from 'lucide-react'
import { onAskWhyspace } from '@/lib/ask'
import { asSentence } from '@/lib/format'
import { DECISIONS } from '@/lib/workspace'
import { isEmpty, useCaught } from '@/app/caught-model'
import {
  askDuet,
  useDuetChats,
  useNewDuetChat,
  type DuetAnswer,
  type DuetMsg
} from '@/app/duet-state'
import { useTodayRows } from '@/app/today-model'

// The conversation behind the Duet tab. No components here, so the page and the listener can both
// import it.

export type Jumpstart = { icon: React.ElementType; label: string }

export type Conversation = {
  msgs: DuetMsg[]
  hasMsgs: boolean
  // Your Duet is still answering.
  busy: boolean
  // Resolves to whether your question saved.
  send: (q: string) => Promise<boolean>
  jumpstarts: Jumpstart[]
  // The two things your Duet can show, to tap after a question it couldn't answer.
  suggestions: Jumpstart[]
}

// What your Duet says to a question it can't answer yet. The two things it names follow as rows to
// tap (app/duet-page.tsx), so the chat never ends on a dead end.
export const CANT_ANSWER =
  'I can’t answer that yet. For now I can show what happened while you were away and which decisions need you.'
const AWAY = 'What happened while I was away?'
const NEEDS = 'Which decisions need me?'
// Other ways of asking those two: "catch me up", "what did I miss", "what's new"; "what needs me",
// "anything waiting on me".
const ASKS_AWAY = /\b(catch|caught|miss(ed)?|away)\b|\bwhat(['’]?s| is) new\b/i
const ASKS_NEEDS = /\bneeds?\s+(me|my)\b|\bwait(s|ing)?\s+(on|for)\s+me\b/i
const WHY = /^why\s+(.+)$/i
// The two things your Duet can show, as rows to tap.
export const SUGGESTIONS: Jumpstart[] = [
  { icon: History, label: AWAY },
  { icon: CircleCheck, label: NEEDS }
]
const bare = (words: string) =>
  words
    .trim()
    .replace(/[.!?]+$/, '')
    .toLowerCase()

// What your Duet says back. Its AI isn't built yet, so it answers only what the record already
// says: the decisions that wait on you, a decision's own reason (what Ask Duet on a decision asks),
// and the list from While you were away. To anything else it says it can't answer yet.
function useAnswer(): { answerOf: (q: string) => DuetAnswer; needs: number } {
  const waiting = useTodayRows().flatMap((r) => (r.kind === 'decide' ? [r.decision.id] : []))
  const nothingNew = isEmpty(useCaught())
  const answerOf = (q: string): DuetAnswer => {
    const title = bare(q).match(WHY)?.[1]
    const d = title ? DECISIONS.find((x) => bare(x.title) === title) : undefined
    if (d)
      return { text: d.why ? asSentence(d.why) : 'This decision has no reason yet.', refs: [d.id] }
    if (ASKS_NEEDS.test(q))
      return waiting.length
        ? {
            text:
              waiting.length === 1
                ? '1 decision needs you.'
                : `${waiting.length} decisions need you.`,
            refs: waiting
          }
        : { text: 'No decisions need you right now.' }
    // With nothing to list, it says so instead of showing an empty list.
    if (ASKS_AWAY.test(q))
      return nothingNew
        ? { text: 'Nothing happened while you were away.' }
        : { text: 'Here’s what happened while you were away.', caught: {} }
    return { text: CANT_ANSWER }
  }
  return { answerOf, needs: waiting.length }
}

const NONE: DuetMsg[] = []

// One chat with your Duet, or the new one on #/duet when there's no `chatId`.
export function useConversation(chatId?: string): Conversation {
  const chat = useDuetChats().find((c) => c.id === chatId)
  const fresh = useNewDuetChat()
  const { answerOf, needs } = useAnswer()
  const msgs = chatId ? (chat?.msgs ?? NONE) : fresh
  return {
    msgs,
    hasMsgs: msgs.length > 0,
    busy: msgs.some((m) => m.thinking),
    send: (q) => askDuet(chatId, q, answerOf(q)),
    // Starting points: what you missed, and what needs you.
    jumpstarts: needs ? SUGGESTIONS : SUGGESTIONS.slice(0, 1),
    suggestions: SUGGESTIONS
  }
}

// A question asked from somewhere else in the app (lib/ask.ts) opens the Duet tab and is asked
// there. `chatId`: the chat it joins, unless it asks for a new one.
export function useAsked(chatId: () => string | undefined) {
  const { answerOf } = useAnswer()
  const latest = useRef({ answerOf, chatId })
  useEffect(() => {
    latest.current = { answerOf, chatId }
  })
  useEffect(
    () =>
      onAskWhyspace((q, _askId, fresh) => {
        const now = latest.current
        void askDuet(fresh ? undefined : now.chatId(), q, now.answerOf(q), true)
      }),
    []
  )
}
