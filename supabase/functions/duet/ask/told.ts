// Telling your Bobbin what you decided: the parts with nothing in them but words, so tell.test.ts
// can check them with Node. tell.ts reads and saves with them.

import type { Situation } from '../log/think.ts'
import { firstOf } from '../reply/situation.ts'

// How much of the chat so far goes with the message, and how much of each message.
const BEFORE = 6
const MOST_SAID = 400

// A plain question, a request your Bobbin answers ("Summarize…") or a hello is answered at once,
// with no read: only the rest might tell your Bobbin something you decided. Words that start an order
// as often as a question ("Do a free trial", "Have Ana own it") aren't here: the read tells those apart.
// Apostrophes stay, so "We’re going with…" never reads as "Were…".
const ASKS =
  /^(what|why|how|when|where|who|whom|whose|which|is|are|was|were|can|could|should|would|will|did|does|isn['’]?t|aren['’]?t|didn['’]?t|doesn['’]?t|tell me|show me|give me|list|summari[sz]e|explain|find|remind me|catch me up|help me|describe|compare)\b/
const SMALL_TALK =
  /^(hi|hey|hello|thanks|thank you|thx|ok|okay|cool|great|nice|got it|good (morning|afternoon|evening|night))\b[\s!.,]*$/

/** Whether a message might tell your Bobbin something you decided, so it's read before it's answered. */
export function mayTell(message: string): boolean {
  const words = message.trim()
  if (!words || /\?["”'’)]*$/.test(words)) return false
  const plain = words.toLowerCase().replace(/^["“'‘(\s]+/, '')
  return !ASKS.test(plain) && !SMALL_TALK.test(plain)
}

/** What was said in the chat so far, oldest first. */
export type Said = { role: 'member' | 'duet'; body: string }

/** What duet_told_read sends back. */
export type ToldRead =
  | { act: false; why: string }
  | {
      act: true
      person: { id: string; name: string }
      projects: {
        id: string
        name: string
        linked: boolean
        threads: { id: string; name: string; linked: boolean }[]
      }[]
    }

/** What duet_told_saved saved: your message and your Bobbin's reply, and the decision when it logged one. */
export type ToldSaved = {
  chat_id: string
  question_id: string
  answer_id: string
  log_id: string
  decision_id?: string
  text: string
}

/** The chat as the log job's reads take it: your own, with nobody else in it. */
export function situationOf(
  r: Extract<ToldRead, { act: true }>,
  message: string,
  history: Said[]
): Situation {
  const person = firstOf(r.person.name)
  return {
    mode: 'told',
    kind: 'own',
    person,
    people: [],
    message,
    before: history.slice(-BEFORE).map((h) => ({
      who: person,
      ...(h.role === 'duet' && { duet: true }),
      body: h.body.slice(0, MOST_SAID)
    })),
    projects: r.projects.map((p) => ({
      id: p.id,
      name: p.name,
      ...(p.linked && { linked: true }),
      threads: p.threads.map((t) => ({ id: t.id, name: t.name, ...(t.linked && { linked: true }) }))
    }))
  }
}
