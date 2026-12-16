import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  CLASHES,
  EXCEPTION_ASKS,
  INBOX,
  ME,
  SESSIONS,
  WORKSPACE,
  change,
  changeQuietly,
  decisionById,
  inProjectNow,
  projectName,
  stillHere,
  threadById,
  type Clash,
  type Decision,
  type InboxItem,
  type Status
} from '@/lib/workspace'
import {
  addKnot,
  answerException,
  answerUpdate,
  askClashQuestion,
  logDecision,
  seeClash,
  unfoldDecision
} from '@/lib/data'
import { decideOpenQuestion } from '@/lib/decision-actions'
import { sentence, toDay } from '@/lib/format'
import { useStore } from '@/lib/store'
import { chatFor, replyTo, talkOver } from './chats-model'
import { first, type Row } from './today-model'
import { skipNeeds, unskipNeeds, useSkipped } from './needs-skip'
import { TOOLS_PREVIEW, lookedOver, openToolsPanel, type ToolSession } from './tools-model'
import { toastUndo } from './undo'
import { logMeeting, meetingWhen, type MeetingCard } from './granola-model'

// Needs you, one at a time. Each row becomes one item: a plain sentence of what needs you, its two
// sides (yours and the other person's, or what you said and who is waiting), and the answers.
// Every answer finishes the item.

// A side that is a decision shows as the decision's folded slip (components/decisions/decision-card.tsx),
// with where it lives, its mark and who decided it, in place of the label and words.
// `under`: a line under a decision's slip, like why its person kept it.
export type Side = {
  label: string
  text: string
  note?: string
  decision?: Decision
  status?: Status
  under?: string
  // The newer of a clash's two decisions shows "New" (Keller, Dec 9).
  isNew?: boolean
  // The words it had before, when it shows a change in one line: the old words struck through and the new ones
  // highlighted (Keller, Dec 12, components/app/rewording.tsx).
  was?: string
  // Pressing this side settles the item with that answer (its index in `answers`), so a clash is
  // settled by pressing the decision you want (Keller, Dec 9). `pickLabel` shows under it on hover.
  pick?: number
  pickLabel?: string
}
// What the answer does, for its icon: finish it, talk it over, write your own, say no, copy, open,
// make a knot, open the panel beside the page.
export type AnswerIcon = 'done' | 'talk' | 'write' | 'no' | 'copy' | 'open' | 'task' | 'panel'
export type Answer = {
  label: string
  primary?: boolean
  icon?: AnswerIcon
  run?: () => void
  // Answers you write yourself, like an open question decided.
  input?: { placeholder: string; save: string; run: (text: string) => void; optional?: boolean }
}
// Where the item comes from: who raised it and how ("Your Duet" "caught this in", tool "Claude").
export type Source = { face: string; agent?: boolean; who: string; what: string; tool?: string }
// Each card names its kind in a small label on top (Keller, Nov 13). Only a possible misalignment is in color.
// What your AI tools logged is to review too: it's decided, and the card is for looking it over.
export type CardKind =
  'misalign' | 'version' | 'open' | 'question' | 'review' | 'asked' | 'invite' | 'task' | 'meeting'
export const CARD_KIND_LABEL: Record<CardKind, string> = {
  misalign: 'Possible misalignment',
  version: 'New version',
  open: 'Open decision',
  question: 'Open question',
  review: 'To review',
  asked: 'Question for you',
  invite: 'Meeting invite',
  task: 'Task',
  meeting: 'From your meetings'
}
export const kindOfRow = (r: Row): CardKind =>
  r.kind === 'decide'
    ? (
        {
          clash: 'misalign',
          clashed: 'misalign',
          update: 'version',
          exception: 'version',
          answer: 'question',
          review: 'review'
        } as const
      )[r.ask]
    : r.kind === 'do'
      ? 'task'
      : r.kind === 'tools'
        ? 'review'
        : r.kind
