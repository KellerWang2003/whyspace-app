import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  CLASHES,
  INBOX,
  ME,
  SESSIONS,
  change,
  previewRows,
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
  confirmDecision as saveConfirm,
  logDecision,
  seeClash,
  updateDecision
} from '@/lib/data'
import { sentence, toDay } from '@/lib/format'
import { useStore } from '@/lib/store'
import { chatFor, replyTo, talkOver } from './chats-model'
import { first, type Row } from './today-model'
import { skipNeeds, unskipNeeds, useSkipped } from './needs-skip'
import { TOOLS_PREVIEW, openToolsPanel, type ToolSession } from './tools-model'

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
}
// What the answer does, for its icon: finish it, talk it over, write your own, say no, copy, open,
// make a knot, open the panel beside the page.
export type AnswerIcon = 'done' | 'talk' | 'write' | 'no' | 'copy' | 'open' | 'task' | 'panel'
export type Answer = {
  label: string
  primary?: boolean
  icon?: AnswerIcon
  run?: () => void
  // Answers you write yourself: a changed guess, an open question decided.
  input?: { placeholder: string; save: string; run: (text: string) => void }
}
// Where the item comes from: who raised it and how ("Your Duet" "caught this in", tool "Claude").
export type Source = { face: string; agent?: boolean; who: string; what: string; tool?: string }
// Each card names its kind in a small label on top (Keller, Nov 13). Only a possible misalignment is in color.
export type CardKind =
  'misalign' | 'open' | 'question' | 'review' | 'asked' | 'invite' | 'task' | 'confirm'
export const CARD_KIND_LABEL: Record<CardKind, string> = {
  misalign: 'Possible misalignment',
  open: 'Open decision',
  question: 'Open question',
  review: 'To review',
  asked: 'Question for you',
  invite: 'Meeting invite',
  task: 'Knot',
  confirm: 'To confirm'
}
export const kindOfRow = (r: Row): CardKind =>
  r.kind === 'decide'
    ? (
        {
          clash: 'misalign',
          clashed: 'misalign',
          confirm: 'confirm',
          answer: 'question',
          review: 'review'
        } as const
      )[r.ask]
    : r.kind === 'do'
      ? 'task'
      : r.kind === 'tools'
        ? 'confirm'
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
  who: 'Your Duet'
})

// A clash, in the same words wherever it shows: the one sentence Whyspace wrote for why the two
// clash (a clash a member raised by hand has theirs), and the answers Keller set on Nov 13: use
// theirs, use mine, create a knot, ask them why. Since Nov 23 Whyspace is the one judge of clashes,
// so either of the two people can also say it isn't one ("Not a clash").
// `d` is the decision that clashes and `other` the confirmed one it goes against, whoever's reading.
export const clashOf = (d: Decision): Clash | undefined =>
  CLASHES.find((c) => c.open && c.id === d.clashId) ??
  CLASHES.find((c) => c.open && c.decision === d.id)
export const clashTitle = (d: Decision, other: Decision) =>
  clashOf(d)?.note ||
  (d.owner !== ME.id
    ? `${first(d.owner)}’s decision clashes with yours.`
    : other.owner === ME.id
      ? 'Your decision clashes with one you confirmed.'
      : `Your decision clashes with ${first(other.owner)}’s.`)
// Whether the two people can still talk it over in a chat: both are in the project.
export const canTalkOver = (d: Decision, other: Decision) =>
  d.owner !== other.owner &&
  inProjectNow(d.project, d.owner) &&
  inProjectNow(d.project, other.owner)
