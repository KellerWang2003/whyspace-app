import { useEffect, useRef } from 'react'
import { CircleCheck, History } from 'lucide-react'
import { onAskWhyspace } from '@/lib/ask'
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
}

const AWAY = 'What happened while I was away?'
const NEEDS = 'Which decisions need me?'
// The two starting points, as rows to tap. The app answers both by itself, from what Today and
// While you were away already show, so they work with AI off too.
export const SUGGESTIONS: Jumpstart[] = [
  { icon: History, label: AWAY },
  { icon: CircleCheck, label: NEEDS }
]
// Other ways of asking those two, as the whole question: "catch me up", "what did I miss",
// "what's new"; "what needs me", "anything waiting on me". A longer question that only uses one
// of these words ("why did we move away from red?") is for your Duet.
const ASKS_AWAY =
  /^(what (happened|changed)( while i was (away|out|gone))?|what did i miss|catch me up|what(['’]?s| is) new)$/
const ASKS_NEEDS =
  /^((which|what) decisions? (needs?|(are |is )?wait(s|ing) (on|for)) (me|my (answer|say))|what needs me|(is )?anything (waiting|waits) (on|for) me)$/
const bare = (words: string) =>
  words
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()

// What the app says back by itself: the decisions that wait on you, and the list from While you
// were away. Any other question gets nothing here, and goes to your Duet.
function useLocalAnswer(): { localAnswerOf: (q: string) => DuetAnswer | undefined; needs: number } {
  const waiting = useTodayRows().flatMap((r) => (r.kind === 'decide' ? [r.decision.id] : []))
  const nothingNew = isEmpty(useCaught())
  const localAnswerOf = (q: string): DuetAnswer | undefined => {
    const asked = bare(q)
    if (ASKS_NEEDS.test(asked))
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
    if (ASKS_AWAY.test(asked))
      return nothingNew
        ? { text: 'Nothing happened while you were away.' }
        : { text: 'Here’s what happened while you were away.', caught: {} }
    return undefined
  }
  return { localAnswerOf, needs: waiting.length }
}

const NONE: DuetMsg[] = []

// One chat with your Duet, or the new one on #/duet when there's no `chatId`.
export function useConversation(chatId?: string): Conversation {
  const chat = useDuetChats().find((c) => c.id === chatId)
  const fresh = useNewDuetChat()
  const { localAnswerOf, needs } = useLocalAnswer()
  const msgs = chatId ? (chat?.msgs ?? NONE) : fresh
  return {
    msgs,
    hasMsgs: msgs.length > 0,
    busy: msgs.some((m) => m.thinking),
    send: (q) => askDuet(chatId, q, localAnswerOf(q)),
    // Starting points: what you missed, and what needs you.
    jumpstarts: needs ? SUGGESTIONS : SUGGESTIONS.slice(0, 1)
  }
}

// A question asked from somewhere else in the app (lib/ask.ts) opens the Duet tab and is asked
// there. `chatId`: the chat it joins, unless it asks for a new one.
export function useAsked(chatId: () => string | undefined) {
  const { localAnswerOf } = useLocalAnswer()
  const latest = useRef({ localAnswerOf, chatId })
  useEffect(() => {
    latest.current = { localAnswerOf, chatId }
  })
  useEffect(
    () =>
      onAskWhyspace((q, _askId, fresh, about) => {
        const now = latest.current
        // A question about a decision or a project is always your Duet's to answer.
        const local = about ? undefined : now.localAnswerOf(q)
        void askDuet(fresh ? undefined : now.chatId(), q, local, { show: true, about })
      }),
    []
  )
}