export type NeedsItem = {
  id: string
  row: Row
  face: string
  agent?: boolean
  source: Source
  title: string
  sides: Side[]
  answers: Answer[]
  // From your AI tools: the decisions it holds, by session, in place of sides.
  sessions?: ToolSession[]
  // From your meetings: the meeting and the decisions found in it, in place of sides.
  meeting?: MeetingCard
  // A way out that isn't a suggestion, beside Skip: "Not a clash" on a clash.
  quiet?: { label: string; run: () => void }
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const quoted = (s: string) => `“${s.replace(/^["“]+|["”]+$/g, '')}”`
export const dayOf = (when?: string) =>
  when === 'Today' || when === 'Yesterday' ? lower(when) : (when ?? '')
const threadName = (part: string) => threadById(part)?.name ?? 'No thread'
// "today in Claude": when a decision of yours was said, and where.
const saidAt = (d: Decision) =>
  [dayOf(d.when), d.tool ? `in ${d.tool}` : ''].filter(Boolean).join(' ')
// Notice ages: "20m", "4h", "1d".
const ago = (time: string) => {
  const n = Number.parseInt(time, 10)
  if (Number.isNaN(n)) return time
  if (time.endsWith('m')) return `${n} minute${n === 1 ? '' : 's'} ago`
  if (time.endsWith('h')) return `${n} hour${n === 1 ? '' : 's'} ago`
  return n === 1 ? 'yesterday' : `${n} days ago`
}
export const names = (ids: string[]) => {
  const all = [...new Set(ids)].map(first)
  return all.length > 1
    ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`
    : (all[0] ?? '')
}

const duet = (): Pick<Source, 'face' | 'agent' | 'who'> => ({
  face: ME.id,
  agent: true,
  who: 'Your Bobbin'
})

// A clash, in the same words wherever it shows: the one sentence Whyspace wrote for why the two
// clash (a clash a member raised by hand has theirs), and the answers Keller set on Nov 13: use
// theirs, use mine, create a knot, ask them why. Since Nov 23 Whyspace is the one judge of clashes,
// so either of the two people can also say it isn't one ("Not a clash").
// `d` is the decision that clashes and `other` the earlier one it goes against, whoever's reading.
export const clashOf = (d: Decision): Clash | undefined =>
  CLASHES.find((c) => c.open && c.id === d.clashId) ??
  CLASHES.find((c) => c.open && c.decision === d.id)
// The card's title: the short question the check wrote, or for a clash found before Dec 9 its sentence of why.
export const clashTitle = (d: Decision, other: Decision) =>
  clashOf(d)?.question ||
  clashOf(d)?.note ||
  (d.owner !== ME.id
    ? `${first(d.owner)}’s decision clashes with yours.`
    : other.owner === ME.id
      ? 'Your decision clashes with an earlier one of yours.'
      : `Your decision clashes with ${first(other.owner)}’s.`)
// Whether the two people can still talk it over in a chat: both are in the project.
export const canTalkOver = (d: Decision, other: Decision) =>
  d.owner !== other.owner &&
  inProjectNow(d.project, d.owner) &&
  inProjectNow(d.project, other.owner)
export const NOT_A_CLASH = 'Not a clash'

// "Update Ana's decision?", the same wherever it shows (Needs you, the decision window, the overlay).
export const NOT_RELATED = 'Not related'
export const updateTitle = (other: Decision): string =>
  other.owner === ME.id ? 'Update your decision?' : `Update ${first(other.owner)}’s decision?`
export const answerTheUpdate = (
  askId: string,
  answer: 'update_it' | 'keep_both' | 'not_related',
  other?: Decision
): void => {
  const name = other && other.owner !== ME.id ? first(other.owner) : undefined
  void change(
    () => answerUpdate(askId, answer),
    answer === 'update_it'
      ? name
        ? `Updated. ${name} will see it.`
        : 'Updated'
      : answer === 'keep_both'
        ? 'Kept both'
        : 'Marked as not related'
  )
}
export const updateAnswers = (askId: string, other: Decision): Answer[] => [
  {
    label: 'Update it',
    primary: true,
    icon: 'done',
    run: () => answerTheUpdate(askId, 'update_it', other)
  },
  { label: 'Keep both', icon: 'no', run: () => answerTheUpdate(askId, 'keep_both', other) }
]
// "Add this exception to your rule?", the same in Needs you and the decision window. Add it saves your
// rule's next version with the exception written in, and Undo makes them two decisions again; Keep
// both leaves the two as they are, and Whyspace doesn't ask about them again.
export const EXCEPTION_TITLE = 'Add this exception to your rule?'
export const answerTheException = (
  askId: string,
  answer: 'add_it' | 'keep_both',
  exception?: Decision
): void => {
  if (answer === 'keep_both') {
    void change(() => answerException(askId, 'keep_both'), 'Kept both')
    return
  }
  void (async () => {
    const added = await change(() => answerException(askId, 'add_it'))
    if (added && exception)
      toastUndo(
        'Added to your rule',
        () =>
          void change(() => unfoldDecision(exception.id), 'Kept as a decision of its own', {
            failed: 'Someone changed your rule since. Open it to change it back.'
          })
      )
    else if (added) toast('Added to your rule')
  })()
}
export const exceptionAnswers = (askId: string, exception: Decision): Answer[] => [
  {
    label: 'Add it',
    primary: true,
    icon: 'done',
    run: () => answerTheException(askId, 'add_it', exception)
  },
  { label: 'Keep both', icon: 'no', run: () => answerTheException(askId, 'keep_both') }
]
// A clash's card is on screen: Whyspace notes that you've seen it, once, so the overlay doesn't
// show it to you again. It still waits in Needs you until you've answered it.
const seenNow = new Set<string>()
export const seenClash = (clash: Clash): boolean => clash.seen || seenNow.has(clash.id)
export const sawClash = (clash: Clash | undefined): void => {
  if (!clash || seenClash(clash)) return
  seenNow.add(clash.id)
  void seeClash(clash.id).catch(() => seenNow.delete(clash.id))
}
// Nothing one person saw counts for the next one who signs in.
export const forgetSeenClashes = (): void => seenNow.clear()
export function useSeeClash(row: Row | undefined): void {
  const clash =
    row?.kind === 'decide' && (row.ask === 'clash' || row.ask === 'clashed')
      ? clashOf(row.decision)
      : undefined
  const unseen = clash && !clash.seen ? clash : undefined
  const id = unseen?.id
  useEffect(() => {
    if (id) sawClash(unseen)
    // Only the clash on screen matters, not each new copy of it a reload brings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
}
// A clash found before clashes had a short question gets one the first time its row shows (Keller, Dec 9:
// "Let's apply it everywhere"): this app asks once per clash, one at a time, and loads again once any
// came back, so the row's title turns into the question. Nothing is asked while AI's record keeping is off.
const questionAsked = new Set<string>()
let askingQuestions = false
export function useClashQuestions(rows: (Row | undefined)[]): void {
  const ids = rows
    .map((row) =>
      row?.kind === 'decide' && (row.ask === 'clash' || row.ask === 'clashed')
        ? clashOf(row.decision)
        : undefined
    )
    .filter((c): c is Clash => !!c && c.byWhyspace && !c.question && !questionAsked.has(c.id))
    .map((c) => c.id)
  const key = ids.join(' ')
  useEffect(() => {
    if (!key || askingQuestions || !WORKSPACE.recordOn) return
    askingQuestions = true
    void (async () => {
      let wrote = false
      for (const id of key.split(' ')) {
        questionAsked.add(id)
        if (await askClashQuestion(id)) wrote = true
      }
      askingQuestions = false
      if (wrote) await changeQuietly(async () => undefined).catch(() => undefined)
    })()
  }, [key])
}
export const NOT_A_CLASH_DONE = 'Marked as not a clash'
// "Create a knot" turns the clash into work: a knot to settle it with them, due today. While it's open,
// the clash waits in the knot instead of in a card of its own. With someone who left, it's yours to
// settle alone.
export const clashKnotTitle = (other: Decision) =>
  stillHere(other.owner)
    ? `Settle your clash with ${first(other.owner)}`
    : `Settle the clash with ${first(other.owner)}’s decision`
export const clashKnot = (d: Decision, other: Decision) => {
  const name = first(other.owner)
  return addKnot({
    projectId: d.project,
    threadId: d.part || null,
    title: clashKnotTitle(other),
    description: `Yours: ${d.title}. ${name}’s: ${other.title}. ${stillHere(other.owner) ? 'Agree on one' : 'Pick one'}, then use it.`,
    assigneeId: ME.id,
    dueOn: toDay(new Date()),
    priority: 'high',
    decisionId: d.id
  })
}
// "Jordan’s first question evaluation · 15 questions" -> "first question evaluation".
const sourceName = (source: string) =>
  lower(source.replace(/^[^\s’']+[’']s\s+/, '').replace(/\s*·.*$/, ''))

export function useNeedsItems(rows: Row[]): NeedsItem[] {
  const {
    openDecision,
    patchTask,
    setInboxDone,
    setInviteResponse,
    settleClash,
    dismissClash,
    doneWithClash
  } = useStore()
  // An open question decided: your answer becomes the decision, shown at once, then saved (Keller,
  // Nov 21: optimistic UX).
  const decide = (d: Decision, text: string, item?: InboxItem) => {
    void decideOpenQuestion(d, upper(text.trim()), '')
    if (item) setInboxDone(item.id, true)
  }

  return rows.flatMap((r): NeedsItem[] => {
    // From your AI tools: up to three decisions show on the card, each with Edit and Archive, and
    // Looks right finishes them there. More than that, and Review all opens the panel that lists them all.
    if (r.kind === 'tools') {
      const n = r.sessions.reduce((sum, s) => sum + s.decisions.length, 0)
      return [
        {
          id: r.id,
          row: r,
          face: ME.id,
          source: { face: ME.id, who: 'You', what: 'decided these with your AI tools' },
          title: 'From your AI tools',
          sides: [],
          sessions: r.sessions,
          answers:
            n > TOOLS_PREVIEW
              ? [{ label: `Review all ${n}`, primary: true, icon: 'panel', run: openToolsPanel }]
              : [
                  {
                    label: 'Looks right',
                    primary: true,
                    icon: 'done',
                    run: () => lookedOver(r.sessions)
                  }
                ]
        }
      ]
    }

    // From your meetings: one card per meeting. Each line has its own answers; Log all logs every
    // line that has a project, as your Bobbin wrote it.
    if (r.kind === 'meeting') {
      const m = r.meeting
      const n = m.asks.length
      const ready = m.asks.filter((a) => a.project).length
      return [
        {
          id: r.id,
          row: r,
          face: ME.id,
          source: { face: ME.id, who: 'Granola', what: meetingWhen(m), tool: 'Granola' },
          title: `${n} ${n === 1 ? 'decision' : 'decisions'} from ${m.title}`,
          sides: [],
          meeting: m,
          answers: ready
            ? [
                {
                  label: ready === 1 && n === 1 ? 'Log it' : `Log all ${ready}`,
                  primary: true,
                  icon: 'done',
                  run: () => void logMeeting(m)
                }
              ]
            : []
        }
      ]
    }

    if (r.kind === 'decide') {
      const d = r.decision

      // A decision of yours may take the place of a teammate's: theirs as V1, yours as V2, and you
      // say whether it does. Update it makes it their next version and tells them.
      if (r.ask === 'update') {
        const other = decisionById(d.updates)
        const ask = d.updateId
        if (!other || !ask) return []
        return [
          {
            id: r.id,
            row: r,
            face: other.owner,
            source: { ...duet(), what: d.tool ? 'noticed this in' : 'noticed this', tool: d.tool },
            title: updateTitle(other),
            sides: [
              {
                label: `V${other.version} · ${first(other.owner)}${other.when ? ` · ${other.when}` : ''}`,
                text: other.title,
                note: other.why,
                decision: other
              },
              {
                label: `V${other.version + 1} · You${d.when ? ` · ${d.when}` : ''}`,
                text: d.title,
                note: d.why,
                decision: d
              }
            ],
            answers: updateAnswers(ask, other),
            quiet: { label: NOT_RELATED, run: () => answerTheUpdate(ask, 'not_related') }
          }
        ]
      }

      // A decision of yours makes an exception to a rule of yours: the rule in one line with the
      // exception highlighted in it (Keller, Dec 12), which is what Add it saves as its next version.
      if (r.ask === 'exception') {
        const rule = decisionById(d.exceptionTo)
        const ask = EXCEPTION_ASKS.find((a) => a.id === d.exceptionId)
        if (!rule || !ask) return []
        return [
          {
            id: r.id,
            row: r,
            face: ME.id,
            source: { ...duet(), what: d.tool ? 'noticed this in' : 'noticed this', tool: d.tool },
            title: EXCEPTION_TITLE,
            sides: [
              {
                label: `Your rule${rule.when ? ` · ${rule.when}` : ''}`,
                text: ask.together,
                was: rule.title,
                note: rule.why,
                decision: rule
              }
            ],
            answers: exceptionAnswers(ask.id, d)
          }
        ]
      }

      if (r.ask === 'clash') {
        const other = decisionById(d.clashes)
        const clash = clashOf(d)
        if (!other || !clash) return []
        const notAClash = {
          label: NOT_A_CLASH,
          run: () => {
            dismissClash(clash.id)
            toast(NOT_A_CLASH_DONE)
          }
        }
        const sides: Side[] = [
          {
            label: ['Yours', saidAt(d)].filter(Boolean).join(' · '),
            text: d.title,
            note: d.why,
            decision: d,
            isNew: true
          },
          {
            label: `${other.owner === ME.id ? 'Yours' : `${first(other.owner)}’s`} · decided${other.when ? ` ${dayOf(other.when)}` : ''}`,
            text: other.title,
            note: other.why,
            decision: other
          }
        ]
        const source: Source = {
          ...duet(),
          what: d.tool ? 'caught this in' : 'caught this',
          tool: d.tool
        }

        // Both decisions are yours: the new one replaces the earlier one, or you keep the earlier one.
        if (other.owner === ME.id)
          return [
            {
              id: r.id,
              row: r,
              face: ME.id,
              source,
              title: clashTitle(d, other),
              sides: [
                { ...sides[0], pick: 0, pickLabel: 'Use the new one' },
                { ...sides[1], pick: 1, pickLabel: 'Keep the earlier one' }
              ],
              answers: [
                {
                  label: 'Use the new one',
                  primary: true,
                  icon: 'done',
                  run: () => {
                    settleClash(d.id, 'mine')
                    toast('The new one replaces the earlier one')
                  }
                },
                {
                  label: 'Keep the earlier one',
                  icon: 'no',
                  run: () => {
                    settleClash(d.id, 'theirs')
                    toast('Kept the earlier one')
                  }
                }
              ],
              quiet: notAClash
            }
          ]

        const name = first(other.owner)
        // Someone who left can't read why you kept yours, or talk it over.
        const here = stillHere(other.owner)
        return [
          {
            id: r.id,
            row: r,
            face: other.owner,
            source,
            title: clashTitle(d, other),
            sides: [
              { ...sides[0], pick: 1, pickLabel: 'Keep yours' },
              { ...sides[1], pick: 0, pickLabel: `Go with ${name}’s` }
            ],
            answers: [
              {
                label: `Use ${name}’s`,
                primary: true,
                icon: 'done',
                run: () => {
                  settleClash(d.id, 'theirs')
                  toast(`Took ${name}’s decision`)
                }
              },
              {
                label: 'Use mine',
                icon: 'write',
                input: {
                  placeholder: here ? `Why keep yours? ${name} will see it.` : 'Why keep yours?',
                  save: 'Keep mine',
                  optional: true,
                  run: (why) => {
                    settleClash(d.id, 'mine', why.trim() ? sentence(why) : undefined)
                    toast(here && why.trim() ? `Kept yours. ${name} will see why.` : 'Kept yours')
                  }
                }
              },
              {
                label: 'Create a task',
                icon: 'task',
                run: () => void change(() => clashKnot(d, other), 'Task created for today')
              },
              // Your Duet brings you both into one conversation in Chats, with each decision and why. Talk with,
              // like on the other person's card (Keller, Dec 16).
              ...(canTalkOver(d, other)
                ? [
                    {
                      label: `Talk with ${name}`,
                      icon: 'talk' as const,
                      run: () => void talkOver(d, other)
                    }
                  ]
                : [])
            ],
            quiet: notAClash
          }
        ]
      }

      // A teammate's decision goes against one of yours. It's theirs to settle, so yours are to talk
      // it over, to say you've seen it, or to say it isn't a clash.
      if (r.ask === 'clashed') {
        const mine = decisionById(d.clashes)
        const clash = clashOf(d)
        if (!mine || !clash) return []
        const name = first(d.owner)
        const kept = clash.answer === 'kept_mine'
        return [
          {
            id: r.id,
            row: r,
            face: d.owner,
            source: kept
              ? { face: d.owner, who: name, what: 'kept their decision' }
              : clash.asked
                ? { face: d.owner, who: name, what: 'asked you why' }
                : { ...duet(), what: 'caught this' },
            title: clashTitle(d, mine),
            sides: [
              {
                label: `${name}’s${d.when ? ` · ${dayOf(d.when)}` : ''}`,
                text: d.title,
                note: d.why,
                decision: d,
                isNew: true,
                under:
                  kept && clash.answerNote ? `Why ${name} kept it: ${clash.answerNote}` : undefined
              },
              {
                label: `Yours · decided${mine.when ? ` ${dayOf(mine.when)}` : ''}`,
                text: mine.title,
                note: mine.why,
                decision: mine
              }
            ],
            answers: [
              ...(canTalkOver(d, mine)
                ? [
                    {
                      label: clash.asked ? `Reply to ${name}` : `Talk with ${name}`,
                      primary: true,
                      icon: 'talk' as const,
                      run: () => void talkOver(d, mine)
                    }
                  ]
                : []),
              {
                label: 'Got it',
                primary: !canTalkOver(d, mine),
                icon: 'done',
                run: () => doneWithClash(clash.id)
              }
            ],
            quiet: {
              label: NOT_A_CLASH,
              run: () => {
                dismissClash(clash.id)
                toast(NOT_A_CLASH_DONE)
              }
            }
          }
        ]
      }

      if (r.ask === 'review' && r.item) {
        const item = r.item
        const from = first(item.from)
        const asked: Side = { label: `${from} · ${ago(item.time)}`, text: item.body }
        const touched: Side =
          d.owner === ME.id
            ? { label: 'Your decision it touches', text: d.title, decision: d }
            : {
                label: `${first(d.owner)}’s decision`,
                text: d.title,
                note: d.why,
                decision: d
              }
        // Picking an option saves it as your decision, in the thread of the decision it touches.
        const answers: Answer[] = item.options?.length
          ? item.options.map((o): Answer => ({
              label: o.label,
              icon: 'done',
              run: () => {
                void change(
                  () =>
                    logDecision({
                      projectId: d.project,
                      threadId: d.part || null,
                      title: o.decision,
                      why: sentence(item.summary),
                      state: 'confirmed'
                    }),
                  'Decision saved'
                )
                setInboxDone(item.id, true)
              }
            }))
          : [
              {
                label: 'Looks right',
                primary: true,
                icon: 'done',
                run: () => {
                  setInboxDone(item.id, true)
                  toastUndo('Reviewed', () => setInboxDone(item.id, false))
                }
              },
              // Your chat with them, with the decision beside it, while they're still here.
              ...(stillHere(item.from)
                ? [
                    {
                      label: `Talk with ${from}`,
                      icon: 'talk' as const,
                      run: () => void chatFor(undefined, item.from, d.id)
                    }
                  ]
                : [])
            ]
        const source: Source = {
          face: item.from,
          who: from,
          what: item.source ? `shared their ${sourceName(item.source)}` : 'asked you to review this'
        }
        return [
          {
            id: r.id,
            row: r,
            face: item.from,
            source,
            title: item.summary,
            sides: [asked, touched],
            answers
          }
        ]
      }

      if (r.ask === 'review') {
        return [
          {
            id: r.id,
            row: r,
            face: d.owner,
            source: { face: d.owner, who: first(d.owner), what: 'made a decision you rely on' },
            title: d.title,
            sides: [
              { label: `${first(d.owner)}’s decision`, text: d.title, note: d.why, decision: d }
            ],
            answers: [
              {
                label: 'Open the decision',
                primary: true,
                icon: 'open',
                run: () => openDecision(d.id)
              }
            ]
          }
        ]
      }

      // An open question of yours: deciding it turns the question into your decision.
      const mention = INBOX.find((i) => i.decision === d.id && !i.need && !i.meeting)
      return [
        {
          id: r.id,
          row: r,
          face: ME.id,
          source: mention
            ? {
                face: mention.from,
                who: first(mention.from),
                what: 'is waiting on your open question'
              }
            : {
                face: ME.id,
                who: 'You',
                what: d.tool ? 'left this open in' : 'left this open',
                tool: d.tool
              },
          title: d.title,
          sides: [
            {
              label: d.due ? `Your open question · due ${d.due}` : 'Your open question',
              text: `${threadName(d.part)}, in ${projectName(d.project)}`
            },
            ...(mention
              ? [{ label: `${first(mention.from)} · ${ago(mention.time)}`, text: mention.summary }]
              : [])
          ],
          answers: [
            {
              label: 'Answer',
              primary: true,
              icon: 'write',
              input: {
                placeholder: 'What did you decide?',
                save: 'Save decision',
                run: (text) => decide(d, text)
              }
            }
          ]
        }
      ]
    }

    if (r.kind === 'asked') {
      // A teammate's question no decision of yours covers. Replying opens your conversation with
      // them, where your answer can be saved as a decision. When it touches someone else's decision,
      // that decision shows beside it. When your Duet drafted a reply for you (Draft for me), the
      // draft and the decision it came from show instead, and the draft waits in the chat to send.
      const l = r.line
      const theirs = decisionById(l.touches)
      const from = l.draft ? decisionById(l.draftFrom) : undefined
      const who = first(l.who)
      return [
        {
          id: r.id,
          row: r,
          face: l.who,
          source: {
            face: l.who,
            who,
            what: l.where
              ? `asked your Bobbin in ${l.where.replace(/\s*·\s*DM$/, '')}`
              : 'asked your Bobbin'
          },
          title: l.message ?? sentence(l.text),
          sides: [
            ...(l.draft
              ? [
                  { label: 'Your Bobbin’s draft', text: l.draft },
                  ...(from
                    ? [
                        {
                          label: 'From your decision',
                          text: from.title,
                          note: from.why,
                          decision: from
                        }
                      ]
                    : [])
                ]
              : [
                  {
                    label: 'Your decisions',
                    text: 'None covers this yet.',
                    note: 'You can save your answer as one.'
                  }
                ]),
            ...(theirs
              ? [
                  {
                    label: `${first(theirs.owner)}’s decision`,
                    text: theirs.title,
                    note: theirs.why,
                    decision: theirs
                  }
                ]
              : [])
          ],
          answers: [
            { label: `Reply to ${who}`, primary: true, icon: 'talk', run: () => void replyTo(l) }
          ]
        }
      ]
    }

    if (r.kind === 'invite') {
      const item = r.item
      const m = item.meeting
      const session = SESSIONS.find((s) => s.id === m?.sessionId)
      const when = m
        ? new Intl.DateTimeFormat('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            timeZone: m.timezone
          }).format(new Date(m.startsAt))
        : item.time
      const minutes = m ? Math.round((Date.parse(m.endsAt) - Date.parse(m.startsAt)) / 60000) : 0
      return [
        {
          id: r.id,
          row: r,
          face: item.from,
          source: { face: item.from, who: first(item.from), what: 'invited you' },
          title: session?.title ?? item.summary,
          sides: [
            { label: 'When', text: when, note: minutes ? `${minutes} min` : undefined },
            { label: `${first(item.from)} invited you`, text: m?.agenda ?? item.body }
          ],
          answers: [
            {
              label: 'Accept',
              primary: true,
              icon: 'done',
              run: () => {
                setInviteResponse(item.id, 'accepted')
                toastUndo('Accepted', () => setInviteResponse(item.id, null))
              }
            },
            {
              label: 'Decline',
              icon: 'no',
              run: () => {
                setInviteResponse(item.id, 'declined')
                toastUndo('Declined', () => setInviteResponse(item.id, null))
              }
            }
          ]
        }
      ]
    }

    // Work: due now, or made by Whyspace from a changed decision.
    const t = r.task
    const item = r.item
    const from = decisionById(item?.decision ?? t.decision)
    const tie = () => {
      patchTask(t.id, { status: 'done' })
      if (item) setInboxDone(item.id, true)
      toast('Task done', {
        action: {
          label: 'Undo',
          onClick: () => {
            patchTask(t.id, { status: t.status })
            if (item) setInboxDone(item.id, false)
          }
        }
      })
    }
    const copyPrompt = () => {
      try {
        void navigator.clipboard?.writeText(t.prompt ?? '')
      } catch {
        /* clipboard blocked: the toast still says it */
      }
      toast('Prompt copied')
    }
    return [
      {
        id: r.id,
        row: r,
        face: item?.from || t.owner,
        source:
          item?.author.kind === 'ai'
            ? {
                ...duet(),
                what: item.source
                  ? `made this from ${item.source.replace(/^Your /, 'your ')}`
                  : 'made this for you'
              }
            : item
              ? { face: item.from, who: first(item.from), what: 'asked you for this' }
              : {
                  face: t.owner,
                  who: t.owner === ME.id ? 'Your task' : first(t.owner),
                  what: t.due ? `due ${lower(t.due)}` : 'no due date'
                },
        title: t.title,
        sides: [
          from
            ? {
                label:
                  from.owner === ME.id
                    ? 'From your decision'
                    : `From ${first(from.owner)}’s decision`,
                text: from.title,
                note: from.why
              }
            : {
                label: projectName(r.project),
                text: `${threadName(t.part)} thread`,
                note: t.description
              },
          {
            label: t.due ? `Due ${t.due}` : 'No due date',
            text:
              t.prompt && t.tool
                ? `A ${t.tool} prompt is ready`
                : t.tool
                  ? `In ${t.tool}`
                  : `${threadName(t.part)} thread`
          }
        ],
        answers: [
          { label: 'Mark done', primary: true, icon: 'done', run: tie },
          ...(t.prompt
            ? [
                {
                  label: t.tool ? `Copy ${t.tool} prompt` : 'Copy prompt',
                  icon: 'copy' as const,
                  run: copyPrompt
                }
              ]
            : [])
        ]
      }
    ]
  })
}

// The queue: the stack still to go, and the cards you skipped, which wait outside it until you put them back.
// "2 of 7" counts what you've moved past since the page opened, skipped cards included.
export function useNeedsQueue(items: NeedsItem[]) {
  const isSkipped = useSkipped()
  // Cards you bring back from the skipped list go on top of the stack.
  const [front, setFront] = useState<string[]>([])
  const [seen, setSeen] = useState<string[]>(() => items.map((i) => i.id))
  const added = items.filter((i) => !seen.includes(i.id)).map((i) => i.id)
  if (added.length) setSeen([...seen, ...added])
  const rank = (i: NeedsItem) => (front.includes(i.id) ? front.indexOf(i.id) : front.length)
  const queue = items.filter((i) => !isSkipped(i.row)).sort((a, b) => rank(a) - rank(b))
  const skipped = items.filter((i) => isSkipped(i.row))
  const total = seen.length + added.length
  return {
    queue,
    skipped,
    current: queue[0] as NeedsItem | undefined,
    pos: total - queue.length + 1,
    total,
    // A card for many decisions (From your AI tools) skips each one it holds that isn't skipped yet.
    skip: (item: NeedsItem) => {
      const parts = item.row.kind === 'tools' ? item.row.parts : [item.id]
      skipNeeds(parts.filter((id) => !isSkipped({ id })))
      setFront((f) => f.filter((x) => x !== item.id))
    },
    putBack: (item: NeedsItem) => {
      unskipNeeds(item.row.kind === 'tools' ? item.row.parts : [item.id])
      setFront((f) => [item.id, ...f.filter((x) => x !== item.id)])
    }
  }
}
export type NeedsQueue = ReturnType<typeof useNeedsQueue>
