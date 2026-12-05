import { ArtifactTile } from '@/components/app/artifact-card'
import { Face, TypingDots, personName } from '@/components/app/presence'
import { ACTIVITY, ME, stillHere, type Activity } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { useScrollFade } from '@/lib/use-scroll-fade'
import { threadOf } from './threads'
import { useArtifactsOf, type Item } from './work'

// Who's on what (Keller, Dec 5, one card system): one card per person working right now. Their face and name, the AI
// tool they're in said in words, and three dots while they work. Under it, what they're on as the small tiles, in a
// line that scrolls sideways and runs to the card's edge. Only people working now show: if someone shows, they're
// working (Keller, Dec 4). A thread's page shows that thread's, a project's Home the project's, Today all of yours.

// Two of the same artifact show once: the newest activity on it wins.
function tilesOf(doing: Activity[], artifacts: Item[]) {
  const seen = new Map<string, { artifact: Item; activity: Activity }>()
  for (const activity of doing) {
    const artifact = artifacts.find((x) => x.id === activity.artifact)
    if (artifact && !seen.has(artifact.id)) seen.set(artifact.id, { artifact, activity })
  }
  return [...seen.values()]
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
    return <p className="px-1 text-sm text-muted-foreground">No one is working on anything yet.</p>
  return (
    <div className="flex flex-col gap-2">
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

// A person in their own card. Its corner wraps the tiles' corners: the card's radius, its 1px border and 12px in.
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
  const fade = useScrollFade<HTMLDivElement>()
  const tool = doing.find((a) => a.tool)?.tool
  const tiles = tilesOf(doing, artifacts)
  const open = ({ artifact, activity }: { artifact: Item; activity: Activity }) =>
    navigate(
      inThread
        ? `/p/${activity.project}/t/${threadOf(activity.project, activity.part).id}/artifacts/${artifact.id}`
        : `/p/${activity.project}/artifacts/${artifact.id}`
    )
  return (
    <div className="flex min-w-0 flex-col gap-2.5 overflow-hidden rounded-person-card border bg-paper p-(--person-card-pad)">
      <div className="flex min-w-0 items-center gap-2.5 px-1">
        <Face id={id} />
        <span className="truncate text-sm font-medium">{personName(id)}</span>
        {tool && <span className="truncate text-xs text-muted-foreground">In {tool}</span>}
        <TypingDots />
      </div>
      {tiles.length > 0 ? (
        <div
          ref={fade}
          className="scroll-fade -mr-(--person-card-pad) flex gap-2 overflow-x-auto pr-(--person-card-pad)"
        >
          {tiles.map((t) => (
            <ArtifactTile
              key={t.artifact.id}
              artifact={t.artifact}
              small
              faces={false}
              onOpen={() => open(t)}
            />
          ))}
        </div>
      ) : (
        <p className="truncate px-1 text-xs text-muted-foreground">
          {doing[0].aiDoing ?? doing[0].doing}
        </p>
      )}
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
