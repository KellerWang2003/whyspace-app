import { useState, type ReactNode } from 'react'
import { ArrowLeftRight, CircleCheck, CircleDashed } from 'lucide-react'
import { ArtifactDrawer } from '@/components/app/artifact-drawer'
import { WorkFace, WorkStateIcon } from '@/components/app/github'
import { PersonAvatar } from '@/components/app/person'
import { SourceLogo } from '@/components/app/source-logo'
import { StatusIcon } from '@/components/app/status-badge'
import { TaskSheet } from '@/components/app/tasks'
import { ToolLogo } from '@/components/app/tool-logo'
import { Face } from '@/components/app/presence'
import { Skeleton } from '@/components/ui/skeleton'
import { platform } from '@/lib/platform'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { useScrollFade } from '@/lib/use-scroll-fade'
import { cn } from '@/lib/utils'
import { ARTIFACTS, DECISIONS, ME, WORKED_TOOL, firstName, type Project } from '@/lib/workspace'
import { workState, workingNow, type Doing } from './active-model'
import { useArtifactActions } from './artifact-views'
import { peekSinceOf } from './caught-model'
import { useGitHub, workOf } from './github-model'
import { updatesOf } from './latest-updates'
import { useNeedsRows, type Row } from './today-model'
import { openToolsPanel, useCameIn } from './tools-model'
import { threadOf, useThreads } from './threads'
import { ThreadIcon } from './thread-ui'
import { useUpdatesSentence } from './updates-summary'
import { useAllTasks, useArtifacts } from './work'

// One project on Active projects (Keller, Dec 6): a glance across the projects you're working in while your AI tools
// work in them. Your Bobbin's sentence on what changed since you looked today, the quick things that need you, who's
// on what as a row of small cards that scrolls sideways, and at the bottom today's changes, newest first.

const startOfToday = (now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
const isToday = (at: string | undefined, now = new Date()): at is string =>
  !!at && at >= startOfToday(now)
const clock = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})
const timeOf = (at: string) => clock.format(new Date(at))

// Your last visit, but never before today: the card is about today.
function sinceToday(projectId: string): string {
  const since = peekSinceOf(projectId)
  const today = startOfToday()
  return since > today ? since : today
}

/** "Since you looked" and your Bobbin's sentence on today's news since then. */
export function BoardSince({ project }: { project: Project }) {
  const artifacts = useArtifacts(project.id)
  const tasks = useAllTasks()
  const since = sinceToday(project.id)
  const updates = updatesOf(project.id, since, artifacts, tasks)
  const said = useUpdatesSentence(project.id, updates, false)
  const quiet = !updates.changes.length && !updates.artifacts.length
  return (
    <>
      <h3 className="flex justify-between px-0.5 pt-1 pb-1.5 type-caption text-muted-foreground">
        <span>Since you looked</span>
        <span>{since === startOfToday() ? 'Today' : timeOf(since)}</span>
      </h3>
      <div className="flex gap-2.5 rounded-lg bg-background p-3">
        <PersonAvatar id={ME.id} agent className="size-6 shrink-0" />
        <div aria-live="polite" className="min-w-0 flex-1">
          {said.state === 'writing' ? (
            <div className="flex flex-col gap-2.5 py-1">
              <span className="sr-only">Your Bobbin is writing.</span>
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-3/5" />
            </div>
          ) : (
            <p className={cn('line-clamp-3 text-sm', quiet && 'text-muted-foreground')}>
              {said.text}
            </p>
          )}
        </div>
      </div>
    </>
  )
}

// ---- What needs you ------------------------------------------------------------------------------

