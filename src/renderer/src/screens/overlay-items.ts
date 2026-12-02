import { useState } from 'react'
import type { LogEntry, OverlayAnswer, OverlayItem } from '@/components/app/overlay-stack'
import { talkOver } from '@/app/chats-model'
import {
  NOT_A_CLASH,
  NOT_A_CLASH_DONE,
  canTalkOver,
  clashKnot,
  clashKnotTitle,
  clashOf,
  clashTitle,
  dayOf,
  names,
  quoted
} from '@/app/needs-model'
import { threadOf } from '@/app/threads'
import { first, useNeedsRows, useTodayRows } from '@/app/today-model'
import {
  answerClash,
  confirmDecision,
  deleteKnot,
  dismissClash,
  markNotice,
  seeClash,
  unconfirmDecision,
  updateDecision
} from '@/lib/data'
import { clockLabel, daysAgo, sentence } from '@/lib/format'
import { markOf, type Mark } from '@/lib/marks'
import { ME, change, decisionById, stillHere, type Decision } from '@/lib/workspace'
import {
  isHere,
  isOverlayRow,
  logSaved,
  showedClash,
  unlogSaved,
  useSaved,
  type OverlayRow,
  type SavedEntry,
  type Where
} from './overlay-model'

// The overlay, one at a time: what needs you in a thread, as the cards Today shows, and the log of what
// you saved there. A clash gets four answers (Keller, Nov 13): use theirs, use mine, create a knot, ask
// them why. A guess asks for its reason: the one it was saved with, in one tap, or another you type.
// Until the Duet runs on its own, the other owner's Duet answers "why" with their decision's own reason.
// Someone who left can't be asked, and can't read why you kept yours.
//
// Whyspace is the one judge of clashes (Nov 23), so a clash shows here once, to each of its two
// people who hasn't seen it yet: the one whose decision clashes settles it, and the one it goes
// against can talk it over or say they've seen it. Either can say it isn't a clash.

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
// A reason as a chip: "Cats lose interest fast." -> "Cats lose interest fast".
const chipOf = (why: string) => why.trim().replace(/\.$/, '')
// When a decision was said: the time when that was today, else the day.
const saidOn = (d: Decision) => (daysAgo(d.at) === 0 ? clockLabel(d.at) : dayOf(d.when))
const label = (...parts: string[]) => parts.filter(Boolean).join(' · ')
// The mark a decision goes back to once its clash is over.
const markAfter = (d: Decision): Mark => (d.confirmedAt ? 'filled' : 'empty')

// One save at a time, in the order you answered, so an Undo lands after what it takes back.
let line: Promise<unknown> = Promise.resolve()
const save = (work: () => Promise<unknown>): Promise<boolean> => {
  const run = line.then(() => change(work))
  line = run
  return run
}

