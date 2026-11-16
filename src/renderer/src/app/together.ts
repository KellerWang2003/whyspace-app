import { answerClash, logDecision, markAnswerSaved, sendChatMessage } from '@/lib/data'
import {
  CLASHES,
  ME,
  PEOPLE,
  change,
  decisionById,
  type Decision,
  type DuetLine
} from '@/lib/workspace'
import { first } from './duet-state'
import { chatById, chatOfLine, type Chat, type ChatMsg } from './chats-model'

// Saving what was said as a decision, so the record grows from real answers: your answer to a
// teammate's question, and what you and another owner settled about a clash, with both your names.
// Your Duet says so in the chat it happened in. Until the Duet runs on its own, the app writes
// those two lines for it.

// What an answer is saved as: the question's own suggestion, else your words.
export const answerSuggestion = (line: DuetLine, answer: string) => line.save ?? answer

// Save your answer to a question as your decision, so your Duet can answer it next time.
// `why`: your reason, when you gave one; otherwise your answer is the why of a suggested title.
export function saveAnswer(line: DuetLine, title: string, why?: string): Promise<boolean> {
  const words = title.trim()
  const answer = line.answer?.trim()
  if (!words || !answer || line.saved) return Promise.resolve(false)
  const chat = chatById(chatOfLine(line))
  const question = chat?.msgs.find((m) => m.ask === line.id)
  return change(async () => {
    const id = await logDecision({
      projectId: line.project,
      threadId: line.part ?? (decisionById(line.decision)?.part || null),
      title: words,
      why: why?.trim() || (answer === words ? '' : answer),
      state: 'confirmed',
      source: {
        label: `${first(line.who)} asked`,
        quote: line.message ?? line.text,
        chatMessageId: question?.id
      }
    })
    await markAnswerSaved(line.id, id)
    if (chat)
      await sendChatMessage({
        chatId: chat.id,
        body: 'Saved as your decision. Next time I can answer this.',
        byDuet: true,
        onlyForAuthor: true,
        cards: [id]
      })
  }, 'Saved as your decision')
}

// A clash of yours your Duet opened a conversation about: both decisions, and what the other owner
// said back. `heard` is their first message about it: one that quotes the opening, or one that
// follows your own reply to it. A question to your Duet is about something else.
export type Settling = { mine: Decision; theirs: Decision; heard?: ChatMsg; clashId: string }
export function settlingOf(chat: Chat, opening: ChatMsg): Settling | undefined {
  const clash = CLASHES.find((c) => c.open && c.id === opening.clash)
  const mine = decisionById(clash?.decision)
  const theirs = decisionById(clash?.clashesWith)
  if (!clash || !mine || !theirs || mine.owner !== ME.id) return undefined
  const since = chat.msgs.slice(chat.msgs.findIndex((m) => m.id === opening.id) + 1)
  const replied = since.findIndex((m) => m.who === ME.id && !m.duet && m.quote === opening.id)
  return {
    mine,
    theirs,
    clashId: clash.id,
    heard: since.find(
      (m, i) =>
        m.who === theirs.owner &&
        !m.duet &&
        !m.ask &&
        (m.quote === opening.id || (replied >= 0 && i > replied))
    )
  }
}

// What to save: the other owner's decision, in their words, until you change them.
export const suggestionOf = (s: Settling) => s.theirs.title

// Save what you settled as one decision with both names, in the thread yours was in. The clash is
// over: your decision is withdrawn and this one replaces it.
export function settleTogether(chat: Chat, s: Settling, title: string): Promise<boolean> {
  const words = title.trim()
  if (!words) return Promise.resolve(false)
  const both = `${ME.name} and ${PEOPLE[s.theirs.owner]?.name ?? first(s.theirs.owner)}`
  return change(async () => {
    const id = await logDecision({
      projectId: s.mine.project,
      threadId: s.mine.part || null,
      title: words,
      why: s.heard?.text ?? s.theirs.why ?? '',
      state: 'confirmed',
      replacesId: s.mine.id,
      followsId: s.theirs.id,
      deciders: [s.theirs.owner],
      source: { label: `${both}’s conversation`, quote: s.heard?.text, chatMessageId: s.heard?.id }
    })
    await answerClash(s.clashId, 'settled_together', 'Settled together')
    await sendChatMessage({
      chatId: chat.id,
      body: 'Saved with both your names.',
      byDuet: true,
      cards: [id]
    })
  }, 'Saved with both your names')
}
