import { useEffect, useSyncExternalStore } from 'react'
import {
  DECISIONS,
  INVITES,
  ME,
  MEMBERS,
  MY_PROJECTS,
  THREADS,
  WORKSPACE,
  isLoaded
} from '@/lib/workspace'
import { demoRound, demoStory } from '@/lib/demo'
import { practicing } from '@/lib/practice'

// What Whyspace teaches, and when (Keller, Dec 6, the plan: https://claude.ai/artifact/6DNSDn8xtk4TmkTvya2RYZ). One
// thing at a time, right when someone does what it's about: Start here at the bottom right of a project's Home for
// the first steps (app/start-here.tsx), empty states that say what goes there, one-time hint cards
// (app/onboarding-hint.tsx), made-up projects with a tip beside them the first time the Projects overview opens
// (app/overview-examples.tsx) and a toast for your first decision. There's no tour at sign-up: your first project starts
// a short walkthrough on its Home (below).
// Every tip shows once, one at a time, and never for something you've already done. What you've seen is kept on this
// computer, per person: the plan keeps it with your account, which waits for a change to the database. Reset
// onboarding in the Debug tab opens a practice account (lib/practice.ts), new and empty, where it all starts over and
// nothing is saved. An older reset left `since` behind, and only what was done after it counts.

/** The one-time tips. `connect` is the Connect your AI tools pop-up your first project opens
 * (components/app/connect-tools-dialog.tsx). */
export type Tip =
  'decisions' | 'first-decision' | 'pin' | 'swipe-1' | 'swipe-2' | 'overview' | 'connect' | 'tour'

/** What was already there when onboarding was reset. */
type Since = {
  at: number
  threads: string[]
  people: string[]
  invites: string[]
  decisions: string[]
}
type State = {
  seen: Tip[]
  /** Start here: closed with its X, or done once every step was. */
  start?: 'closed' | 'done'
  /** Invite your team, skipped by someone working alone. */
  skipped?: boolean
  /** Connect your AI tools was pressed (since the reset, after one). */
  pressed?: boolean
  since?: Since
  /** The walkthrough your first project starts, while it's on: which project, and which of its cards shows. */
  tour?: { project: string; step: number }
}

const KEY = 'whyspace.onboarding'
let cache: { id: string; round: number; state: State | null } | null = null
let version = 0
const watchers = new Set<() => void>()
const bump = (): void => {
  version += 1
  watchers.forEach((w) => w())
}
const subscribe = (w: () => void): (() => void) => {
  watchers.add(w)
  return () => {
    watchers.delete(w)
  }
}
/** Draws again whatever reads onboarding when it changes. */
export const useOnboarding = (): number => useSyncExternalStore(subscribe, () => version)

// The practice account keeps its own, in its window, so your real onboarding is as you left it (lib/practice.ts).
const kept = (): Storage => (practicing() ? sessionStorage : localStorage)
const keyOf = (id: string): string => `${KEY}${practicing() ? '.practice' : ''}.${id}`

function read(id: string): State | null {
  try {
    const v = JSON.parse(kept().getItem(keyOf(id)) ?? 'null')
    return v && Array.isArray(v.seen) ? (v as State) : null
  } catch {
    return null
  }
}
function stateOf(): State | null {
  if (!ME.id) return null
  // The demo account forgets its onboarding each time it signs in (lib/demo.ts).
  if (cache?.id !== ME.id || cache.round !== demoRound())
    cache = { id: ME.id, round: demoRound(), state: read(ME.id) }
  return cache.state
}
function write(next: State): void {
  if (!ME.id) return
  cache = { id: ME.id, round: demoRound(), state: next }
  try {
    kept().setItem(keyOf(ME.id), JSON.stringify(next))
  } catch {
    // Storage blocked: it holds until the page reloads.
  }
  bump()
}
function update(change: (s: State) => State): void {
  const s = stateOf()
  if (s) write(change(s))
}

const liveThreads = () =>
  MY_PROJECTS.filter((p) => !p.archived).flatMap((p) =>
    (THREADS[p.id] ?? []).filter((t) => !t.archived)
  )
const others = () => MEMBERS.filter((id) => id !== ME.id)
const mine = () => DECISIONS.filter((d) => d.owner === ME.id)