export function useOverlay(where: Where | undefined): {
  items: OverlayItem[]
  log: LogEntry[]
  // How much waits in Today besides what shows here.
  more: number
} {
  const rows = useNeedsRows().filter(isOverlayRow)
  const today = useTodayRows()
  const saved = useSaved()
  // A card you answered leaves at once, while it saves.
  const [gone, setGone] = useState<string[]>([])
  if (!where) return { items: [], log: [], more: today.length }

  const here = rows.filter((r) => isHere(r, where))
  const thread = threadOf(where.project, where.part).name

  // Saves an answer. If it doesn't save, the card comes back and a toast says why. An answer that
  // saves nothing to the thread, like "Not a clash", leaves no line in Saved.
  const answer = (
    r: OverlayRow,
    work: () => Promise<unknown>,
    entry?: Omit<SavedEntry, 'id' | 'where'>
  ) => {
    setGone((g) => [...g, r.id])
    const done = save(work)
    void done.then((ok) => {
      if (ok && entry) logSaved({ ...entry, id: r.id, where })
      setGone((g) => g.filter((x) => x !== r.id))
    })
    return done
  }
  // Takes an answer back: the card returns.
  const undo = (r: OverlayRow, work: () => Promise<unknown>) => () => {
    unlogSaved(r.id)
    void save(work)
  }

  // "Not a clash": a wrong alarm, closed for both people.
  const notAClash = (r: OverlayRow, id: string): NonNullable<OverlayItem['quiet']> => ({
    label: NOT_A_CLASH,
    run: () => answer(r, () => dismissClash(id)),
    flash: () => ({ text: NOT_A_CLASH_DONE, note: r.decision.title })
  })

  const clash = (r: OverlayRow): OverlayItem[] => {
    const d = r.decision
    const other = decisionById(d.clashes)
    const found = clashOf(d)
    if (!other || !found) return []
    const id = found.id
    const shown = () => showedClash(found)

    // Both decisions are yours: the new one replaces the earlier one, or you keep the earlier one.
    if (other.owner === ME.id)
      return [
        {
          id: r.id,
          level: 'alert',
          title: clashTitle(d, other),
          sides: [
            { label: label('New', saidOn(d)), text: d.title },
            { label: label('Earlier', saidOn(other)), text: other.title }
          ],
          answers: [
            {
              label: 'Use the new one',
              primary: true,
              icon: 'done',
              run: () =>
                answer(r, () => answerClash(id, 'kept_mine'), {
                  mark: markAfter(d),
                  title: d.title,
                  note: 'Replaces the earlier one'
                }),
              flash: () => ({ text: 'The new one replaces the earlier one', note: d.title })
            },
            {
              label: 'Keep the earlier one',
              icon: 'no',
              run: () =>
                answer(r, () => answerClash(id, 'took_theirs'), {
                  mark: markOf(other.status),
                  title: other.title,
                  note: 'The earlier one'
                }),
              flash: () => ({ text: 'Kept the earlier one', note: other.title })
            }
          ],
          quiet: notAClash(r, id),
          shown
        }
      ]

    const name = first(other.owner)
    const here = stillHere(other.owner)
    // Your Duet brings you both into one conversation, while you're both in the project.
    const talk = canTalkOver(d, other)
    let knot: string | undefined
    const answers: OverlayAnswer[] = [
      {
        label: `Use ${name}’s`,
        primary: true,
        icon: 'done',
        run: () =>
          answer(r, () => answerClash(id, 'took_theirs'), {
            mark: markOf(other.status),
            title: other.title,
            note: `${name}’s decision`
          }),
        flash: () => ({ text: `Took ${name}’s decision`, note: other.title })
      },
      {
        label: 'Use mine',
        icon: 'write',
        input: {
          placeholder: here ? `Why keep yours? ${name} will see it.` : 'Why keep yours?',
          save: 'Keep mine',
          run: (why) =>
            answer(r, () => answerClash(id, 'kept_mine', sentence(why)), {
              mark: 'triangle',
              title: d.title,
              note: sentence(why)
            })
        },
        flash: (why) => ({ text: 'Kept yours', note: why && sentence(why) })
      },
      {
        label: 'Create a knot',
        icon: 'task',
        run: () =>
          answer(
            r,
            async () => {
              knot = await clashKnot(d, other)
            },
            { mark: 'task', title: clashKnotTitle(other), note: 'A knot, for today' }
          ),
        flash: () => ({
          text: 'Knot created for today',
          note: clashKnotTitle(other),
          undo: undo(r, async () => {
            if (knot) await deleteKnot(knot)
          })
        })
      },
      ...(talk ? [{ label: `Ask ${name} why`, icon: 'talk' as const }] : [])
    ]
    return [
      {
        id: r.id,
        level: 'alert',
        title: clashTitle(d, other),
        sides: [
          { label: label('Yours', saidOn(d)), text: d.title },
          { label: label(`${name}’s`, saidOn(other)), text: other.title }
        ],
        answers,
        ask: talk
          ? {
              face: other.owner,
              name,
              text: 'This decision has no reason yet.',
              why: other.why,
              when: dayOf(other.when),
              send: () => void talkOver(d, other)
            }
          : undefined,
        quiet: notAClash(r, id),
        shown
      }
    ]
  }

  // A teammate's decision goes against one of yours. It's theirs to settle, so yours are to talk it
  // over, to say you've seen it, or to say it isn't a clash.
  const clashed = (r: OverlayRow): OverlayItem[] => {
    const d = r.decision
    const mine = decisionById(d.clashes)
    const found = clashOf(d)
    if (!mine || !found) return []
    const name = first(d.owner)
    const kept = found.answer === 'kept_mine'
    return [
      {
        id: r.id,
        level: 'alert',
        title: clashTitle(d, mine),
        sides: [
          {
            label: label(`${name}’s`, saidOn(d)),
            text: d.title,
            note: kept && found.answerNote ? `Why ${name} kept it: ${found.answerNote}` : undefined
          },
          { label: label('Yours', saidOn(mine)), text: mine.title }
        ],
        answers: [
          ...(canTalkOver(d, mine)
            ? [
                {
                  label: found.asked ? `Reply to ${name}` : `Talk with ${name}`,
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
            run: () => answer(r, () => seeClash(found.id, true))
          }
        ],
        quiet: notAClash(r, found.id),
        shown: () => showedClash(found)
      }
    ]
  }

  const guess = (r: OverlayRow): OverlayItem => {
    const d = r.decision
    // Teammates who asked your Duet something this guess answers: confirming it tells them.
    const waiting = r.waiting ?? []
    const who = names(waiting.map((l) => l.who))
    const asked = waiting[0]
    // A notice that asked you to confirm it is done with it, as on Today.
    const notice = r.item
    const confirm = (why?: string) =>
      answer(
        r,
        async () => {
          await confirmDecision(d.id, why)
          if (notice) await markNotice(notice.id, { done_at: new Date().toISOString() })
        },
        { mark: 'filled', title: d.title, note: why ?? d.why }
      )
    // Taking it back makes it a guess again, with the reason it had. Not once a teammate was told.
    const note = (typed?: string) => ({
      text: who ? `Saved and told ${who}` : `Saved to ${thread}`,
      note: typed ? sentence(typed) : d.why,
      undo: who
        ? undefined
        : undo(r, async () => {
            await unconfirmDecision(d.id)
            if (typed) await updateDecision(d.id, { why: d.why ?? null })
            if (notice) await markNotice(notice.id, { done_at: null })
          })
    })
    const write = {
      placeholder: 'Why?',
      save: 'Save',
      run: (why: string) => confirm(sentence(why))
    }
    return {
      id: r.id,
      level: 'ask',
      title: `Why ${lowerFirst(d.title)}?`,
      sides: [
        {
          label: label('You said', saidOn(d)),
          text: d.title,
          note: d.why ? undefined : 'No reason yet.'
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
      answers: d.why
        ? [
            {
              label: chipOf(d.why),
              primary: true,
              icon: 'done',
              run: () => confirm(),
              flash: () => note()
            },
            { label: 'Other reason', icon: 'write', input: write, flash: note }
          ]
        : [{ label: 'Add a reason', primary: true, icon: 'write', input: write, flash: note }]
    }
  }

  return {
    items: here
      .filter((r) => !gone.includes(r.id))
      .flatMap((r) =>
        r.ask === 'clash' ? clash(r) : r.ask === 'clashed' ? clashed(r) : [guess(r)]
      ),
    log: saved
      .filter((e) => e.where.project === where.project && e.where.part === where.part)
      .map(({ id, mark, title, note }) => ({ id, mark, title, note })),
    more: today.filter((r) => !here.some((h) => h.id === r.id)).length
  }
}
