import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, CircleCheck, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Bloom, useArrived } from '@/components/brand/bloom'
import { PersonAvatar } from '@/components/app/person'
import { StatusIcon } from '@/components/app/status-badge'
import { TaskSheet } from '@/components/app/tasks'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import {
  DECISIONS,
  DECISION_VERSIONS,
  ME,
  PEOPLE,
  useDataVersion,
  type Decision,
  type Project,
  type Task
} from '@/lib/workspace'
import { ArtifactBadges } from '@/components/app/artifact-card'
import { ArtifactDrawer } from '@/components/app/artifact-drawer'
import { ArtifactPicture } from '@/components/app/artifact-picture'
import { logosOf } from './artifact-doc'
import { accentOf } from './artifact-parts'
import { useArtifactActions } from './artifact-views'
import { sinceOf } from './caught-model'
import { projectWash, useProjectIcon } from '@/components/app/project-icon'
import { pigmentOf } from './hifi-model'
import { ThreadIcon } from './thread-ui'
import { threadOf, useThreads } from './threads'
import { plainSummary, useUpdatesSentence, type Said } from './updates-summary'
import { useAllTasks, useArtifacts, type Item } from './work'

// Latest updates (Keller, Nov 23 and 24): the first thing on a project's Home is what changed since you were last here.
// Your Duet's one or two sentences lead, and there's always one, even with nothing new (app/updates-summary.ts). Under
// them, the artifacts that changed scroll sideways, one line each (name, how long ago). The single changes (decisions
// added, open questions decided, decisions edited, knots tied) fold into one quiet line that counts them, "5 decisions
// added", and opens them in place, each saying who did it: "You decided", "Maya edited". Archiving tells nobody, so
// it isn't here. Dismissing it means "I've caught up": it empties until something changes again, then shows only what's new
// since. Dismissing is remembered per project (and per thread, in a thread), on this computer only.

const KEY = 'whyspace.updates-dismissed'
const watchers = new Set<() => void>()
function readDismissed(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
let dismissed = readDismissed()
// Keyed by project, or by "project/thread" for a thread's own.
function setDismissed(key: string, at: string | undefined) {
  const next = { ...dismissed }
  if (at) next[key] = at
  else delete next[key]
  dismissed = next
  try {
    localStorage.setItem(KEY, JSON.stringify(dismissed))
  } catch {
    /* storage blocked: it stays dismissed until the page reloads */
  }
  watchers.forEach((w) => w())
}
const subscribe = (w: () => void) => {
  watchers.add(w)
  return () => watchers.delete(w)
}
function useDismissedAt(key: string): string | undefined {
  return useSyncExternalStore(subscribe, () => dismissed[key])
}

// "Since 14:20", "Since yesterday", "Since Friday" or "Since Nov 12".
const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})
const weekdayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
export function sinceWords(iso: string, now = new Date()): string {
  const then = new Date(iso)
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000)
  if (days <= 0) return `Since ${timeFormat.format(then)}`
  if (days === 1) return 'Since yesterday'
  if (days < 7) return `Since ${weekdayFormat.format(then)}`
  return `Since ${dayFormat.format(then)}`
}