// The newest thing an AI tool made in the project today: a decision it logged or a doc it saved.
function latestFrom(projectId: string, tool: string): string | undefined {
  const made = [
    ...DECISIONS.filter(
      (d) => d.project === projectId && d.loggedByTool === tool && isToday(d.loggedAt)
    ).map((d) => ({ at: d.loggedAt, text: d.title })),
    ...ARTIFACTS.filter(
      (a) => a.project === projectId && a.versions?.[0]?.tool === tool && isToday(a.at)
    ).map((a) => ({ at: a.at ?? '', text: a.name }))
  ].sort((a, b) => b.at.localeCompare(a.at))
  return made[0]?.text
}

type Need = { key: string; icon: ReactNode; text: string; act: string; open: () => void }
const SHOWN_NEEDS = 3

function needOf(
  r: Row,
  open: { decision: (id: string) => void; task: (id: string) => void }
): Need | null {
  switch (r.kind) {
    case 'decide': {
      const clash = r.ask === 'clash' || r.ask === 'clashed'
      return {
        key: r.id,
        icon: clash ? (
          <ArrowLeftRight className="size-4 shrink-0 stroke-[1.5] text-muted-foreground" />
        ) : (
          <StatusIcon status={r.decision.status} />
        ),
        text: r.decision.title,
        act: clash ? 'Settle' : r.ask === 'answer' ? 'Answer' : 'Look',
        open: () => open.decision(r.decision.id)
      }
    }
    case 'asked':
      return {
        key: r.id,
        icon: <PersonAvatar id={r.line.who} className="size-5 shrink-0" />,
        text: r.line.message ?? `${firstName(r.line.who)} asked your Bobbin`,
        act: 'Answer',
        open: () => (r.line.decision ? open.decision(r.line.decision) : navigate('/today'))
      }
    case 'do':
      return {
        key: r.id,
        icon: <CircleDashed className="size-4 shrink-0 stroke-[1.5] text-muted-foreground" />,
        text: r.task.title,
        act: 'Open',
        open: () => open.task(r.task.id)
      }
    default:
      return null
  }
}

/** The quick things in the project waiting on you; nothing when there are none. */
export function BoardNeeds({ project }: { project: Project }) {
  const { openDecision, patchTask } = useStore()
  const rows = useNeedsRows()
  const sessions = useCameIn()
  const tasks = useAllTasks()
  const [taskId, setTaskId] = useState<string | null>(null)
  const openTask = tasks.find((t) => t.id === taskId)

  const needs: Need[] = []
  // What your AI tools logged here since you last looked: one line for each tool, like Today's card.
  const fromTools = new Map<string, number>()
  for (const s of sessions)
    for (const d of s.decisions)
      if (d.project === project.id) fromTools.set(s.tool, (fromTools.get(s.tool) ?? 0) + 1)
  for (const r of rows) {
    if (r.project !== project.id) continue
    const n = needOf(r, { decision: (id) => openDecision(id), task: setTaskId })
    if (n) needs.push(n)
  }
  // Clashes and whoever is waiting on you stay first, as on Today; then what your tools logged.
  const waiting = needs.filter((n) => n.act === 'Settle' || n.key.startsWith('q-')).length
  needs.splice(
    waiting,
    0,
    ...[...fromTools].map(([tool, count]) => ({
      key: `tools-${tool}`,
      icon: <ToolLogo tool={tool} />,
      text: `${count} ${count === 1 ? 'decision' : 'decisions'} from ${tool}`,
      act: 'Look over',
      open: openToolsPanel
    }))
  )
  if (!needs.length) return null
  const shown = needs.slice(0, SHOWN_NEEDS)
  const rest = needs.length - shown.length

  return (
    <>
      <h3 className="px-0.5 pt-4 pb-1.5 type-caption text-muted-foreground">Needs you</h3>
      <div className="flex flex-col rounded-lg bg-background p-1">
        {shown.map((n) => (
          <button
            key={n.key}
            type="button"
            onClick={n.open}
            className="flex h-9 items-center gap-2.5 rounded-md px-2 text-left text-sm outline-none hover:bg-muted/60 focus-ring"
          >
            <span className="flex size-5 shrink-0 items-center justify-center">{n.icon}</span>
            <span className="min-w-0 flex-1 truncate">{n.text}</span>
            <span className="shrink-0 rounded-md bg-sidebar px-2 py-0.5 text-xs font-medium">
              {n.act}
            </span>
          </button>
        ))}
        {rest > 0 && (
          <button
            type="button"
            onClick={() => navigate('/today')}
            className="flex h-8 items-center rounded-md pl-9.5 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-ring"
          >
            {rest} more
          </button>
        )}
      </div>
      <TaskSheet
        task={openTask}
        onClose={() => setTaskId(null)}
        onChange={(patch) => openTask && patchTask(openTask.id, patch)}
      />
    </>
  )
}

