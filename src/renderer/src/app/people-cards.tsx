import { useState } from 'react'
import { ArtifactChip, ArtifactFaces, ArtifactThumb } from '@/components/app/artifact-card'
import { onItWords } from '@/app/artifact-model'
import { SourceLogo } from '@/components/app/source-logo'
import { PersonAvatar } from '@/components/app/person'
import { ProjectMark } from '@/components/app/project-mark'
import { AI_TOOLS, ToolLogo } from '@/components/app/tool-logo'
import { ACTIVITY, PROJECTS, firstName, stillHere, type Activity, type Task } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { ThreadChip } from './hifi-kit'
import { threadOf } from './threads'
import { useAllTasks, useArtifactsOf, type Item } from './work'

// Working now: one card per person, the same card wherever it shows. A thread's side column,
// a project's Home and Today differ only in how far they look (one thread, one project, all
// your projects) and how many cards fit across.
// Each card: who, what they're doing right now (in which tool, where, opening what they're on),
// then their next open tasks. People who are active come first; then anyone with open work here.
// Only people in the workspace now: a knot nobody has is nobody's card, and someone who left
// isn't working here anymore.

const isTheirs = (t: Task, id: string) => t.owner === id || !!t.assignees?.includes(id)
const idOfProject = (name: string) =>
  PROJECTS.find((p) => p.name === name || p.id === name)?.id ?? name
const SHOWN_TASKS = 2

// projects: the projects in view. part: a thread, when the cards sit beside one.
export function WorkingNow({
  projects,
  part,
  className
}: {
  projects: string[]
  part?: string
  className?: string
}) {
  const allTasks = useAllTasks()
  const artifacts = useArtifactsOf(projects)
  const inView = (project: string, p: string) => projects.includes(project) && (!part || p === part)
  // Beside a thread, what someone is doing in its other threads still shows on their card.
  const live = ACTIVITY.filter((a) => a.state === 'active' && projects.includes(a.project))
  const here = live.filter((a) => inView(a.project, a.part))
  const tasks = allTasks.filter(
    (t) => t.status !== 'done' && inView(idOfProject(t.project), t.part)
  )
  const people = [
    ...new Set([
      ...here.map((a) => a.who),
      ...tasks.flatMap((t) => [t.owner, ...(t.assignees ?? [])])
    ])
  ].filter(stillHere)
  const openOf = (id: string) => tasks.filter((t) => isTheirs(t, id))
  const isLive = (id: string) => here.some((a) => a.who === id)
  people.sort(
    (a, b) => Number(isLive(b)) - Number(isLive(a)) || openOf(b).length - openOf(a).length
  )

  if (!people.length)
    return <p className="text-sm text-muted-foreground">No one is working on anything here yet.</p>
  return (
    <ul className={cn('grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2.5', className)}>
      {people.map((id) => (
        <PersonCard
          key={id}
          id={id}
          part={part}
          across={projects.length > 1}
          doing={live.filter((a) => a.who === id)}
          tasks={openOf(id).sort(
            (a, b) => Number(b.status === 'prog') - Number(a.status === 'prog')
          )}
          artifacts={artifacts}
        />
      ))}
    </ul>
  )
}

