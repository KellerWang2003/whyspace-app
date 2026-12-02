import {
  CLASHES,
  DECISIONS,
  INBOX,
  ME,
  MY_PROJECTS,
  PEOPLE,
  WEEK_SUMMARY,
  decisionById,
  needsYou,
  type Decision,
  type InboxItem,
  type Project,
  type Task
} from '@/lib/workspace'
import { markOf } from '@/lib/marks'
import { useStore } from '@/lib/store'
import { useStatusOf } from '@/lib/work'
import { todayNumber } from '@/lib/days'
import { daysAgo } from '@/lib/format'
import type { DuetLine, Sure } from './duet'
import { useDuetActivity } from './duet-state'
import { dueDay, useAllTasks } from './work'
import { useToConfirm, type ToolSession } from './tools-model'

// Today's lists, from the same rules the rest of the app uses. Needs you is one queue across every
// project: the decisions waiting on you, questions teammates asked your Duet, invitations, and the
// work due now. Clashes come first, then whoever is waiting. On Today, the decisions your AI tools
// logged that only need your yes wait together in one card (useTodayStack). The rail badge is the
// stack's length.

export type Row =
  // waiting: teammates' questions this guess of yours answers. Confirming it answers them too, so they wait here instead of in rows of their own.
  // clash: a decision of yours that goes against a confirmed one. clashed: a teammate's decision that goes against one of yours (`decision` is theirs).
  | {
      kind: 'decide'
      id: string
      project: string
      decision: Decision
      ask: 'confirm' | 'review' | 'answer' | 'clash' | 'clashed'
      item?: InboxItem
      waiting?: DuetLine[]
    }
  | { kind: 'asked'; id: string; project: string; line: DuetLine }
  | { kind: 'invite'; id: string; project: string; item: InboxItem }
  | { kind: 'do'; id: string; project: string; task: Task; item?: InboxItem }
  // From your AI tools: every decision your AI tools logged that only needs your yes, by session.
  // parts: the cards it stands for, one a decision, so Skip and Put back act on each of them.
  | { kind: 'tools'; id: string; project: string; sessions: ToolSession[]; parts: string[] }

export type Day = 'today' | 'yesterday' | 'earlier'
// `sure`: how sure your Duet was, on what it did for you.
export type Line = {
  id: string
  day: Day
  when: string
  at: string
  who?: string
  agent?: boolean
  text: string
  decision?: string
  item?: InboxItem
  task?: Task
  sure?: Sure
}

const dayOfAt = (at: string): Day => {
  const ago = daysAgo(at)
  return ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : 'earlier'
}

export const useInboxDone = () => {
  const { inboxState } = useStore()
  const tasks = useAllTasks()
  return (item: InboxItem) =>
    (inboxState[item.id]?.done ?? item.done) ||
    tasks.find((t) => t.id === item.task)?.status === 'done'
}

// A teammate's question to your Duet, or a guess of yours someone is waiting on.
const waitedOn = (r: Row) => r.kind === 'asked' || (r.kind === 'decide' && !!r.waiting?.length)

