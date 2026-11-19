import { useState } from 'react'
import type { LogEntry, OverlayAnswer, OverlayItem } from '@/components/app/overlay-stack'
import { talkOver } from '@/app/chats-model'
import { clashKnot, clashKnotTitle, clashTitle, dayOf, names, quoted } from '@/app/needs-model'
import { threadOf } from '@/app/threads'
import { first, useNeedsRows, useTodayRows } from '@/app/today-model'
import {
  answerClash,
  confirmDecision,
  deleteKnot,
  markNotice,
  unconfirmDecision,
  updateDecision
} from '@/lib/data'
import { clockLabel, daysAgo, sentence } from '@/lib/format'
import { markOf } from '@/lib/marks'
import { change, decisionById, stillHere, type Decision } from '@/lib/workspace'
import {
  isHere,
  isOverlayRow,
  logSaved,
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

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
// A reason as a chip: "Cats lose interest fast." -> "Cats lose interest fast".
const chipOf = (why: string) => why.trim().replace(/\.$/, '')
// When a decision was said: the time when that was today, else the day.
const saidOn = (d: Decision) => (daysAgo(d.at) === 0 ? clockLabel(d.at) : dayOf(d.when))
const label = (...parts: string[]) => parts.filter(Boolean).join(' · ')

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

  // Saves an answer. If it doesn't save, the card comes back and a toast says why.
  const answer = (
    r: OverlayRow,
    work: () => Promise<unknown>,
    entry: Omit<SavedEntry, 'id' | 'where'>
  ) => {
    setGone((g) => [...g, r.id])
    const done = save(work)
    void done.then((ok) => {
      if (ok) logSaved({ ...entry, id: r.id, where })
      setGone((g) => g.filter((x) => x !== r.id))
    })
    return done
  }
  // Takes an answer back: the card returns.
  const undo = (r: OverlayRow, work: () => Promise<unknown>) => () => {
    unlogSaved(r.id)
    void save(work)
  }

  const clash = (r: OverlayRow): OverlayItem[] => {
    const d = r.decision
    const other = decisionById(d.clashes)
    const id = d.clashId
    if (!other || !id) return []
    const name = first(other.owner)
    const here = stillHere(other.owner)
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
      ...(here ? [{ label: `Ask ${name} why`, icon: 'talk' as const }] : [])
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
        ask: here
          ? {
              face: other.owner,
              name,
              text: 'This decision has no reason yet.',
              why: other.why,
              when: dayOf(other.when),
              send: () => void talkOver(d, other)
            }
          : undefined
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
      .flatMap((r) => (r.ask === 'clash' ? clash(r) : [guess(r)])),
    log: saved
      .filter((e) => e.where.project === where.project && e.where.part === where.part)
      .map(({ id, mark, title, note }) => ({ id, mark, title, note })),
    more: today.filter((r) => !here.some((h) => h.id === r.id)).length
  }
}