function PersonCard({
  id,
  part,
  across,
  doing,
  tasks,
  artifacts
}: {
  id: string
  part?: string
  across: boolean
  doing: Activity[]
  tasks: Task[]
  artifacts: Item[]
}) {
  const hifi = true
  const active = doing.length > 0
  // The thread the card sits beside goes first; the rest are where else they're working.
  const sorted = [...doing].sort((a, b) => Number(b.part === part) - Number(a.part === part))
  return (
    <li
      className={cn(
        'flex flex-col gap-3 border bg-card p-3.5',
        hifi ? 'rounded-card' : 'rounded-xl',
        active && 'border-foreground/20'
      )}
    >
      <div className="flex items-center gap-2.5">
        <PersonAvatar
          id={id}
          className={cn(
            'size-8 shrink-0',
            active && 'ring-2 ring-foreground ring-offset-2 ring-offset-card'
          )}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{firstName(id)}</p>
          <p className="truncate text-xs text-muted-foreground">
            {active
              ? `Active for ${sorted[0].since}`
              : `${tasks.length} open knot${tasks.length === 1 ? '' : 's'}`}
          </p>
        </div>
      </div>

      {sorted.map((a) => (
        <Doing
          key={a.project + a.part}
          activity={a}
          artifact={artifacts.find((x) => x.id === a.artifact)}
          where={across ? 'project' : a.part !== part ? 'thread' : undefined}
          inThread={!!part && a.part === part}
        />
      ))}

      {tasks.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {tasks.slice(0, SHOWN_TASKS).map((t) => (
            <li key={t.id} className="flex items-start gap-2 text-xs leading-snug">
              <span
                className={cn(
                  'mt-1 size-1.5 shrink-0 rounded-full',
                  t.status === 'prog' ? 'bg-foreground' : 'border border-muted-foreground'
                )}
              />
              <span className="line-clamp-2 min-w-0 flex-1">{t.title}</span>
            </li>
          ))}
          {tasks.length > SHOWN_TASKS && (
            <li className="pl-3.5 text-xs text-muted-foreground">
              {tasks.length - SHOWN_TASKS} more
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

// What they're doing now: the tool, the work shimmering while it runs, where it is, and the artifact they're in, as its
// chip, which opens it. Its corners are concentric with the card's (rounded-card-inner).
function Doing({
  activity: a,
  artifact,
  where,
  inThread
}: {
  activity: Activity
  artifact?: Item
  where?: 'project' | 'thread'
  inThread: boolean
}) {
  const thread = threadOf(a.project, a.part)
  const open = () =>
    artifact &&
    navigate(
      inThread
        ? `/p/${a.project}/t/${thread.id}/artifacts/${artifact.id}`
        : `/p/${a.project}/artifacts/${artifact.id}`
    )
  return (
    <div className="flex items-start gap-2 rounded-card-inner bg-muted px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs leading-snug">
          <span className="shimmer-text">{a.aiDoing ?? a.doing}</span>
        </p>
        <p className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-muted-foreground">
          {a.tool && (
            <span className="inline-flex shrink-0 items-center gap-1">
              {AI_TOOLS.includes(a.tool) && <ToolLogo tool={a.tool} className="size-3" />}
              {a.tool}
            </span>
          )}
          {where && a.tool && <span aria-hidden>·</span>}
          {where && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {where === 'project' && (
                <span title={PROJECTS.find((p) => p.id === a.project)?.name}>
                  <ProjectMark project={a.project} className="size-3.5" />
                </span>
              )}
              <ThreadChip projectId={a.project} part={a.part} className="[&_svg]:size-3.5" />
            </span>
          )}
        </p>
        {artifact && (
          <ArtifactChip artifact={artifact} onOpen={open} className="mt-2 h-6 px-2 text-xs" />
        )}
      </div>
    </div>
  )
}

// Who's on what, for the side column (Keller, Nov 23): the work first, with faces on it. One paper card per artifact
// someone is in right now, on the same gray tray artifacts sit on, with its picture, name and logo, then the faces of
// everyone in it, the tool they're in when it isn't where the artifact lives, and how long. Clicking a card opens the
// artifact's drawer. People who aren't in an artifact come last, in one card, with the thread of their knots. Grouped by
// project when there are several (Today); with a `part` (a thread page) only that thread, and no thread on the rows.
const shortName = (id: string) =>
  (PROJECTS.find((p) => p.id === id)?.name ?? id).replace(/\s*\(.*\)$/, '')
export function WhosOnWhat({
  projects,
  part,
  cap = 4
}: {
  projects: string[]
  part?: string
  cap?: number
}) {
  const allTasks = useAllTasks()
  const artifacts = useArtifactsOf(projects)
  const [expanded, setExpanded] = useState<string[]>([])
  const live = ACTIVITY.filter(
    (a) =>
      a.state === 'active' &&
      projects.includes(a.project) &&
      (!part || a.part === part) &&
      stillHere(a.who)
  )
  const tasks = allTasks.filter(
    (t) =>
      t.status !== 'done' && projects.includes(idOfProject(t.project)) && (!part || t.part === part)
  )

  const groups = projects
    .map((project) => {
      const here = live.filter((a) => a.project === project)
      // The artifacts someone is in, busiest first.
      const inWork = [...new Set(here.map((a) => a.artifact).filter(Boolean) as string[])]
        .map((id) => ({
          artifact: artifacts.find((x) => x.id === id),
          on: here.filter((a) => a.artifact === id)
        }))
        .filter((w): w is { artifact: Item; on: Activity[] } => !!w.artifact)
        .sort((x, y) => y.on.length - x.on.length)
      const inArtifact = new Set(inWork.flatMap((w) => w.on.map((a) => a.who)))
      // Everyone else working here: live in a thread without an artifact, or with open knots.
      const open = tasks.filter((t) => idOfProject(t.project) === project)
      const others = [
        ...new Set([
          ...here.map((a) => a.who),
          ...open.flatMap((t) => [t.owner, ...(t.assignees ?? [])])
        ])
      ]
        .filter((id) => stillHere(id) && !inArtifact.has(id))
        .map((id) => {
          const mine = open.filter((t) => isTheirs(t, id))
          const now = here.find((a) => a.who === id)
          return { id, live: !!now, part: now?.part ?? mine[0]?.part, open: mine.length }
        })
        .filter((o) => o.part)
        .sort((x, y) => Number(y.live) - Number(x.live) || y.open - x.open)
      return { project, inWork, others }
    })
    .filter((g) => g.inWork.length || g.others.length)

  if (!groups.length)
    return <p className="px-1 text-sm text-muted-foreground">No one is working on anything yet.</p>
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ project, inWork, others }) => {
        const all = expanded.includes(project)
        const more = inWork.length > cap || others.length > cap
        const openArtifact = (a: Item) =>
          navigate(
            part
              ? `/p/${project}/t/${threadOf(project, part).id}/artifacts/${a.id}`
              : `/p/${project}/artifacts/${a.id}`
          )
        return (
          <div key={project} className="flex flex-col gap-2">
            {projects.length > 1 && (
              <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                <ProjectMark project={project} className="size-3.5" />
                <span className="text-foreground">{shortName(project)}</span>
              </p>
            )}
            <div className="flex flex-col gap-1 rounded-tray bg-tray p-(--tray-pad)">
              {(all ? inWork : inWork.slice(0, cap)).map(({ artifact: a, on }) => {
                const who = [...new Set(on.map((x) => x.who))]
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => openArtifact(a)}
                    className="flex flex-col gap-2.5 rounded-tray-inner bg-paper p-3 text-left outline-none transition-colors hover:bg-paper/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <ArtifactThumb artifact={a} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-medium">{a.name}</span>
                          <SourceLogo source={a.source} className="size-3.5" />
                        </span>
                        {!part && (
                          <ThreadChip
                            projectId={project}
                            part={a.part}
                            className="text-xs text-muted-foreground [&_svg]:size-3.5"
                          />
                        )}
                      </span>
                    </span>
                    <span className="flex min-w-0 items-center gap-2 text-xs">
                      <ArtifactFaces who={who} tool={on[0].tool} source={a.source} />
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {onItWords(who).names}
                      </span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {on[0].since}
                      </span>
                    </span>
                  </button>
                )
              })}
              {others.length > 0 && (
                <div className="flex flex-col gap-1 rounded-tray-inner bg-paper p-3">
                  <p className="pb-1 text-xs text-muted-foreground">On knots</p>
                  {(all ? others : others.slice(0, cap)).map((o) => (
                    <div key={o.id} className="flex min-w-0 items-center gap-2.5 py-1 text-sm">
                      <PersonAvatar
                        id={o.id}
                        className={cn(
                          'size-5 shrink-0',
                          o.live &&
                            'ring-[1.5px] ring-foreground ring-offset-[1.5px] ring-offset-paper'
                        )}
                      />
                      <span className="shrink-0">{firstName(o.id)}</span>
                      <span className="ml-auto flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        {!part && (
                          <ThreadChip
                            projectId={project}
                            part={o.part!}
                            className="min-w-0 [&_svg]:size-3.5"
                          />
                        )}
                        {o.open > 0 && (
                          <span className="shrink-0 tabular-nums">
                            {part ? `${o.open} open knot${o.open === 1 ? '' : 's'}` : `· ${o.open}`}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {more && (
              <button
                type="button"
                onClick={() =>
                  setExpanded((e) => (all ? e.filter((x) => x !== project) : [...e, project]))
                }
                className="self-start px-1 text-xs text-muted-foreground hover:text-foreground"
              >
                {all ? 'Show less' : 'Show all'}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

// The side column's section: its title, then who's on what.
export function WhosOnWhatSection(props: { projects: string[]; part?: string }) {
  return (
    <section aria-label="Who’s on what" className="flex flex-col gap-2">
      <h2 className="flex h-8 items-center px-1 type-section">Who’s on what</h2>
      <WhosOnWhat {...props} />
    </section>
  )
}