// "Now", "12 min", "3 h", "2 d", "3 w": how long ago, short enough for a card's one line.
export function shortAgo(iso: string, now = new Date()): string {
  const minutes = Math.round((now.getTime() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'Now'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} d`
  return `${Math.round(days / 7)} w`
}

// added: logged since (a decision, or an open question). decided: an open question answered since. edited: someone
// changed what it says since, or brought back an earlier version. `by` is who.
export type Change =
  | {
      kind: 'decision'
      id: string
      at: string
      decision: Decision
      how: 'added' | 'decided' | 'edited'
      by: string
    }
  | { kind: 'tied'; id: string; at: string; task: Task }

export type Updates = {
  since: string
  artifacts: Item[]
  changes: Change[]
}

const after = (at: string | undefined, since: string): at is string => !!at && at > since

/** What changed in a project since `since`: newest first. */
export function updatesOf(
  projectId: string,
  since: string,
  artifacts: Item[],
  tasks: Task[]
): Updates {
  const changes: Change[] = []
  for (const d of DECISIONS) {
    if (d.project !== projectId) continue
    const v = DECISION_VERSIONS[d.id]?.[0]
    const changed = !!v && v.number > 1 && after(v.at, since)
    // New since: that's the news, as it is now. Unless someone else changed it after: then it's
    // their change, so nobody reads as deciding words a teammate wrote.
    if (after(d.loggedAt, since) && !(changed && v.by && v.by !== d.owner)) {
      changes.push({
        kind: 'decision',
        id: d.id,
        at: d.loggedAt,
        decision: d,
        how: 'added',
        by: d.owner
      })
      continue
    }
    // Older and changed since, or changed by someone else since: its newest version is the news.
    if (v && changed)
      changes.push({
        kind: 'decision',
        id: d.id,
        at: v.at,
        decision: d,
        how: v.kind === 'decided' ? 'decided' : 'edited',
        by: v.by ?? ''
      })
  }
  for (const t of tasks) {
    if (t.project === projectId && t.status === 'done' && after(t.tiedAt, since))
      changes.push({ kind: 'tied', id: t.id, at: t.tiedAt, task: t })
  }
  changes.sort((a, b) => b.at.localeCompare(a.at))
  return {
    since,
    artifacts: artifacts
      .filter((a) => after(a.at, since))
      .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')),
    changes
  }
}

export const hasUpdates = (u: Updates) => u.artifacts.length > 0 || u.changes.length > 0

// One thread's share of a project's news.
function onlyPart(u: Updates, part: string): Updates {
  return {
    ...u,
    artifacts: u.artifacts.filter((a) => a.part === part),
    changes: u.changes.filter(
      (c) => (c.kind === 'decision' ? c.decision.part : c.task.part) === part
    )
  }
}

// For demos (Keller, Nov 23): Whiskr always has something to show. With nothing new since your last visit, it shows
// its last week of work instead, counted back from its newest change, and your Duet sums that up. Dismissing still
// empties it, but only until the app opens again. Every other project says there's nothing new.
const DEMO_PROJECT = 'Whiskr'
const OPENED = new Date().toISOString()
const WEEK = 7 * 86_400_000
function lastWeekOf(projectId: string, empty: Updates, artifacts: Item[], tasks: Task[]): Updates {
  const all = updatesOf(projectId, '', artifacts, tasks)
  const newest = [all.changes[0]?.at, all.artifacts[0]?.at].filter(Boolean).sort().pop()
  if (!newest) return empty
  const since = new Date(new Date(newest).getTime() - WEEK).toISOString()
  return updatesOf(projectId, since, artifacts, tasks)
}

// The section on Home. Reads your last visit and what you dismissed, asks for the sentence, then draws
// LatestUpdatesCard. In a thread (`part`, Home with its Thread filter on) it shows only that thread's news, in
// Whyspace's own words: your Duet's sentences are about the whole project, so it isn't asked there. Dismissing in a
// thread covers only that thread, so nothing from the others goes unseen; dismissing on Home covers every thread.
export function LatestUpdates({ project, part }: { project: Project; part?: string }) {
  useDataVersion()
  const demo = project.name === DEMO_PROJECT
  const key = part ? `${project.id}/${part}` : project.id
  const onHome = useDismissedAt(project.id)
  const here = useDismissedAt(key)
  const stored = here && (!onHome || here > onHome) ? here : onHome
  // On the demo project, a dismissal lasts until the app opens again.
  const dismissedAt = demo && stored && stored < OPENED ? undefined : stored
  const lastVisit = sinceOf(project.id)
  const since = dismissedAt && dismissedAt > lastVisit ? dismissedAt : lastVisit
  // Dismissed since your last visit: you've caught up, and it counts from then.
  const caughtUp = since !== lastVisit
  const artifacts = useArtifacts(project.id)
  const tasks = useAllTasks()
  const fresh = updatesOf(project.id, since, artifacts, tasks)
  const updates =
    demo && !dismissedAt && !hasUpdates(fresh)
      ? lastWeekOf(project.id, fresh, artifacts, tasks)
      : fresh
  const shown = part ? onlyPart(updates, part) : updates
  const said = useUpdatesSentence(
    project.id,
    part ? { ...updates, artifacts: [], changes: [] } : updates,
    caughtUp
  )
  const shownSaid: Said =
    part && hasUpdates(shown) ? { state: 'plain', text: plainSummary(shown) } : said
  const dismiss = () => {
    const before = dismissed[key]
    setDismissed(key, new Date().toISOString())
    toast('All caught up', {
      action: { label: 'Undo', onClick: () => setDismissed(key, before) }
    })
  }
  return (
    <LatestUpdatesCard
      projectId={project.id}
      updates={shown}
      said={shownSaid}
      onDismiss={hasUpdates(shown) ? dismiss : undefined}
    />
  )
}

// "5 decisions added", "2 decisions added and 1 edited", "1 knot tied": the single changes, counted.
function countsOf(changes: Change[]): string {
  const count = (how: 'added' | 'decided' | 'edited') =>
    changes.filter((c) => c.kind === 'decision' && c.how === how).length
  const tied = changes.filter((c) => c.kind === 'tied').length
  const parts = (['added', 'decided', 'edited'] as const)
    .map((how) => [count(how), how] as const)
    .filter(([n]) => n > 0)
    .map(([n, how], i) =>
      i === 0 ? `${n} ${n === 1 ? 'decision' : 'decisions'} ${how}` : `${n} ${how}`
    )
  const decisions =
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]
  return [decisions, tied ? `${tied} ${tied === 1 ? 'knot' : 'knots'} tied` : '']
    .filter(Boolean)
    .join(' · ')
}

export function LatestUpdatesCard({
  projectId,
  updates,
  said,
  onDismiss,
  defaultOpen = false,
  now
}: {
  projectId: string
  updates: Updates
  // The sentence that leads it: your Duet's, or Whyspace's own (useUpdatesSentence).
  said: Said
  // Empty with nothing new: there's nothing to dismiss.
  onDismiss?: () => void
  // The decisions shown open, for the Components page.
  defaultOpen?: boolean
  // A fixed time for the Components page.
  now?: Date
}) {
  const { artifacts, changes } = updates
  const arrived = useArrived(said.state === 'writing')
  const [open, setOpen] = useState(defaultOpen)
  const listId = useId()
  const counts = countsOf(changes)
  const { openDecision, patchTask } = useStore()
  const [taskId, setTaskId] = useState<string | null>(null)
  const tasks = useAllTasks()
  const openTask = tasks.find((t) => t.id === taskId)
  const [artifactId, setArtifactId] = useState<string | null>(null)
  const openArtifact = artifacts.find((a) => a.id === artifactId)
  const threads = useThreads(projectId)
  const { color } = useProjectIcon(projectId)
  const { move, remove } = useArtifactActions(projectId)

  return (
    <section aria-labelledby="latest-updates" className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-3">
        <h2 id="latest-updates" className="type-section">
          Latest updates
        </h2>
        <span className="text-sm text-muted-foreground">{sinceWords(updates.since, now)}</span>
        {onDismiss && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto text-muted-foreground"
            aria-label="Dismiss latest updates"
            onClick={onDismiss}
          >
            <X />
          </Button>
        )}
      </div>
      {/* The tray is washed in the project's color (Keller, Dec 3), the one place its theme shows
          besides its marks. The card inside stays paper; the quiet words on the wash go darker
          (globals.css, data-project-tray). */}
      <div
        data-project-tray
        className="flex flex-col gap-1 rounded-tray p-(--tray-pad)"
        style={{ background: projectWash(color) }}
      >
        <div className="flex flex-col gap-5 overflow-hidden rounded-tray-inner bg-paper py-5">
          <div className="flex gap-4 px-5">
            <PersonAvatar id={ME.id} agent className="size-8 shrink-0" />
            {/* Read out once the sentence comes in. At least the face's height, so one line sits
                level with the face; two lines grow past it and start at its top. */}
            <div aria-live="polite" className="flex min-h-8 min-w-0 flex-1 items-center">
              {said.state === 'writing' ? (
                <Bloom mode="write" className="flex w-full max-w-2xl flex-col gap-3 py-1.5">
                  <span className="sr-only">Your Bobbin is writing.</span>
                  <Skeleton className="h-3.5 w-full rounded-full" />
                  <Skeleton className="h-3.5 w-3/5 rounded-full" />
                </Bloom>
              ) : (
                <p className={cn('max-w-2xl type-prose', arrived && 'bloom-settle')}>{said.text}</p>
              )}
            </div>
          </div>
          {artifacts.length > 0 && (
            <div className="flex flex-col gap-2 sm:pl-12">
              <h3 className="px-5 type-caption text-muted-foreground">Updated artifacts</h3>
              <ArtifactRow
                projectId={projectId}
                artifacts={artifacts}
                onOpen={setArtifactId}
                now={now}
              />
            </div>
          )}
        </div>
        {counts && (
          <>
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              className="flex h-9 items-center gap-1.5 self-start rounded-tray-inner px-4 text-xs text-muted-foreground outline-none hover:text-foreground focus-ring"
            >
              {counts}
              <ChevronDown
                className={cn('size-3.5 stroke-[1.5] transition-transform', open && 'rotate-180')}
              />
            </button>
            {open && (
              <ul id={listId} className="-mt-2 flex flex-col py-1">
                {changes.map((c) => (
                  <li key={`${c.kind}-${c.id}`}>
                    <ChangeRow
                      projectId={projectId}
                      change={c}
                      now={now}
                      onOpen={() => (c.kind === 'decision' ? openDecision(c.id) : setTaskId(c.id))}
                    />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <TaskSheet
        task={openTask}
        onClose={() => setTaskId(null)}
        onChange={(patch) => openTask && patchTask(openTask.id, patch)}
      />
      <ArtifactDrawer
        artifact={openArtifact}
        onClose={() => setArtifactId(null)}
        threads={threads}
        onMove={(p) => openArtifact && move(openArtifact.id, p)}
        onRemove={() => openArtifact && remove(openArtifact, () => setArtifactId(null))}
      />
    </section>
  )
}

// The artifacts that changed, scrolling sideways. Arrows show at an edge only while there's more past it.
function ArtifactRow({
  projectId,
  artifacts,
  onOpen,
  now
}: {
  projectId: string
  artifacts: Item[]
  onOpen: (id: string) => void
  now?: Date
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () =>
      setEdges({
        left: el.scrollLeft > 1,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      })
    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [artifacts.length])
  const page = (dir: 1 | -1) => {
    const el = ref.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' })
  }
  return (
    <div className="relative">
      <div
        ref={ref}
        className="flex gap-2 overflow-x-auto scroll-px-5 px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {artifacts.map((a) => {
          const thread = threadOf(projectId, a.part)
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onOpen(a.id)}
              className="flex w-40 shrink-0 flex-col overflow-hidden rounded-xl bg-muted text-left outline-none transition-colors hover:bg-muted/70 focus-ring"
            >
              <div className="pointer-events-none relative h-20 overflow-hidden p-2.5 pb-0">
                <ArtifactPicture artifact={a} accent={accentOf(a)} />
                <ArtifactBadges sources={logosOf(a)} className="absolute top-2.5 left-2.5" />
              </div>
              <div className="flex items-center gap-2 px-3 py-2 text-xs">
                {a.part && (
                  <ThreadIcon
                    thread={thread}
                    className="size-3"
                    style={{ color: pigmentOf(thread) }}
                  />
                )}
                <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
                <span className="shrink-0 text-muted-foreground">
                  {a.at ? shortAgo(a.at, now) : ''}
                </span>
              </div>
            </button>
          )
        })}
      </div>
      {edges.left && <Edge side="left" onClick={() => page(-1)} />}
      {edges.right && <Edge side="right" onClick={() => page(1)} />}
    </div>
  )
}

function Edge({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
  const left = side === 'left'
  return (
    <>
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-y-0 w-16 from-paper to-transparent',
          left ? 'left-0 bg-linear-to-r' : 'right-0 bg-linear-to-l'
        )}
      />
      <Button
        variant="outline"
        size="icon-sm"
        className={cn(
          'absolute top-1/2 -translate-y-1/2 rounded-full bg-paper',
          left ? 'left-3' : 'right-3'
        )}
        aria-label={left ? 'Earlier artifacts' : 'More artifacts'}
        onClick={onClick}
      >
        {left ? <ChevronLeft /> : <ChevronRight />}
      </Button>
    </>
  )
}

// "You decided", "Maya edited", "Trevor asked", "Kelly tied": who did what, for a change's row.
function didWhat(c: Change): string {
  const by = c.kind === 'decision' ? c.by : c.task.owner || c.task.createdBy || ''
  const who = by === ME.id ? 'You' : (PEOPLE[by]?.name.split(' ')[0] ?? 'Someone')
  if (c.kind === 'tied') return `${who} tied`
  if (c.how === 'edited') return `${who} edited`
  return c.how === 'added' && c.decision.status === 'open' ? `${who} asked` : `${who} decided`
}

// One change, quiet: its mark, who did what, what it is, its thread, how long ago.
function ChangeRow({
  projectId,
  change: c,
  onOpen,
  now
}: {
  projectId: string
  change: Change
  onOpen: () => void
  now?: Date
}) {
  const part = c.kind === 'decision' ? c.decision.part : c.task.part
  const thread = threadOf(projectId, part)
  const status = c.kind === 'decision' ? c.decision.status : undefined
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-8 w-full items-center gap-2.5 rounded-tray-inner px-4 text-left text-xs text-muted-foreground outline-none hover:bg-paper/60 focus-ring"
    >
      <span className="flex w-3.5 shrink-0 justify-center">
        {status ? (
          <StatusIcon status={status} className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <CircleCheck className="size-3.5 shrink-0 stroke-[1.5]" />
        )}
      </span>
      <span className="w-28 shrink-0 truncate">{didWhat(c)}</span>
      <span className="min-w-0 flex-1 truncate text-foreground/80">
        {c.kind === 'decision' ? c.decision.title : c.task.title}
      </span>
      {part && (
        <span className="hidden shrink-0 items-center gap-1.5 @lg:flex">
          <ThreadIcon thread={thread} className="size-3" style={{ color: pigmentOf(thread) }} />
          {thread.name}
        </span>
      )}
      <span className="w-12 shrink-0 text-right">{shortAgo(c.at, now)}</span>
    </button>
  )
}