export const NOT_A_CLASH = 'Not a clash'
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
    confirmDecision,
    confirmDecisions,
    unconfirmDecisions,
    openDecision,
    patchTask,
    setInboxDone,
    setInviteResponse,
    settleClash,
    dismissClash,
    doneWithClash
  } = useStore()
  const confirm = (d: Decision, item?: InboxItem) => {
    confirmDecision(d.id)
    if (item) setInboxDone(item.id, true)
  }
  // Saves new words for a decision of yours and confirms it.
  const decide = (d: Decision, text: string, done: string, item?: InboxItem) => {
    const title = upper(text.trim())
    // Shown at once; the save follows (Keller, Nov 21: optimistic UX).
    void change(
      async () => {
        await updateDecision(d.id, { title })
        await saveConfirm(d.id)
      },
      done,
      {
        preview: previewRows('decisions', (ds) =>
          ds.map((x) => (x.id === d.id ? { ...x, title, state: 'confirmed' as const } : x))
        ),
        failed: 'Your decision didn’t save. Try again.'
      }
    )
    if (item) setInboxDone(item.id, true)
  }

  return rows.flatMap((r): NeedsItem[] => {
    // From your AI tools: up to three decisions show on the card, and Confirm all finishes them there.
    // More than that, and Review all opens the panel that lists them all.
    if (r.kind === 'tools') {
      const ids = r.sessions.flatMap((s) => s.decisions.map((d) => d.id))
      const n = ids.length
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
                    label: n > 1 ? `Confirm all ${n}` : 'Confirm',
                    primary: true,
                    icon: 'done',
                    run: () => {
                      confirmDecisions(ids)
                      toast(n > 1 ? `${n} decisions confirmed` : 'Decision confirmed', {
                        action: { label: 'Undo', onClick: () => unconfirmDecisions(ids) }
                      })
                    }
                  }
                ]
        }
      ]
    }

    if (r.kind === 'decide') {
      const d = r.decision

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
            status: 'flag'
          },
          {
            label: `${other.owner === ME.id ? 'Yours' : `${first(other.owner)}’s`} · confirmed${other.when ? ` ${dayOf(other.when)}` : ''}`,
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
              sides,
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
            sides,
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
                  run: (why) => {
                    settleClash(d.id, 'mine', sentence(why))
                    toast(here ? `Kept yours. ${name} will see why.` : 'Kept yours')
                  }
                }
              },
              {
                label: 'Create a knot',
                icon: 'task',
                run: () => void change(() => clashKnot(d, other), 'Knot created for today')
              },
              // Your Duet brings you both into one conversation in Chats, with each decision and why.
              ...(canTalkOver(d, other)
                ? [
                    {
                      label: `Ask ${name} why`,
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
                status: 'flag',
                under:
                  kept && clash.answerNote ? `Why ${name} kept it: ${clash.answerNote}` : undefined
              },
              {
                label: `Yours · confirmed${mine.when ? ` ${dayOf(mine.when)}` : ''}`,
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

      if (r.ask === 'confirm') {
        const waiting = r.waiting ?? []
        const who = names(waiting.map((l) => l.who))
        const asked = waiting[0]
        const yes = who ? `Confirm and tell ${who}` : 'Confirm'
        const told = who ? `Confirmed and told ${who}` : 'Decision confirmed'
        return [
          {
            id: r.id,
            row: r,
            face: ME.id,
            agent: !!d.tool,
            source: {
              ...duet(),
              what: d.tool ? 'saved this guess from' : 'saved this guess',
              tool: d.tool
            },
            title: who
              ? `Your guess answers ${who} once you confirm it.`
              : 'Is this what you decided?',
            sides: [
              {
                label: ['You said', saidAt(d)].filter(Boolean).join(' · '),
                text: d.snippet ? quoted(d.snippet) : d.title,
                note: d.why ?? 'No reason yet.',
                decision: d
              },
              ...(asked
                ? [
                    {
                      label: `${who} ${waiting.length > 1 ? 'are' : 'is'} waiting · ${asked.day === 'yesterday' ? 'yesterday ' : ''}${asked.when}`,
                      text: quoted(asked.message ?? sentence(asked.text))
                    }
                  ]
                : [])
            ],
            answers: [
              {
                label: yes,
                primary: true,
                icon: 'done',
                run: () => {
                  confirm(d, r.item)
                  toast(told)
                }
              },
              {
                label: 'Change',
                icon: 'write',
                input: {
                  placeholder: 'What did you decide?',
                  save: who ? `Save and tell ${who}` : 'Save',
                  run: (text) =>
                    decide(d, text, who ? `Saved and told ${who}` : 'Decision saved', r.item)
                }
              }
            ]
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
                label: `${first(d.owner)}’s ${d.status === 'inf' ? 'guess' : 'decision'}`,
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
                  toast('Reviewed')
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
              label: 'Decide',
              primary: true,
              icon: 'write',
              input: {
                placeholder: 'What did you decide?',
                save: 'Save decision',
                run: (text) => decide(d, text, 'Decision saved')
              }
            }
          ]
        }
      ]
    }

    if (r.kind === 'asked') {
      // A teammate's question no decision of yours covers. Replying opens your conversation with
      // them, where your answer can be saved as a decision. When it touches someone else's decision,
      // that decision shows beside it.
      const l = r.line
      const theirs = decisionById(l.touches)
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
              ? `asked your Duet in ${l.where.replace(/\s*·\s*DM$/, '')}`
              : 'asked your Duet'
          },
          title: l.message ?? sentence(l.text),
          sides: [
            {
              label: 'Your decisions',
              text: 'None covers this yet.',
              note: 'You can save your answer as one.'
            },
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
                toast('Accepted')
              }
            },
            {
              label: 'Decline',
              icon: 'no',
              run: () => {
                setInviteResponse(item.id, 'declined')
                toast('Declined')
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
      toast('Knot tied', {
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
                  who: t.owner === ME.id ? 'Your knot' : first(t.owner),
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
          { label: 'Tie it', primary: true, icon: 'done', run: tie },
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
