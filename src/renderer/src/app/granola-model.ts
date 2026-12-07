import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  answerMeetingAsk,
  disconnectGranola,
  errorText,
  loadMeetingAsks,
  logMeetingAsk,
  lookAtMeetings,
  myGranola,
  startGranola,
  type GranolaLink,
  type MeetingAskRow
} from '@/lib/data'
import { clockLabel, dayLabel } from '@/lib/format'
import { platform } from '@/lib/platform'
import { WORKSPACE, change, threadById } from '@/lib/workspace'
import { toastUndo } from './undo'

// Granola in Whyspace (Keller, Dec 7: "Whyspace reads your meetings", then A, one card per meeting).
// Your Granola connection, and the decisions your Bobbin found in your meetings, waiting for you on
// one card per meeting in Needs you, only for you. Nothing is logged until you say: a meeting holds
// other people's words too.
//
// While Whyspace is open and Granola is connected, the app asks your Bobbin to look at your new
// meetings every few minutes, for the workspace that's showing (lookAtMeetings). The database lets
// one look through every ten minutes, whichever app asks, so every open app can ask.

/** A decision on a meeting's card, with its project and thread as the app names them. */
export type MeetingAsk = {
  id: string
  meeting: string
  title: string
  why: string
  /** The project and thread it would log it in. No project: you pick one first. */
  project?: string
  part?: string
}

/** One meeting's card. */
export type MeetingCard = {
  /** Granola's id for the meeting. */
  id: string
  title: string
  at: string | null
  people: string[]
  asks: MeetingAsk[]
}

let link: GranolaLink | null = null
let rows: MeetingAskRow[] = []
let loaded = false
let version = 0
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
// Asks answered a moment ago, hidden while they save or while their toast can undo it.
const gone = new Set<string>()

const bump = (): void => {
  version += 1
  listeners.forEach((l) => l())
}

export function reloadGranola(): Promise<void> {
  loading ??= Promise.all([myGranola(), loadMeetingAsks()])
    .then(([l, r]) => {
      link = l
      rows = r
      loaded = true
      bump()
    })
    .catch((e) => {
      // Before the database has Granola, or offline: nothing from Granola.
      console.warn('Granola did not load', e)
      loaded = true
      bump()
    })
    .finally(() => {
      loading = null
    })
  return loading
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  if (!loaded) void reloadGranola()
  return () => listeners.delete(l)
}

/** Your Granola connection and your meeting cards. Redraws when they change. */
export function useGranola(): { link: GranolaLink | null; loaded: boolean } {
  useSyncExternalStore(subscribe, () => version)
  return { link, loaded }
}

const peopleOf = (text: string | null): string[] =>
  (text ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)

/** The meeting cards for the workspace that's showing, oldest meeting first. */
export function useMeetingCards(): MeetingCard[] {
  useSyncExternalStore(subscribe, () => version)
  return meetingCards()
}

export function meetingCards(): MeetingCard[] {
  const cards = new Map<string, MeetingCard>()
  for (const r of rows) {
    if (r.workspace_id !== WORKSPACE.id || gone.has(r.id)) continue
    let card = cards.get(r.meeting_id)
    if (!card)
      cards.set(
        r.meeting_id,
        (card = {
          id: r.meeting_id,
          title: r.meeting_title,
          at: r.meeting_at,
          people: peopleOf(r.people),
          asks: []
        })
      )
    // A thread archived since, or a project you left, is left for you to pick again.
    const part = r.thread_id && threadById(r.thread_id) ? r.thread_id : undefined
    card.asks.push({
      id: r.id,
      meeting: r.meeting_id,
      title: r.title,
      why: r.why ?? '',
      project: r.project_id ?? undefined,
      part
    })
  }
  return [...cards.values()]
}

/** "Brand review, today at 10:00": the meeting and when it was, for the card's top line. */
export function meetingWhen(m: Pick<MeetingCard, 'title' | 'at'>): string {
  if (!m.at) return m.title
  const day = dayLabel(m.at)
  const when =
    day === 'Today' || day === 'Yesterday' ? `${day.toLowerCase()} at ${clockLabel(m.at)}` : day
  return `${m.title}, ${when}`
}