/** Starts your onboarding the first time Whyspace has loaded for you. Someone with decisions of their own already had
 * their first one. */
export function startOnboarding(): void {
  if (!ME.id || !WORKSPACE.id || !isLoaded() || stateOf()) return
  write({ seen: mine().length ? ['first-decision'] : [] })
}

/** Whether the demo account is in its story's workspace, where no tip, walkthrough or Start here shows (Keller,
 * Dec 16): it went through onboarding in the workspace it made first (lib/demo.ts). */
const inDemoStory = (): boolean => !!WORKSPACE.id && WORKSPACE.id === demoStory()

/** Whether you've seen the tip. Until Whyspace has loaded for you, every tip counts as seen, so none flashes up. */
export const hasSeen = (tip: Tip): boolean =>
  inDemoStory() || (stateOf()?.seen.includes(tip) ?? true)

/** Whether you've seen the tip, for what changes with it. It draws again only when that does. */
export const useSeen = (tip: Tip): boolean => useSyncExternalStore(subscribe, () => hasSeen(tip))

export function markSeen(tip: Tip): void {
  if (hasSeen(tip)) return
  update((s) => ({ ...s, seen: [...s.seen, tip] }))
}

// One tip at a time (the plan's first rule): every tip that's due asks for a turn, the one that matters most shows,
// and the next shows once it's gone.
const asking = new Map<Tip, number>()
/** Whether the tip shows now: it's due (`want`), you haven't seen it, and no tip that ranks higher is showing. */
export function useTipTurn(tip: Tip, want: boolean, rank: number): boolean {
  useOnboarding()
  const due = want && !hasSeen(tip)
  useEffect(() => {
    if (!due) return
    asking.set(tip, rank)
    bump()
    return () => {
      asking.delete(tip)
      bump()
    }
  }, [due, tip, rank])
  if (!due || !asking.has(tip)) return false
  let best: Tip | null = null
  for (const [t, r] of asking) if (!hasSeen(t) && (best === null || r > asking.get(best)!)) best = t
  return best === tip
}
/** How much each tip matters when two are due: your first project's walkthrough first, then the overview's first
 * visit, the swipe tips, the decisions hint and pinning. The Connect pop-up waits for no turn: the walkthrough opens it
 * as it ends. */
export const RANK: Record<Tip, number> = {
  tour: 120,
  connect: 0,
  overview: 100,
  'swipe-2': 90,
  'swipe-1': 80,
  decisions: 60,
  pin: 50,
  'first-decision': 0
}

// ---- Your first project's walkthrough ---------------------------------------------------------------------------------

// Creating your first project starts a short walkthrough on its Home right away (Keller, Dec 9): where its artifacts
// and decisions live, its threads (example ones in the nav), and its tasks, one card at a time, each with a small loop
// of how it behaves, since nobody reads (app/project-tour.tsx). Every card has only Next: nothing has to be done there.
// The last Next, or putting a card away, ends it and opens Connect your AI tools; Start here waits until it's over.
// It replaces the decisions hint for whoever sees it. The practice account (Debug › Reset onboarding) shows it again.

/** The walkthrough's cards, in order (Keller, Dec 10): Tasks, then Artifacts and Decisions, then Threads. */
export const TOUR = ['tasks', 'library', 'threads'] as const
export type TourCard = (typeof TOUR)[number]
export const TOUR_STEPS = TOUR.length

/** Whether creating a project now starts the walkthrough: it's your first, and you haven't seen it. */
export const tourDue = (first: boolean): boolean => first && !hasSeen('tour')

export function startTour(project: string): void {
  update((s) => ({
    ...s,
    tour: { project, step: 0 },
    seen: s.seen.includes('decisions') ? s.seen : [...s.seen, 'decisions']
  }))
}

/** The card the walkthrough shows on this project, or null when it isn't on here. */
export function tourStep(project: string): number | null {
  const s = stateOf()
  if (inDemoStory()) return null
  return s?.tour?.project === project && !s.seen.includes('tour') ? s.tour.step : null
}

/** Whether the walkthrough is on, anywhere. */
export const touring = (): boolean => {
  const s = stateOf()
  return !inDemoStory() && !!s?.tour && !s.seen.includes('tour')
}

