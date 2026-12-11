// Jev's first read for the clash check (_shared/jev.ts), with nothing in it but the questions and how
// their answers are read: no database, no network. The job (index.ts) hands it a way to ask Jev.
//
// One yes-or-no for each decided decision: does the new decision go against it? Then:
// - Jev is sure it goes against none: the check ends there, clear, without Claude.
// - Jev is sure it goes against one: Sonnet judges the ones Jev listed, as it judges Haiku's list.
// - Anything in between: Haiku's first read runs as before (judge.ts).
// On the round 2 tests (Dec 11), checked against today's two reads on 70 made-up checks, including
// dates, design rules, new versions, prompt injection, other languages and a 109-decision board.
// Sure means past 90% here, not the 70% logging uses: at 70% Jev ended one real clash alone (a venue
// booked for August 25 against a launch on September 8, which it gave a 12-16% chance), and at 90%
// that check goes on to Claude, which catches it. Dates are what Jev reads worst.
// Run them again when the questions, the cut-offs or Jev's model change.

import type { JevAnswers, JevQuestion } from '../../_shared/jev.ts'
import { yesOf } from '../../_shared/jev.ts'
import type { FirstRead, Standing, Subject } from './judge.ts'

export const JEV_CLASH_VERSION = 'jev-clash-3'

// The same idea as the first read's and the judge's prompts (prompt.ts), in fewer words.
const RULE =
  'Two decisions clash when the team can’t follow both as written: doing what the new decision says would break, undo or contradict what a decided one settled. They often share no words and sit in different threads, because a decided one covers more than it names: a rule about the brand covers every screen, video and email; a date covers what depends on it; who the product is for covers every feature. It is not a clash when the new decision builds on the decided one, repeats it, narrows it or adds detail, is about something the decided one doesn’t cover, or replaces it on purpose.'

// Jev's answer stands only past these: no decided decision at NONE or above, or one above ONE.
const NONE = 0.1
const ONE = 0.9
// What goes on to the judge: the likeliest ones Jev gives at least this chance, at most MOST.
const PASS_ON = 0.3
const MOST = 8
// How many decided decisions one request reads, like the first read's runs, and how many at once.
const PER_ASK = 120
const AT_ONCE = 4

/** Asks Jev, or answers null when it can't (jev() in _shared/jev.ts). */
export type AskJev = (
  state: Record<string, unknown>,
  questions: Record<string, JevQuestion>
) => Promise<JevAnswers | null>

/** What Jev reads: the new decision, the decided ones numbered from `from`, and the rule. */
export function stateOf(subject: Subject, some: Standing[], from: number): Record<string, unknown> {
  return {
    new_decision: {
      title: subject.title,
      why: subject.why ?? '',
      ...(subject.thread && { thread: subject.thread }),
      // Only what the tests asked it with: what it builds on goes to the judge, not to Jev.
      ...(subject.replaces && { replaces_on_purpose: subject.replaces.title })
    },
    decided: some.map((s, i) => ({
      number: from + i,
      ...(s.thread && { thread: s.thread }),
      title: s.title,
      why: s.why ?? ''
    })),
    what_a_clash_is: RULE
  }
}

/** One yes-or-no for each decided decision, named d<number>. */
export function questionsOf(some: Standing[], from: number): Record<string, JevQuestion> {
  return Object.fromEntries(
    some.map((s, i) => [
      `d${from + i}`,
      {
        type: 'noul' as const,
        instructions: `Going by \`what_a_clash_is\`, does \`new_decision\` go against decided decision ${from + i}, “${s.title}”?`,
        criteria: {
          true: 'The team can’t follow both as written.',
          false: 'It keeps to it, builds on it, is about something else, or replaces it on purpose.'
        }
      }
    ])
  )
}

/**
 * Jev's first read: the numbers, from 1, of the decided decisions it lists, likeliest first; none
 * when it's sure there's nothing to judge; null when it isn't sure, or couldn't answer.
 */
export function jevFirst(askJev: AskJev): FirstRead {
  return async (subject, standing) => {
    const runs: { from: number; some: Standing[] }[] = []
    for (let i = 0; i < standing.length; i += PER_ASK)
      runs.push({ from: i + 1, some: standing.slice(i, i + PER_ASK) })
    const chances: { n: number; p: number }[] = []
    for (let i = 0; i < runs.length; i += AT_ONCE) {
      const answered = await Promise.all(
        runs
          .slice(i, i + AT_ONCE)
          .map(({ from, some }) => askJev(stateOf(subject, some, from), questionsOf(some, from)))
      )
      for (const [k, a] of answered.entries()) {
        // Any run Jev didn't answer, and Haiku reads them all.
        if (!a) return null
        const { from, some } = runs[i + k]
        some.forEach((_, j) => chances.push({ n: from + j, p: yesOf(a.answers[`d${from + j}`]) }))
      }
    }
    const ranked = chances.sort((a, b) => b.p - a.p || a.n - b.n)
    const top = ranked[0]?.p ?? 0
    if (top < NONE) return []
    if (top > ONE)
      return ranked
        .filter((x) => x.p >= PASS_ON)
        .slice(0, MOST)
        .map((x) => x.n)
    return null
  }
}