// ---- Who's on what -------------------------------------------------------------------------------

/** Everyone working in the project now, you first: live in an app or an AI tool, or with a task in progress. Your own
 * AI tool counts when the connector noted it in the last 10 minutes, even with nothing in the activity. */
function peopleOn(projectId: string, doing: Doing[]): Doing[] {
  const out = [...doing]
  const mine = WORKED_TOOL[projectId]
  if (mine && workState(projectId) === 'now' && !out.some((d) => d.who === ME.id && d.live)) {
    const at = out.findIndex((d) => d.who === ME.id)
    const live = {
      who: ME.id,
      part: '',
      text: latestFrom(projectId, mine) ?? '',
      live: true,
      tool: mine
    }
    if (at >= 0) out.splice(at, 1, live)
    else out.push(live)
  }
  return out.sort((a, b) => Number(b.who === ME.id) - Number(a.who === ME.id))
}

/** Who's on what: a small card for each person working in the project, in a row that scrolls sideways. */
export function BoardPeople({ project }: { project: Project }) {
  const tasks = useAllTasks()
  const threads = useThreads(project.id)
  const fade = useScrollFade<HTMLDivElement>({ wheel: false })
  const people = peopleOn(project.id, workingNow(project.id, tasks))
  const threadName = (part: string) => threads.find((t) => t.id === part)?.name
  return (
    <>
      <h3 className="px-0.5 pt-4 pb-1.5 type-caption text-muted-foreground">Who’s on what</h3>
      {people.length ? (
        <div
          ref={fade}
          className="scroll-fade -mx-3 flex shrink-0 snap-x gap-2 overflow-x-auto px-3 [scrollbar-width:none] scroll-px-3"
        >
          {people.map((d) => {
            const where = d.tool ?? threadName(d.part)
            return (
              <div
                key={d.who}
                className="flex w-(--active-person-w) shrink-0 snap-start flex-col gap-1.5 rounded-lg bg-background p-2.5"
              >
                <div className="flex items-center gap-2">
                  <Face id={d.who} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {d.who === ME.id ? 'You' : firstName(d.who)}
                  </span>
                  {/* The nav dot's look for working now (Keller, Dec 6): it breathes. */}
                  {d.live && (
                    <span className="flex size-4 shrink-0 items-center justify-center">
                      <span
                        aria-hidden
                        className="breathe-dot size-1.5 rounded-full bg-foreground"
                      />
                      <span className="sr-only">Working now</span>
                    </span>
                  )}
                </div>
                <p
                  className={cn(
                    'line-clamp-2 min-h-10 text-sm',
                    !d.text && 'text-muted-foreground'
                  )}
                >
                  {d.text || 'Working now'}
                </p>
                {where && (
                  <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    {d.tool ? (
                      <ToolLogo tool={d.tool} className="size-3" />
                    ) : (
                      <ThreadIcon thread={threadOf(project.id, d.part)} className="size-3" />
                    )}
                    <span className="truncate">{where}</span>
                  </p>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="px-0.5 text-sm text-muted-foreground">No one is working here right now.</p>
      )}
    </>
  )
}

// ---- Today ---------------------------------------------------------------------------------------

type Event = {
  key: string
  at: string
  mark: ReactNode
  text: string
  by: ReactNode
  open: () => void
}

/** Today's changes in the project, newest first: decisions, finished tasks, artifacts and GitHub. */
export function BoardToday({ project }: { project: Project }) {
  const { openDecision, patchTask } = useStore()
  const artifacts = useArtifacts(project.id)
  const tasks = useAllTasks()
  const threads = useThreads(project.id)
  const { move, remove } = useArtifactActions(project.id)
  useGitHub()
  const [taskId, setTaskId] = useState<string | null>(null)
  const openTask = tasks.find((t) => t.id === taskId)
  const [artifactId, setArtifactId] = useState<string | null>(null)
  const openArtifact = artifacts.find((a) => a.id === artifactId)

  const today = updatesOf(project.id, startOfToday(), artifacts, tasks)
  const face = (id: string) => <PersonAvatar id={id} className="size-4" />
  const events: Event[] = [
    ...today.changes.map((c): Event =>
      c.kind === 'decision'
        ? {
            key: `d-${c.id}`,
            at: c.at,
            mark: <StatusIcon status={c.decision.status} className="size-3.5 shrink-0" />,
            text: c.decision.title,
            by:
              c.how === 'added' && c.decision.loggedByTool ? (
                <ToolLogo tool={c.decision.loggedByTool} className="size-3.5" />
              ) : (
                face(c.by)
              ),
            open: () => openDecision(c.id)
          }
        : {
            key: `t-${c.id}`,
            at: c.at,
            mark: <CircleCheck className="size-3.5 shrink-0 stroke-[1.5] text-muted-foreground" />,
            text: c.task.title,
            by: face(c.task.owner || c.task.createdBy || ''),
            open: () => setTaskId(c.id)
          }
    ),
    ...today.artifacts.map((a): Event => {
      const tool = a.versions?.[0]?.tool
      return {
        key: `a-${a.id}`,
        at: a.at ?? '',
        mark: <SourceLogo source={a.source} className="size-3.5" />,
        text: a.name,
        by: tool ? (
          <ToolLogo tool={tool} className="size-3.5" />
        ) : (
          face(a.versions?.[0]?.by ?? a.owner)
        ),
        open: () => setArtifactId(a.id)
      }
    }),
    ...workOf(project.id)
      .filter((w) => isToday(w.last_at))
      .map((w): Event => ({
        key: `g-${w.id}`,
        at: w.last_at,
        mark: <WorkStateIcon state={w.state} />,
        text: w.number ? `#${w.number} ${w.title}` : w.title,
        by: <WorkFace work={w} className="size-4" />,
        open: () => platform.openExternal(w.url)
      }))
  ].sort((a, b) => b.at.localeCompare(a.at))

  return (
    <>
      {/* At the bottom, at a fixed height that scrolls (Keller, Dec 6): it's what's done, so it can wait. */}
      <h3 className="mt-auto px-0.5 pt-4 pb-1.5 type-caption text-muted-foreground">Today</h3>
      <div className="flex h-(--active-today-h) shrink-0 flex-col overflow-y-auto rounded-lg [scrollbar-width:none] bg-background p-1">
        {events.map((e) => (
          <button
            key={e.key}
            type="button"
            onClick={e.open}
            className="flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2 text-left text-sm outline-none hover:bg-muted/60 focus-ring"
          >
            <span className="w-10 shrink-0 text-xs text-muted-foreground tabular-nums">
              {timeOf(e.at)}
            </span>
            <span className="flex size-4 shrink-0 items-center justify-center">{e.mark}</span>
            <span className="min-w-0 flex-1 truncate">{e.text}</span>
            <span className="flex size-4 shrink-0 items-center justify-center">{e.by}</span>
          </button>
        ))}
        {!events.length && <p className="p-2 text-sm text-muted-foreground">No changes today.</p>}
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
    </>
  )
}