/** On to the next card. Past the last one it's over. */
export function nextTourStep(): void {
  const s = stateOf()
  if (!s?.tour) return
  if (s.tour.step + 1 >= TOUR_STEPS) return endTour()
  write({ ...s, tour: { ...s.tour, step: s.tour.step + 1 } })
}

/** Back to the card before. */
export function prevTourStep(): void {
  const s = stateOf()
  if (!s?.tour || s.tour.step === 0) return
  write({ ...s, tour: { ...s.tour, step: s.tour.step - 1 } })
}

/** Ends the walkthrough for good. Connect your AI tools comes next, so it counts as seen too. */
export function endTour(): void {
  update((s) => {
    const seen = s.seen.filter((t) => t !== 'tour' && t !== 'connect')
    return { ...s, tour: undefined, seen: [...seen, 'tour', 'connect'] }
  })
}

// ---- Start here ---------------------------------------------------------------------------------------------------

export type StepId = 'project' | 'connect' | 'thread' | 'invite' | 'catch-up' | 'pin'
export type Step = { id: StepId; label: string; done: boolean }

/** Whether Start here still shows: it hasn't been closed or finished. */
export const startHereOpen = (): boolean => {
  const s = stateOf()
  return !inDemoStory() && !!s && !s.start
}
/** Whether Start here is over, closed or done, which is when the decisions hint comes. */
export const startHereOver = (): boolean => inDemoStory() || !!stateOf()?.start

/** Start here's steps, each ticked by what you've done (after a reset, only what you did since). Create a project
 * starts ticked. Invite your team only shows to members, who are the ones who invite. Someone who joined a workspace
 * (`joined`) gets their own three (Keller, Dec 8): Connect your AI tools, Catch up on the project they're looking at
 * (ticked once it isn't new to them: they marked it as seen or put its Where it stands away), and Pin your projects. */
export function startSteps(
  connected: boolean,
  canInvite: boolean,
  joined?: { project: string; caughtUp: boolean }
): Step[] {
  const s = stateOf()
  const since = s?.since
  const anyNew = (ids: string[], before?: string[]) => ids.some((id) => !before?.includes(id))
  const connect: Step = {
    id: 'connect',
    label: 'Connect your AI tools',
    done: connected && (!since || !!s?.pressed)
  }
  if (joined)
    return [
      connect,
      { id: 'catch-up', label: `Catch up on ${joined.project}`, done: joined.caughtUp },
      {
        id: 'pin',
        label: 'Pin your projects',
        done: MY_PROJECTS.some((p) => !p.archived && p.pinned)
      }
    ]
  const steps: Step[] = [
    { id: 'project', label: 'Create a project', done: true },
    connect,
    {
      id: 'thread',
      label: 'Add a thread',
      done: anyNew(
        liveThreads().map((t) => t.id),
        since?.threads
      )
    }
  ]
  if (canInvite)
    steps.push({
      id: 'invite',
      label: 'Invite your team',
      done:
        !!s?.skipped ||
        anyNew(others(), since?.people) ||
        anyNew(
          INVITES.map((i) => i.id),
          since?.invites
        )
    })
  return steps
}

export function endStartHere(how: 'closed' | 'done'): void {
  update((s) => (s.start ? s : { ...s, start: how }))
}
export function skipInvite(): void {
  update((s) => ({ ...s, skipped: true }))
}
export function pressedConnect(): void {
  update((s) => (s.pressed ? s : { ...s, pressed: true }))
}

// ---- Your first decision --------------------------------------------------------------------------------------------

/** Whether your first decision just landed (after a reset, your first since): true once, and then it's seen. A
 * decision logged long before the reset, from another workspace you switched to, doesn't count. */
export function firstDecisionLanded(): boolean {
  const s = stateOf()
  if (!s || inDemoStory() || s.seen.includes('first-decision')) return false
  const since = s.since
  const landed = mine().some(
    (d) =>
      !since ||
      (!since.decisions.includes(d.id) &&
        (Date.parse(d.loggedAt || d.at) || Date.now()) > since.at - 60_000)
  )
  if (!landed) return false
  markSeen('first-decision')
  return true
}
