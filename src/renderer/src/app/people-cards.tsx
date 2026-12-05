import { useState } from 'react'
import { SourceLogo } from '@/components/app/source-logo'
import { Face, TypingDots, personName } from '@/components/app/presence'
import { hostingOf } from '@/lib/artifact-sources'
import { ACTIVITY, ME, stillHere, type Activity } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { SIDE_CARD } from './project-side'
import { threadOf } from './threads'
import { useArtifactsOf, type Item } from './work'

// Who's on what (Keller, Dec 5): a side card like Events, with the same corners and gray. In it, one paper card per
// person working right now: their face, their name and three dots while they work, a hairline, then what they're on,
// one row each, the AI tool they're in said under it. The rows' marks hang to the left, so every name lines up under
// the person's. Three show, then "Show N more". Only people working now show: if someone shows, they're working
// (Keller, Dec 4). A thread's page shows that thread's, a project's Home the project's, Today all of yours.

const SHOWN = 3

type OnRow = { activity: Activity; artifact?: Item }

// One row per artifact they're on (the newest activity on it wins), and one for work that isn't in an artifact.
function rowsOf(doing: Activity[], artifacts: Item[]): OnRow[] {
  const seen = new Set<string>()
  const rows: OnRow[] = []
  for (const activity of doing) {
    const artifact = artifacts.find((x) => x.id === activity.artifact)
    if (artifact) {
      if (seen.has(artifact.id)) continue
      seen.add(artifact.id)
    }
    rows.push({ activity, artifact })
  }
  return rows
}

export function WhosOnWhat({ projects, part }: { projects: string[]; part?: string }) {
  const artifacts = useArtifactsOf(projects)
  const live = ACTIVITY.filter(
    (a) =>
      a.state === 'active' &&
      projects.includes(a.project) &&
      (!part || a.part === part) &&
      stillHere(a.who)
  )
  // Your teammates first, you last.
  const people = [...new Set(live.map((a) => a.who))].sort(
    (x, y) => Number(x === ME.id) - Number(y === ME.id)
  )
  if (!people.length)
    return (
      <p className="px-3.5 pb-3.5 text-sm text-muted-foreground">
        No one is working on anything yet.
      </p>
    )
  return (
    <div className="flex flex-col gap-(--side-inner-pad)">
      {people.map((id) => (
        <PersonCard
          key={id}
          id={id}
          doing={live.filter((a) => a.who === id)}
          artifacts={artifacts}
          inThread={!!part}
        />
      ))}
    </div>
  )
}

// A person on their own paper card.
export function PersonCard({
  id,
  doing,
  artifacts,
  inThread = false
}: {
  id: string
  doing: Activity[]
  artifacts: Item[]
  // Beside a thread an artifact opens in that thread.
  inThread?: boolean
}) {
  const [all, setAll] = useState(false)
  const rows = rowsOf(doing, artifacts)
  const shown = all ? rows : rows.slice(0, SHOWN)
  return (
    <div className="flex flex-col rounded-side-inner border bg-paper p-(--side-inner-pad)">
      <div className="flex h-11 min-w-0 items-center gap-2.5 px-2.5">
        <Face id={id} />
        <span className="truncate text-sm font-medium">{personName(id)}</span>
        <TypingDots />
      </div>
      <div className="mx-2.5 mb-1 h-px bg-border" />
      {shown.map((r, i) => (
        <OnItRow key={r.artifact?.id ?? `doing-${i}`} row={r} inThread={inThread} />
      ))}
      {rows.length > shown.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="flex rounded-side-row py-1.5 pr-2.5 pl-12 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-ring"
        >
          Show {rows.length - shown.length} more
        </button>
      )}
    </div>
  )
}

// What they're on: its tool's logo hanging to the left of its name, then the AI tool they're in and for how long.
function OnItRow({ row: { activity: a, artifact }, inThread }: { row: OnRow; inThread: boolean }) {
  const logo = artifact && hostingOf(artifact) !== 'hosted' ? artifact.source : undefined
  const open = artifact
    ? () =>
        navigate(
          inThread
            ? `/p/${a.project}/t/${threadOf(a.project, a.part).id}/artifacts/${artifact.id}`
            : `/p/${a.project}/artifacts/${artifact.id}`
        )
    : undefined
  const body = (
    <>
      <span className="flex h-5 w-12 shrink-0 items-center justify-end pr-1.5">
        {logo && <SourceLogo source={logo} className="size-3.5" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm">{artifact?.name ?? a.aiDoing ?? a.doing}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{a.tool ? `In ${a.tool}` : 'Editing'}</span>
          <span className="ml-auto shrink-0 pl-2 tabular-nums">{a.since}</span>
        </span>
      </span>
    </>
  )
  const row = 'flex w-full min-w-0 items-start rounded-side-row py-1.5 pr-2.5 text-left'
  if (!open) return <div className={row}>{body}</div>
  return (
    <button
      type="button"
      onClick={open}
      className={cn(row, 'outline-none transition-colors hover:bg-muted focus-ring')}
    >
      {body}
    </button>
  )
}

// The side column's card: its title, like Events', then who's on what.
export function WhosOnWhatSection(props: { projects: string[]; part?: string }) {
  return (
    <section
      aria-label="Who’s on what"
      className={cn('flex flex-col', SIDE_CARD, 'p-(--side-inner-pad)')}
    >
      <h2 className="mx-3.5 mt-3.5 mb-3 flex h-8 items-center type-section">Who’s on what</h2>
      <WhosOnWhat {...props} />
    </section>
  )
}