/** "You, Kelly and Trevor": who was there, first names. */
export function meetingPeople(people: string[]): string {
  const names = people.map((p) => p.split(' ')[0]).filter(Boolean)
  if (names.length > 4) return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    : (names[0] ?? '')
}

// Connecting -------------------------------------------------------------------------------------

// Off to Granola to sign in. The web app goes in the same tab and comes back to
// app.whyspace.app/granola; the desktop app opens the browser and waits, and the browser hands it
// back when it's done (app/app-links.ts). Says whether the desktop app is now waiting.
export async function goToGranola(back: string): Promise<boolean> {
  const url = await startGranola(platform.kind === 'web' ? back : 'desktop')
  if (platform.kind === 'web') {
    window.location.assign(url)
    return false
  }
  platform.openExternal(url)
  return true
}

export async function disconnectGranolaNow(): Promise<void> {
  try {
    await disconnectGranola()
    toast('Granola disconnected')
  } catch (e) {
    toast.error(errorText(e))
  }
  await reloadGranola()
}

// Looking at new meetings ------------------------------------------------------------------------

const EVERY_MS = 10 * 60_000
let looking = false

async function look(): Promise<void> {
  if (looking || !link || link.broken || !WORKSPACE.id || document.visibilityState !== 'visible')
    return
  looking = true
  try {
    const answer = await lookAtMeetings(WORKSPACE.id)
    if (answer.meetings === 'read' && answer.read > 0) await reloadGranola()
    // Granola stopped taking the sign-in: Settings asks to reconnect.
    if (answer.meetings === 'skip' && answer.why === 'broken') await reloadGranola()
  } finally {
    looking = false
  }
}

/**
 * Starts the looks when the workspace has loaded: a first one soon, then every ten minutes. Gives back
 * the way to stop, which also forgets the last person's Granola, for whoever signs in next.
 */
export function startMeetingLooks(): () => void {
  const first = window.setTimeout(() => void reloadGranola().then(look), 5000)
  const every = window.setInterval(() => void look(), EVERY_MS)
  const back = (): void => void reloadGranola()
  window.addEventListener('focus', back)
  return () => {
    window.clearTimeout(first)
    window.clearInterval(every)
    window.removeEventListener('focus', back)
    link = null
    rows = []
    loaded = false
    gone.clear()
    bump()
  }
}

// Answering ---------------------------------------------------------------------------------------

export type LogTo = { title: string; why: string; project: string; part?: string }

/** Log it. The line leaves the card at once; if it couldn't be logged, it comes back with a toast. */
export async function logMeetingDecision(ask: MeetingAsk, to: LogTo): Promise<boolean> {
  gone.add(ask.id)
  bump()
  const ok = await change(() =>
    logMeetingAsk(ask.id, {
      title: to.title,
      why: to.why,
      projectId: to.project,
      threadId: to.part ?? null
    })
  )
  if (!ok) {
    gone.delete(ask.id)
    bump()
  }
  await reloadGranola()
  gone.delete(ask.id)
  return ok
}

/** Log all: every line that has a project, as your Bobbin wrote it. */
export async function logMeeting(card: MeetingCard): Promise<void> {
  const ready = card.asks.filter((a) => a.project)
  let logged = 0
  for (const a of ready) {
    if (
      await logMeetingDecision(a, { title: a.title, why: a.why, project: a.project!, part: a.part })
    )
      logged++
  }
  if (logged) toast(logged === 1 ? 'Decision logged' : `${logged} decisions logged`)
}

/** Not a decision: the line leaves at once, and Undo brings it back. */
export function dismissMeetingDecision(ask: MeetingAsk): void {
  gone.add(ask.id)
  bump()
  void answerMeetingAsk(ask.id, 'dismissed').then(
    () => {
      toastUndo('Not logged.', () => {
        void answerMeetingAsk(ask.id, null)
          .then(reloadGranola)
          .then(() => {
            gone.delete(ask.id)
            bump()
          })
      })
      void reloadGranola().then(() => gone.delete(ask.id))
    },
    (e) => {
      gone.delete(ask.id)
      bump()
      toast.error(errorText(e))
    }
  )
}
