import { useId, useState } from 'react'
import { CheckCheck, ChevronDown, CircleCheck, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
import { ArtifactChip } from '@/components/app/artifact-card'
import { openArtifact } from './artifact-open'
import { markSeen, markedSeen, sinceOf, useSeen } from './caught-model'
import { pigmentOf } from './hifi-model'
import { ThreadIcon } from './thread-ui'
import { threadOf } from './threads'
import {
  CAUGHT_UP,
  plainSummary,
  useSummarySince,
  useUpdatesSentence,
  type Said
} from './updates-summary'
import { useAllTasks, useArtifacts, type Item } from './work'

// Latest updates (Keller, Nov 23 and 24): the first thing on a project's Home is what changed since you were last here.
// Your Duet's one or two sentences lead, and there's always one, even with nothing new (app/updates-summary.ts). Under
// them, the artifacts that changed, as chips (Keller, Dec 5). The single changes (decisions
// added, open questions decided, decisions edited, knots tied) fold into one quiet line that counts them, "5 decisions
// added", and opens them in place, each saying who did it: "You decided", "Maya edited". Archiving tells nobody, so
// it isn't here. It can't be dismissed (Keller, Dec 4): it always shows what's new since your last visit, except on a
// project new to you, where Where it stands takes its place (app/where-it-stands.tsx). Your last visit is when you
// pressed Mark as seen (Keller, Dec 8), never just opening the project. Marking it stays on the same card, which then
// says you're all caught up (Keller, Dec 11): nothing else on Home changes.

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
// changed what it says since, or brought back an earlier version. `by` is who. `was`: what an edited one said when you
// last looked, when its words changed (Keller, Dec 8).
export type Change =
  | {
      kind: 'decision'
      id: string
      at: string
      decision: Decision
      how: 'added' | 'decided' | 'edited'
      by: string
      was?: string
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
    // Older and changed since, or changed by someone else since: its newest version is the news. An edited one keeps
    // what it said when you last looked, or the version before when it's newer than that.
    if (v && changed) {
      const versions = DECISION_VERSIONS[d.id] ?? []
      const before = versions.find((x) => !after(x.at, since)) ?? versions[1]
      const how = v.kind === 'decided' ? 'decided' : 'edited'
      changes.push({
        kind: 'decision',
        id: d.id,
        at: v.at,
        decision: d,
        how,
        by: v.by ?? '',
        was: how === 'edited' && before && before.title !== d.title ? before.title : undefined
      })
    }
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

// For demos (Keller, Nov 23): Whiskr has something to show until you mark it as seen. With nothing new, it shows
// its last week of work instead, counted back from its newest change, and your Duet sums that up. Every other
// project says there's nothing new.
const DEMO_PROJECT = 'Whiskr'
const WEEK = 7 * 86_400_000
function lastWeekOf(projectId: string, empty: Updates, artifacts: Item[], tasks: Task[]): Updates {
  const all = updatesOf(projectId, '', artifacts, tasks)
  const newest = [all.changes[0]?.at, all.artifacts[0]?.at].filter(Boolean).sort().pop()
  if (!newest) return empty
  const since = new Date(new Date(newest).getTime() - WEEK).toISOString()
  return updatesOf(projectId, since, artifacts, tasks)
}

// The section on Home. Reads your last visit, asks for the sentence, then draws LatestUpdatesCard. In a thread
// (`part`, Home with its Thread filter on) it shows only that thread's news, in Whyspace's own words: your Duet's
// sentences are about the whole project, so it isn't asked there.
export function LatestUpdates({ project, part }: { project: Project; part?: string }) {
  useDataVersion()
  useSeen()
  const demo = project.name === DEMO_PROJECT
  const since = useSummarySince('home', project.id, sinceOf(project.id))
  const artifacts = useArtifacts(project.id)
  const tasks = useAllTasks()
  const fresh = updatesOf(project.id, since, artifacts, tasks)
  const marked = markedSeen(project.id)
  const updates =
    demo && !marked && !hasUpdates(fresh) ? lastWeekOf(project.id, fresh, artifacts, tasks) : fresh
  const shown = part ? onlyPart(updates, part) : updates
  const { said, refresh } = useUpdatesSentence(
    'home',
    project.id,
    part ? { ...updates, artifacts: [], changes: [] } : updates
  )
  const shownSaid: Said = !hasUpdates(shown)
    ? marked
      ? { state: 'plain', text: CAUGHT_UP }
      : said
    : part
      ? { state: 'plain', text: plainSummary(shown) }
      : said
  return (
    <LatestUpdatesCard
      projectId={project.id}
      updates={shown}
      said={shownSaid}
      onRefresh={part ? undefined : (refresh ?? undefined)}
      onMarkSeen={hasUpdates(fresh) ? () => markSeen(project.id) : undefined}
    />
  )
}

// "5 decisions added", "2 decisions added and 1 edited", "1 task done": the single changes, counted.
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
  return [decisions, tied ? `${tied} ${tied === 1 ? 'task' : 'tasks'} done` : '']
    .filter(Boolean)
    .join(' · ')
}

export function LatestUpdatesCard({
  projectId,
  updates,
  said,
  onRefresh,
  onMarkSeen,
  defaultOpen = false,
  now
}: {
  projectId: string
  updates: Updates
  // The sentence that leads it: your Duet's, or Whyspace's own (useUpdatesSentence).
  said: Said
  // Has your Bobbin write the sentence again now (Keller, Dec 7). Left out while there's nothing for it to write.
  onRefresh?: () => void
  // Counts everything up to now as seen (Keller, Dec 8). Left out while there's nothing new.
  onMarkSeen?: () => void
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
  // Nothing new: the sentence says so quietly.
  const quiet = !artifacts.length && !changes.length && said.state === 'plain'
  const { openDecision, patchTask } = useStore()
  const [taskId, setTaskId] = useState<string | null>(null)
  const tasks = useAllTasks()
  const openTask = tasks.find((t) => t.id === taskId)

  return (
    <section aria-labelledby="latest-updates" className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-3">
        <h2 id="latest-updates" className="type-section">
          Latest updates
        </h2>
        <span className="text-sm text-muted-foreground">{sinceWords(updates.since, now)}</span>
        {onRefresh && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Refresh"
                  disabled={said.state === 'writing'}
                  onClick={onRefresh}
                  className="-ml-1.5 text-muted-foreground disabled:opacity-100"
                />
              }
            >
              <RotateCw
                className={cn('size-3.5 stroke-[1.5]', said.state === 'writing' && 'animate-spin')}
              />
            </TooltipTrigger>
            <TooltipContent side="bottom">Refresh</TooltipContent>
          </Tooltip>
        )}
        {onMarkSeen && (
          <Button variant="outline" size="sm" onClick={onMarkSeen} className="ml-auto">
            <CheckCheck className="stroke-[1.5]" />
            Mark as seen
          </Button>
        )}
      </div>
      {/* A plain tray like the others: the project's color is on the page itself now, behind its name (Keller, Dec 4,
          app/page-wash.tsx). */}
      <div className="flex flex-col gap-1 rounded-tray bg-tray p-(--tray-pad)">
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
                <p
                  className={cn(
                    'max-w-2xl type-prose select-text',
                    quiet && 'text-muted-foreground',
                    arrived && 'bloom-settle'
                  )}
                >
                  {said.text}
                </p>
              )}
            </div>
          </div>
          {artifacts.length > 0 && (
            <div className="flex flex-col gap-2 px-5 sm:pl-17">
              <h3 className="type-caption text-muted-foreground">Updated artifacts</h3>
              {/* As chips, the way an artifact sits inside a sentence (Keller, Dec 5). */}
              <div className="flex flex-wrap gap-1.5">
                {artifacts.map((a) => (
                  <ArtifactChip key={a.id} artifact={a} onOpen={() => openArtifact(a.id)} />
                ))}
              </div>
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
    </section>
  )
}

