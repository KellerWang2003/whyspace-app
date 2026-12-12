// Jev's first read for logging decisions from chats (_shared/jev.ts), with nothing in it but the
// questions and how their answers are read: no database, no network. The job (job.ts) hands it a
// way to ask Jev.
//
// - Noticed (any message of yours): is it about the team's shared work, and does it settle
//   something? Both have to be yes for "Log this decision?".
// - Asked (@Bobbin): what you asked your Bobbin to log: a decision, an open question, nothing yet,
//   or something else.
// - Told (on your Bobbin's page): did you tell it something you decided, ask it to keep a question
//   open, ask it for something else, or neither.
// In a chat with others: who decided it with you, one yes-or-no each.
// When Jev is sure, its read stands in for Haiku's, in the same shape (think.ts reads both alike);
// when it isn't, Haiku reads as before. Sonnet still writes the decision and says where it goes.
// Tested beside today's reads on 74 made-up chats (Dec 11, round 2). Run them again when the
// questions, the cut-offs or Jev's model change.

import type { JevAnswers, JevQuestion } from '../../_shared/jev.ts'
import { pickOf, yesOf } from '../../_shared/jev.ts'
import type { FirstRead, Situation } from './think.ts'

export const JEV_LOG_VERSION = 'jev-log-3'

// Jev's read stands only past these: a yes-or-no above SURE or below 1 - SURE, a pick at SURE or more.
const SURE = 0.7

/** Asks Jev, or answers null when it can't (jev() in _shared/jev.ts). */
export type AskJev = (
  state: Record<string, unknown>,
  questions: Record<string, JevQuestion>
) => Promise<JevAnswers | null>

const nameOf = (who: string, duet?: boolean): string => (duet ? `${who}’s Bobbin` : who)

/** What Jev reads: the chat, who is in it, what was said before and the newest message. */
export function stateOf(s: Situation): Record<string, unknown> {
  return {
    chat:
      s.mode === 'told'
        ? `${s.person}’s own chat with their Bobbin, which answers questions about the team’s work and logs what ${s.person} tells it they decided`
        : s.kind === 'dm'
          ? 'direct message'
          : 'group chat',
    people: [s.person, ...s.people.map((p) => p.name)],
    earlier: s.before.map((b) => ({ who: nameOf(b.who, b.duet), body: b.body })),
    newest: {
      who: s.person,
      body: s.message,
      ...(s.quote && { quoting: { who: nameOf(s.quote.who, s.quote.duet), body: s.quote.body } })
    }
  }
}

/** The questions for the chat's mode, and one about each other person in it. */
export function questionsOf(s: Situation): Record<string, JevQuestion> {
  const me = s.person
  const q: Record<string, JevQuestion> = {}
  if (s.mode === 'noticed') {
    q.team_work = {
      type: 'noul',
      instructions: `Is ${me}’s newest message about the team’s shared work?`,
      criteria: {
        true: 'It is about what the team makes, ships or runs, or how they work on it: a product, a page, a campaign, a plan, a price, a process.',
        false: `It is about ${me} alone or the people around the work rather than the work: when or where someone is free to meet, time off, errands, food, a hello or thanks.`
      }
    }
    q.settles = {
      type: 'noul',
      instructions: `Does ${me}’s newest message settle something?`,
      criteria: {
        true: `${me} settles it, alone or with others: chooses between options, settles an open question, or changes an earlier decision. A short answer to a question that asked for a choice counts.`,
        false:
          'Nothing is settled: a question, an idea or suggestion still open, something someone will do, news, an opinion, a joke, or a decision someone else made that is only passed on.'
      }
    }
  } else if (s.mode === 'asked') {
    q.kind = {
      type: 'choice',
      instructions: `${me} named their Bobbin in the newest message with @Bobbin. What does ${me} ask it?`,
      criteria: {
        decided: `${me} asks their Bobbin to log something, and someone in the chat settled it, in the newest message or just before it.`,
        open: `${me} asks their Bobbin to log something, but nothing is settled yet: a question the chat wants kept open.`,
        none: `${me} asks their Bobbin to log something, but there is nothing in the chat to log.`,
        other: `${me} asks their Bobbin something else, like a question, a summary or a favor, not to log anything.`
      }
    }
  } else {
    q.kind = {
      type: 'choice',
      instructions: `What does ${me}’s newest message ask of their Bobbin?`,
      criteria: {
        decided: `${me} tells their Bobbin something they decided about the team’s work, or asks it to log a decision, and asks for nothing else.`,
        open: `${me} asks their Bobbin to note or keep open a question that isn’t decided yet.`,
        asks: `${me} asks their Bobbin a question or for anything else, like a summary, a draft or advice, even when it mentions a decision.`,
        nothing:
          'Nothing to log or answer about a decision: an idea or suggestion that isn’t settled, something someone will do, news, an opinion, time off, a hello or thanks.'
      }
    }
  }
  if (s.mode !== 'told')
    s.people.forEach((p, i) => {
      q[`by${i + 1}`] = {
        type: 'noul',
        instructions: `Did ${p.name} decide it with ${me}, for example by proposing what ${me} then agreed to?`,
        criteria: {
          true: `${p.name} proposed or agreed to what was settled.`,
          false: `${p.name} only asked, gave a reason, said something else, or nothing was settled.`
        }
      }
    })
  return q
}

/** Jev's read in Haiku's shape when it's sure, or null. */
export function readOfAnswers(
  s: Situation,
  answers: JevAnswers['answers']
): Record<string, unknown> | null {
  const by = s.people.map((_, i) => i + 1).filter((n) => yesOf(answers[`by${n}`]) >= 0.5)
  if (s.mode === 'noticed') {
    const p = Math.min(yesOf(answers.team_work), yesOf(answers.settles))
    if (p > SURE) return { kind: 'decided', sure: 'sure', by }
    if (p < 1 - SURE) return { kind: 'none', sure: 'unsure', by: [] }
    return null
  }
  const { choice, sure } = pickOf(answers.kind)
  if (!choice || sure < SURE) return null
  const logs = choice === 'decided' || choice === 'open'
  if (s.mode === 'asked')
    return {
      asks: choice !== 'other',
      kind: logs ? choice : 'none',
      by: choice === 'decided' ? by : []
    }
  if (choice !== 'decided' && choice !== 'open' && choice !== 'asks' && choice !== 'nothing')
    return null
  return { tells: logs, kind: logs ? choice : 'none', by: [] }
}

/** Jev's first read for a chat: a read in the shape of Haiku's, or null when it isn't sure. */
export function jevLogFirst(askJev: AskJev): FirstRead {
  return async (s) => {
    const a = await askJev(stateOf(s), questionsOf(s))
    return a ? readOfAnswers(s, a.answers) : null
  }
}