// Everything that needs you, in order. Today's stack holds the first few (useTodayStack); the
// overlay shows the ones in the thread it saves to.
export function useNeedsRows(): Row[] {
  const { confirmed, inboxState, current, clashes, closedClashes } = useStore()
  const { asked } = useDuetActivity()
  const tasks = useAllTasks()
  const statusOf = useStatusOf()
  const isDone = useInboxDone()
  if (!current) return []
  const today = todayNumber()
  const rows: Row[] = []
  for (const p of MY_PROJECTS) {
    const items = INBOX.filter((i) => i.project === p.id && !isDone(i))
    for (const n of needsYou(p.id, tasks, confirmed)) {
      if (n.kind === 'decide') {
        // A decision from precedent stands on a confirmed one; it waits on nobody. Nor does a settled clash,
        // one you just closed, or one you turned into a knot ("Create a knot"): it waits in that knot until it's tied.
        if (statusOf(n.decision) === 'prec' || clashes[n.decision.id]) continue
        if (n.decision.clashId && closedClashes[n.decision.clashId]) continue
        // A knot the decision had before the clash was found isn't that knot.
        const found = CLASHES.find((c) => c.id === n.decision.clashId)?.at
        if (
          n.ask === 'clash' &&
          tasks.some(
            (t) =>
              t.decision === n.decision.id &&
              t.createdBy === ME.id &&
              t.status !== 'done' &&
              !!found &&
              !!t.createdAt &&
              Date.parse(t.createdAt) >= Date.parse(found)
          )
        )
          continue
        const item = items.find((i) => i.need === 'decide' && i.decision === n.decision.id)
        // A decision whose notice you've finished is done with, unless a clash was found since.
        if (
          !item &&
          n.ask !== 'clash' &&
          n.ask !== 'clashed' &&
          INBOX.some((i) => i.need === 'decide' && i.decision === n.decision.id && isDone(i))
        )
          continue
        rows.push({
          kind: 'decide',
          id: `d-${n.id}`,
          project: p.id,
          decision: n.decision,
          ask: n.ask,
          item
        })
      } else {
        // Work shows here when it's due now, or when Whyspace made it from a changed decision.
        const item = items.find((i) => i.need === 'do' && i.task === n.task.id)
        if (!item && dueDay(n.task) > today) continue
        rows.push({ kind: 'do', id: `t-${n.id}`, project: p.id, task: n.task, item })
      }
    }
    for (const i of items)
      if (i.meeting && !inboxState[i.id]?.response)
        rows.push({ kind: 'invite', id: `i-${i.id}`, project: p.id, item: i })
  }
  for (const l of asked) {
    // A question a guess of yours answers waits inside that guess: one answer settles both.
    const guess = rows.find(
      (r): r is Extract<Row, { kind: 'decide' }> =>
        r.kind === 'decide' && r.ask === 'confirm' && r.decision.id === l.decision
    )
    if (guess) guess.waiting = [...(guess.waiting ?? []), l]
    else rows.push({ kind: 'asked', id: `q-${l.id}`, project: l.project, line: l })
  }
  // Clashes, then whoever is waiting on you, then work due today, decisions, invitations, and the rest of the work.
  const order = (r: Row) =>
    r.kind === 'decide' && markOf(statusOf(r.decision)) === 'triangle'
      ? 0
      : waitedOn(r)
        ? 1
        : r.kind === 'do' && dueDay(r.task) <= today
          ? 2
          : r.kind === 'decide'
            ? 3
            : r.kind === 'invite'
              ? 4
              : 5
  return rows.sort(
    (a, b) =>
      order(a) - order(b) ||
      (a.kind === 'do' && b.kind === 'do' ? dueDay(a.task) - dueDay(b.task) : 0)
  )
}

// The stack holds a few, not the whole backlog: the first ones when Today first opens, plus anything
// that arrives later (work made from a changed decision). Answering one doesn't pull the next from the backlog.
type Held = Map<string, { all: Set<string>; top: Set<string> }>
const hold = (held: Held, workspace: string, sorted: Row[]): Row[] => {
  let h = held.get(workspace)
  if (!h)
    held.set(
      workspace,
      (h = {
        all: new Set(sorted.map((r) => r.id)),
        top: new Set(sorted.slice(0, NEEDS_CAP).map((r) => r.id))
      })
    )
  const k = h
  return sorted.filter((r) => k.top.has(r.id) || !k.all.has(r.id))
}

// What needs you, one card a thing: the thread page keeps the ones in its thread, and your Duet
// counts the decisions in it.
export function useTodayRows(): Row[] {
  const { current } = useStore()
  const sorted = useNeedsRows()
  if (!current) return []
  return hold(HELD, current.id, sorted)
}

// Today's stack, which the rail badge counts: the same, except that the decisions your AI tools
// logged that only need your yes wait together in one card, "From your AI tools", right after the
// clashes and whoever is waiting on you. That card is always in the stack while it holds something,
// whatever else is held back.
export const TOOLS_CARD = 'c-tools'
export function useTodayStack(): Row[] {
  const { current } = useStore()
  const sorted = useNeedsRows()
  const sessions = useToConfirm()
  if (!current) return []
  const inCard = sessions.flatMap((s) => s.decisions.map((d) => d.id))
  const rows = hold(
    STACK_HELD,
    current.id,
    sorted.filter((r) => !(r.kind === 'decide' && inCard.includes(r.decision.id)))
  )
  if (!inCard.length) return rows
  const tools: Row = {
    kind: 'tools',
    id: TOOLS_CARD,
    project: sessions[0].decisions[0].project,
    sessions,
    parts: inCard.map((id) => `d-${id}`)
  }
  // Clashes come first in the order, so the card goes after the first row that isn't one of
  // those or waited on.
  const at = rows.findIndex(
    (r) => !waitedOn(r) && !(r.kind === 'decide' && (r.ask === 'clash' || r.ask === 'clashed'))
  )
  return at < 0 ? [...rows, tools] : [...rows.slice(0, at), tools, ...rows.slice(at)]
}

// How many cards the Needs you stack holds, besides From your AI tools.
export const NEEDS_CAP = 4
const HELD: Held = new Map()
const STACK_HELD: Held = new Map()

export type Recap = { project: Project; summary: string; items: InboxItem[]; unread: number }

