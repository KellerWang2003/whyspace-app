// Jev's first read for the clash check (_shared/jev.ts), with nothing in it but the questions and how
// their answers are read: no database, no network. The live check doesn't use it (Keller, Dec 12:
// Claude alone, since on the update tests 7 of the 12 checks Jev ended alone were wrong); the test
// kit hands it a way to ask Jev, to compare.
//
// Two kinds of yes-or-no, one for each earlier decision:
// - a decided one: does the new decision go against it, so the team can't follow both as written?
//   A changed decision goes against the one it changes (the sync on Wednesdays, not Tuesdays), so a
//   new version reaches the judge this way too. One that only adds detail may not, and then it
//   stays a decision of its own instead of becoming the next version, which misleads nobody.
// - an open question: does the new decision answer it?
// Jev only says whether there's anything for the judge to read, never whether it's an update or a
// clash (Keller, Dec 11: on the Dec 8 tests Jev called 4 of 45 pairs updates wrongly, so it never
// makes a version alone). Then:
// - Jev is sure every answer is no: the check ends there, clear, without Claude. Not when the new
//   decision names a date: dates are what Jev reads worst (below).
// - Jev is sure of one yes: Sonnet judges the ones Jev listed, as it judges Haiku's list.
// - Anything in between, or a question it left unanswered: Haiku's first read runs as before.
// The go-against question is the one the round 2 tests (Dec 11) checked against today's two reads
// on 70 made-up checks, including dates, design rules, new versions, prompt injection, other
// languages and a 109-decision board. Asking instead whether the new decision touched each one
// (answered the same question or went against it, jev-clash-4) left Jev unsure of nearly every
// check with nothing to find: it gave some of them 99%, so it ended 1 of 45 alone.
// Sure means past 90% here, not the 70% logging uses: at 70% Jev ended one real clash alone (a venue
// booked for August 25 against a launch on September 8, which it gave a 12-16% chance), and at 90%
// that check goes on to Claude, which catches it.
// Run them again when the questions, the cut-offs or Jev's model change.

import type { JevAnswers, JevQuestion } from '../../_shared/jev.ts'
import { yesOf } from '../../_shared/jev.ts'
import type { FirstRead, Standing, Subject } from './judge.ts'

export const JEV_CLASH_VERSION = 'jev-clash-5'

// The same idea as the first read's and the judge's prompts (prompt.ts), in fewer words. These are
// round 2's words, as tested.
const RULE =
  'Two decisions clash when the team can’t follow both as written: doing what the new decision says would break, undo or contradict what a decided one settled. They often share no words and sit in different threads, because a decided one covers more than it names: a rule about the brand covers every screen, video and email; a date covers what depends on it; who the product is for covers every feature. It is not a clash when the new decision builds on the decided one, repeats it, narrows it or adds detail, is about something the decided one doesn’t cover, or replaces it on purpose.'

const ANSWERING =
  'An open question is something the team hasn’t decided yet. A new decision answers it when it settles what the question asks, whichever answer it picks and in whatever words.'

// Jev's answer stands only past these: every earlier decision under NONE, or one above ONE.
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

/** The name of the question about earlier decision n: d<n> for a decided one, q<n> for an open one. */
const keyOf = (s: Standing, n: number): string => `${s.open ? 'q' : 'd'}${n}`

/**
 * What Jev reads: the new decision, the decided ones and the open questions, all numbered from
 * `from` in the order they came, and what each question means.
 */
export function stateOf(subject: Subject, some: Standing[], from: number): Record<string, unknown> {
  const numbered = some.map((s, i) => ({ s, number: from + i }))
  const open = numbered.filter(({ s }) => s.open)
  return {
    new_decision: {
      title: subject.title,
      why: subject.why ?? '',
      ...(subject.thread && { thread: subject.thread }),
      // Only what the tests asked it with: what it builds on goes to the judge, not to Jev.
      ...(subject.replaces && { replaces_on_purpose: subject.replaces.title })
    },
    decided: numbered
      .filter(({ s }) => !s.open)
      .map(({ s, number }) => ({
        number,
        ...(s.thread && { thread: s.thread }),
        title: s.title,
        why: s.why ?? ''
      })),
    ...(open.length > 0 && {
      open_questions: open.map(({ s, number }) => ({
        number,
        ...(s.thread && { thread: s.thread }),
        question: s.title
      }))
    }),
    what_a_clash_is: RULE,
    ...(open.length > 0 && { what_answering_means: ANSWERING })
  }
}

/** One yes-or-no for each earlier decision: d<number> for a decided one, q<number> for an open one. */
export function questionsOf(some: Standing[], from: number): Record<string, JevQuestion> {
  return Object.fromEntries(
    some.map((s, i): [string, JevQuestion] => {
      const n = from + i
      return [
        keyOf(s, n),
        s.open
          ? {
              type: 'noul',
              instructions: `Going by \`what_answering_means\`, does \`new_decision\` answer open question ${n}, “${s.title}”?`,
              criteria: {
                true: 'It settles what that question asks.',
                false: 'It leaves that question open, or is about something else.'
              }
            }
          : {
              type: 'noul',
              instructions: `Going by \`what_a_clash_is\`, does \`new_decision\` go against decided decision ${n}, “${s.title}”?`,
              criteria: {
                true: 'The team can’t follow both as written.',
                false:
                  'It keeps to it, builds on it, is about something else, or replaces it on purpose.'
              }
            }
      ]
    })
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
        for (const [j, s] of some.entries()) {
          const answer = a.answers[keyOf(s, from + j)]
          // A question left unanswered isn't a no: Haiku reads.
          if (answer?.type !== 'noul' || !Number.isFinite(answer.noul)) return null
          chances.push({ n: from + j, p: yesOf(answer) })
        }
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