// "You decided", "Maya edited", "Trevor asked", "Kelly tied": who did what, for a change's row.
function didWhat(c: Change): string {
  const by = c.kind === 'decision' ? c.by : c.task.owner || c.task.createdBy || ''
  const who = by === ME.id ? 'You' : (PEOPLE[by]?.name.split(' ')[0] ?? 'Someone')
  if (c.kind === 'tied') return `${who} finished`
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
        {c.kind === 'decision' ? (
          c.was ? (
            <Rewording was={c.was} now={c.decision.title} />
          ) : (
            c.decision.title
          )
        ) : (
          c.task.title
        )}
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

// An edited decision's words with the old ones struck through where they changed (Keller, Dec 8): "Charge $12 $15 a
// month", with $12 struck.
export function Rewording({ was, now }: { was: string; now: string }) {
  return (
    <>
      {rewording(was, now).map((p, i) =>
        p.gone ? (
          // The space after the old words stays out of the line through them.
          <span key={i}>
            <s className="text-muted-foreground">{p.text.trimEnd()}</s>
            {p.text.endsWith(' ') && ' '}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </>
  )
}

/** The words of `was` and `now` in order, each part kept, gone (only in `was`) or new (only in `now`), with the spaces
 * between them; a word that changed reads as the old one, then the new one. */
export function rewording(was: string, now: string): { text: string; gone?: boolean }[] {
  const a = was.split(/\s+/).filter(Boolean)
  const b = now.split(/\s+/).filter(Boolean)
  // The longest run of words they share, from the end, so walking from the start picks it up.
  const same: number[][] = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      same[i][j] = a[i] === b[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1])
  const words: { text: string; gone?: boolean }[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      words.push({ text: a[i] })
      i++
      j++
    } else if (i < a.length && (j >= b.length || same[i + 1][j] >= same[i][j + 1])) {
      words.push({ text: a[i], gone: true })
      i++
    } else {
      words.push({ text: b[j] })
      j++
    }
  }
  // One part per run, with the space after each word but the last.
  const parts: { text: string; gone?: boolean }[] = []
  words.forEach((w, k) => {
    const text = k < words.length - 1 ? `${w.text} ` : w.text
    const last = parts[parts.length - 1]
    if (last && !!last.gone === !!w.gone) last.text += text
    else parts.push(w.gone ? { text, gone: true } : { text })
  })
  return parts
}