// One line per project: the week in a sentence, then the stream of updates behind it.
export function useRecap(): Recap[] {
  const { inboxState } = useStore()
  const isDone = useInboxDone()
  return MY_PROJECTS.map((project) => {
    const items = INBOX.filter((i) => i.project === project.id && !i.need && !isDone(i))
    const unread = items.filter((i) => !(inboxState[i.id]?.read ?? !i.unread)).length
    const summary =
      WEEK_SUMMARY[project.id]?.match(/^.*?[.!?](\s|$)/)?.[0].trim() ??
      WEEK_SUMMARY[project.id] ??
      'Nothing new this week.'
    return { project, summary, items, unread }
  })
}

const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h23'
})
const whenOf = (at: string) =>
  dayOfAt(at) === 'today'
    ? clock.format(new Date(at))
    : dayOfAt(at) === 'yesterday'
      ? 'Yesterday'
      : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(at))
const JUST_NOW = () => new Date().toISOString()

// Handled: what you did and what your Duet did for you. Today and yesterday open; earlier folds.
export function useHandledLines(): Line[] {
  const { confirmed, inboxState, current, clashes, taskPatches } = useStore()
  const { handled } = useDuetActivity()
  const tasks = useAllTasks()
  const isDone = useInboxDone()
  if (!current) return []
  const lines: Line[] = []
  // Confirmed in this visit and still saving.
  for (const id of Object.keys(confirmed)) {
    const d = decisionById(id)
    if (d && d.status !== 'conf' && d.status !== 'chg')
      lines.push({
        id: `c-${d.id}`,
        day: 'today',
        when: 'Just now',
        at: JUST_NOW(),
        who: ME.id,
        text: `You confirmed ${lower(d.title)}`,
        decision: d.id
      })
  }
  for (const [id, c] of Object.entries(clashes)) {
    const d = DECISIONS.find((x) => x.id === id)
    const other = decisionById(d?.clashes)
    if (d && other)
      lines.push({
        id: `x-${id}`,
        day: 'today',
        when: 'Just now',
        at: JUST_NOW(),
        who: ME.id,
        // When both are yours, taking "theirs" keeps the earlier one.
        text:
          c.choice !== 'theirs'
            ? `You kept ${lower(d.title)}`
            : other.owner === ME.id
              ? `You kept ${lower(other.title)}`
              : `You took ${first(other.owner)}’s decision: ${lower(other.title)}`,
        decision: c.choice === 'theirs' ? other.id : d.id
      })
  }
  // Decisions you confirmed, when you confirmed them.
  for (const p of MY_PROJECTS) {
    for (const d of DECISIONS.filter((d) => d.project === p.id))
      if ((d.status === 'conf' || d.status === 'chg') && d.confirmedBy === ME.id) {
        const at = d.confirmedAt ?? d.at
        lines.push({
          id: `k-${d.id}`,
          day: dayOfAt(at),
          when: whenOf(at),
          at,
          who: ME.id,
          text: `You confirmed ${lower(d.title)}`,
          decision: d.id
        })
      }
  }
  for (const i of INBOX)
    if (isDone(i)) {
      const task = tasks.find((t) => t.id === i.task)
      const now = inboxState[i.id]?.done
      lines.push({
        id: `i-${i.id}`,
        day: now ? 'today' : dayOfAt(i.at),
        when: now ? 'Just now' : whenOf(i.at),
        at: now ? JUST_NOW() : i.at,
        who: i.from || undefined,
        text: task ? `You tied “${task.title}”` : i.summary,
        item: i,
        task
      })
    }
  // A knot of yours you tied here, when no update on Today was about it.
  for (const t of tasks)
    if (
      taskPatches[t.id]?.status === 'done' &&
      t.owner === ME.id &&
      !INBOX.some((i) => i.task === t.id && isDone(i))
    ) {
      lines.push({
        id: `t-${t.id}`,
        day: 'today',
        when: 'Just now',
        at: JUST_NOW(),
        who: ME.id,
        text: `You tied “${t.title}”`,
        task: t
      })
    }
  for (const [id, state] of Object.entries(inboxState)) {
    const i = INBOX.find((x) => x.id === id)
    if (i && state.response)
      lines.push({
        id: `r-${id}`,
        day: 'today',
        when: 'Just now',
        at: JUST_NOW(),
        who: ME.id,
        text: `You ${state.response} ${lower(i.summary)}`,
        item: i
      })
  }
  for (const h of handled) {
    lines.push({
      id: `u-${h.id}`,
      day: h.day,
      when: h.day === 'today' ? h.when : whenOf(h.at),
      at: h.at,
      who: ME.id,
      agent: !h.byYou,
      decision: h.decision,
      text: `${h.byYou ? 'You' : 'Your Duet'} ${h.text}`,
      sure: h.sure
    })
  }
  return lines.sort((a, b) => b.at.localeCompare(a.at))
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
// A first name. Someone the app doesn't know (a profile that was deleted) is "Someone".
export const first = (id: string) => PEOPLE[id]?.name.split(' ')[0] ?? 'Someone'
