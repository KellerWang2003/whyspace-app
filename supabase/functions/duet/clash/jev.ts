// Jev's first read for the clash check (_shared/jev.ts), with nothing in it but the questions and how
// their answers are read: no database, no network. The job (index.ts) hands it a way to ask Jev.
//
// One yes-or-no for each earlier decision: does the new decision touch it? Touching is what the
// judge then sorts out: the new decision answers the same question (it changes it, adds to it or
// answers an open question, so it may be its next version) or goes against what it settled (a
// clash). Jev only says whether there's anything to sort out, never which (Keller, Dec 11: on the
// Dec 8 tests Jev called 4 of 45 pairs updates wrongly, so it never makes a version alone). Then:
// - Jev is sure the new decision touches none: the check ends there, clear, without Claude.
//   Not when the new decision names a date: dates are what Jev reads worst (below).
// - Jev is sure it touches one: Sonnet judges the ones Jev listed, as it judges Haiku's list.
// - Anything in between: Haiku's first read runs as before (judge.ts).
// On the round 2 tests (Dec 11), checked against today's two reads on 70 made-up checks, including
// dates, design rules, new versions, prompt injection, other languages and a 109-decision board.
// Sure means past 90% here, not the 70% logging uses: at 70% Jev ended one real clash alone (a venue
// booked for August 25 against a launch on September 8, which it gave a 12-16% chance), and at 90%
// that check goes on to Claude, which catches it.
// Run them again when the questions, the cut-offs or Jev's model change.

import type { JevAnswers, JevQuestion } from '../../_shared/jev.ts'
import { yesOf } from '../../_shared/jev.ts'
import type { FirstRead, Standing, Subject } from './judge.ts'

export const JEV_CLASH_VERSION = 'jev-clash-4'

// The same idea as the first read's and the judge's prompts (prompt.ts), in fewer words.
const RULE =
  'A new decision touches an earlier one when it answers the same question, or when it goes against what the earlier one settled. Answering the same question means it reverses it, changes a date, number, name or choice in it, adds detail to it, or answers it when it is still an open question. Going against it means the team can’t follow both as written, and that often happens with no words in common and in different threads, because a decided one covers more than it names: a rule about the brand covers every screen, video and email; a date covers what depends on it; who the product is for covers every feature. A new decision doesn’t touch an earlier one that is about something else, or one it replaces on purpose.'

// Jev's answer stands only past these: no earlier decision at NONE or above, or one above ONE.
const NONE = 0.1
const ONE = 0.9
// What goes on to the judge: the likeliest ones Jev gives at least this chance, at most MOST.
const PASS_ON = 0.3
const MOST = 8
// How many earlier decisions one request reads, like the first read's runs, and how many at once.
const PER_ASK = 120
const AT_ONCE = 4

/** Asks Jev, or answers null when it can't (jev() in _shared/jev.ts). */
export type AskJev = (
  state: Record<string, unknown>,
  questions: Record<string, JevQuestion>
) => Promise<JevAnswers | null>

/** What Jev reads: the new decision, the earlier ones numbered from `from`, and the rule. */
export function stateOf(subject: Subject, some: Standing[], from: number): Record<string, unknown> {
  return {
    new_decision: {
      title: subject.title,
      why: subject.why ?? '',
      ...(subject.thread && { thread: subject.thread }),
      // Only what the tests asked it with: what it builds on goes to the judge, not to Jev.
      ...(subject.replaces && { replaces_on_purpose: subject.replaces.title })
    },
    earlier: some.map((s, i) => ({
      number: from + i,
      ...(s.thread && { thread: s.thread }),
      ...(s.open && { open_question: true }),
      title: s.title,
      why: s.why ?? ''
    })),
    what_touching_means: RULE
  }
}

/** One yes-or-no for each earlier decision, named d<number>. */
export function questionsOf(some: Standing[], from: number): Record<string, JevQuestion> {
  return Object.fromEntries(
    some.map((s, i) => [
      `d${from + i}`,
      {
        type: 'noul' as const,
        instructions: `Going by \`what_touching_means\`, does \`new_decision\` touch earlier ${s.open ? 'open question' : 'decision'} ${from + i}, “${s.title}”?`,
        criteria: {
          true: 'It answers the same question, or goes against what that one settled.',
          false: 'It is about something that one doesn’t cover, or replaces it on purpose.'
        }
      }
    ])
  )
}

// A month (spelled out, or short with a day beside it), a weekday, a date in numbers, a year, or a
// time like "next week", "Q3" or "in 3 weeks". Over-eager on purpose: a false alarm here only means
// Haiku reads as it did before Jev.
const MONTH = String.raw`(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?`
const DATE = new RegExp(
  [
    String.raw`\b${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?\b`,
    String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}(?![a-z])`,
    String.raw`\b(?:january|february|march|april|june|july|august|september|october|november|december)\b`,
    String.raw`\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b`,
    String.raw`\b\d{4}-\d{1,2}-\d{1,2}\b`,
    String.raw`\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b`,
    String.raw`\b20\d\d\b`,
    String.raw`\bq[1-4]\b`,
    String.raw`\b(?:today|tonight|tomorrow|yesterday|weekend|deadline)\b`,
    String.raw`\b(?:next|this|last|by the end of the|end of the|start of the)\s+(?:week|month|quarter|year|sprint)\b`,
    String.raw`\b(?:in|within|after|before|for)\s+(?:a|one|two|three|four|six|\d+)\s+(?:days?|weeks?|months?)\b`,
    String.raw`\b(?:a|one|two|three|four|six|\d+)\s+(?:days?|weeks?|months?)\s+(?:before|after|ahead|early|earlier|late|later)\b`
  ].join('|'),
  'i'
)

/** Whether a decision names a date or a time, so Jev never ends its check alone. */
export const namesADate = (subject: Pick<Subject, 'title' | 'why'>): boolean =>
  DATE.test(`${subject.title}\n${subject.why ?? ''}`)

/**
 * Jev's first read: the numbers, from 1, of the earlier decisions it lists, likeliest first; none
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
    if (top < NONE) return namesADate(subject) ? null : []
    if (top > ONE)
      return ranked
        .filter((x) => x.p >= PASS_ON)
        .slice(0, MOST)
        .map((x) => x.n)
    return null
  }
}
