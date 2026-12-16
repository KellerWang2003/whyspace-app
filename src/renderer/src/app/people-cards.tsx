import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArtifactThumb, RowBody, threadTintOf } from '@/components/app/artifact-card'
import { SourceLogo } from '@/components/app/source-logo'
import { ToolLogo } from '@/components/app/tool-logo'
import { projectWash, useProjectIcon } from '@/components/app/project-icon'
import { ProjectMark } from '@/components/app/project-mark'
import { Face, TypingDots, personName } from '@/components/app/presence'
import { hostingOf } from '@/lib/artifact-sources'
import { ACTIVITY, ME, PROJECTS, stillHere, type Activity } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import { SIDE_CARD } from './project-side'
import { openArtifact } from './artifact-open'
import { ThreadIcon } from './thread-ui'
import { threadOf } from './threads'
import { useArtifactsOf, type Item } from './work'

// Who's on what (Keller, Dec 5): a side card like Events, with the same corners and gray. In it, one paper card per
// person working right now: their face, their name and three dots while they work, then what they're on, one
// artifact row each, lined up under their name. No hairline (Keller, Dec 5). Three show, then "Show N more". Only people working now show: if someone shows, they're working
// (Keller, Dec 4). A thread's page shows that thread's, a project's Home the project's, Today all of yours.
// Projects first (Keller, Dec 10): one card per project on a light wash of its color, with its mark and name, and in
// it a paper card for each person working there. The AI tools a person is in sit once as logos beside their name.
// Work that isn't in an artifact still has a picture: its AI tool's logo on the thread's wash (WorkThumb).
// Each row is one line: a sentence too long for it fades out at its end and slides into view on hover (SlideText).
// The line under it says its thread and, when they're in more than one tool, which tool.

const SHOWN = 3

type OnRow = { activity: Activity; artifact?: Item }

// Where a piece of work is, as far as the card doesn't already say: its thread, unless the page is the thread's.
type WhereOf = (a: Activity) => string | undefined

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
  // The projects in the order their newest work comes (ACTIVITY is newest first).
  const shown = [...new Set(live.map((a) => a.project))]
  const where: WhereOf = (a) => (!part && a.part ? threadOf(a.project, a.part).name : undefined)
  if (!shown.length)
    return (
      <p className="px-3.5 pb-3.5 text-sm text-muted-foreground">
        No one is working on anything yet.
      </p>
    )
  return (
    <div className="flex flex-col gap-(--side-inner-pad)">
      {shown.map((project) => (
        <ProjectCard
          key={project}
          project={project}
          doing={live.filter((a) => a.project === project)}
          artifacts={artifacts}
          where={where}
        />
      ))}
    </div>
  )
}

// One project's card (Keller, Dec 10): on a light wash of its color, its mark and name, then a paper card for each
// person working in it, your teammates first and you last.
export function ProjectCard({
  project,
  doing,
  artifacts,
  where
}: {
  project: string
  doing: Activity[]
  artifacts: Item[]
  where?: WhereOf
}) {
  const { color } = useProjectIcon(project)
  const name = PROJECTS.find((p) => p.id === project)?.name ?? 'Project'
  const people = [...new Set(doing.map((a) => a.who))].sort(
    (x, y) => Number(x === ME.id) - Number(y === ME.id)
  )
  return (
    <div
      className="flex flex-col gap-(--side-inner-pad) rounded-side-inner p-(--side-inner-pad)"
      style={{
        backgroundColor: `color-mix(in oklch, ${projectWash(color)} var(--whos-on-tint), var(--color-paper))`
      }}
    >
      <div className="flex h-9 min-w-0 items-center gap-2 px-2.5">
        <ProjectMark project={project} className="size-5 shrink-0" />
        <span className="truncate text-sm font-semibold">{name}</span>
      </div>
      {people.map((id) => (
        <PersonCard
          key={id}
          id={id}
          doing={doing.filter((a) => a.who === id)}
          artifacts={artifacts}
          where={where}
        />
      ))}
    </div>
  )
}

// A person on their own paper card, inside their project's: their face, name and dots, the AI tools they're in as
// logos at the right, then what they're on.
export function PersonCard({
  id,
  doing,
  artifacts,
  where
}: {
  id: string
  doing: Activity[]
  artifacts: Item[]
  where?: WhereOf
}) {
  const [all, setAll] = useState(false)
  const rows = rowsOf(doing, artifacts)
  const shown = all ? rows : rows.slice(0, SHOWN)
  const tools = [...new Set(doing.flatMap((a) => (a.tool ? [a.tool] : [])))]
  return (
    <div className="flex flex-col rounded-side-row bg-paper p-(--side-inner-pad)">
      <div className="flex h-10 min-w-0 items-center gap-2.5 px-2.5">
        <Face id={id} />
        <span className="truncate text-sm font-medium">{personName(id)}</span>
        <TypingDots />
        {tools.length > 0 && (
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {tools.map((t) => (
              <span
                key={t}
                title={t}
                className="flex size-5.5 items-center justify-center rounded-md border bg-paper"
              >
                <ToolLogo tool={t} className="size-3" />
              </span>
            ))}
          </span>
        )}
      </div>
      {shown.map((r, i) => (
        <OnItRow
          key={r.artifact?.id ?? `doing-${i}`}
          row={r}
          where={where?.(r.activity)}
          tool={tools.length > 1}
        />
      ))}
      {rows.length > shown.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="flex rounded-side-person-row py-1.5 pr-2.5 pl-12 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-ring"
        >
          Show {rows.length - shown.length} more
        </button>
      )}
    </div>
  )
}

// A row's sentence on one line (Keller, Dec 10). When it doesn't fit, its end fades out, and resting the pointer on
// the row, or reaching it with the keyboard, slides the rest into view at an even reading pace, then back when you
// leave. With reduced motion it stays put, and the whole sentence is in its tooltip.
function SlideText({ text }: { text: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const [by, setBy] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setBy(Math.max(0, el.scrollWidth - el.clientWidth))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [text])
  return (
    <span
      ref={box}
      title={by ? text : undefined}
      className={cn(
        'block overflow-hidden whitespace-nowrap',
        by > 0 && 'mask-r-from-80% group-hover/row:mask-none group-has-focus-visible/row:mask-none'
      )}
      style={
        { '--slide-by': `-${by}px`, '--slide-time': `${Math.max(1, by / 60)}s` } as CSSProperties
      }
    >
      <span
        className={cn(
          'inline-block transition-transform duration-300 ease-out motion-reduce:transition-none',
          by > 0 &&
            'group-hover/row:translate-x-(--slide-by) group-hover/row:delay-300 group-hover/row:duration-(--slide-time) group-hover/row:ease-linear group-has-focus-visible/row:translate-x-(--slide-by) group-has-focus-visible/row:duration-(--slide-time) group-has-focus-visible/row:ease-linear motion-reduce:group-hover/row:translate-x-0 motion-reduce:group-has-focus-visible/row:translate-x-0'
        )}
      >
        {text}
      </span>
    </span>
  )
}

// The tool is named only when they're in more than one: in one, its logo beside their name already says it.
function OnItRow({
  row: { activity: a, artifact },
  where,
  tool
}: {
  row: OnRow
  where?: string
  tool: boolean
}) {
  const logo = artifact && hostingOf(artifact) !== 'hosted' ? artifact.source : undefined
  const meta =
    [where, tool ? a.tool : undefined].filter(Boolean).join(' · ') ||
    (artifact && !a.tool ? 'Editing' : undefined)
  const open = artifact ? () => openArtifact(artifact.id) : undefined
  return (
    <RowBody
      pic={artifact ? <ArtifactThumb artifact={artifact} /> : <WorkThumb activity={a} />}
      mark={logo && <SourceLogo source={logo} className="size-3.5" />}
      name={<SlideText text={artifact?.name ?? a.aiDoing ?? a.doing} />}
      meta={meta && <span className="text-xs text-muted-foreground">{meta}</span>}
      inset="pl-12"
      onOpen={open}
      label={artifact?.name}
      className={cn(
        'rounded-side-person-row [&>button]:rounded-side-person-row',
        !open && 'hover:bg-transparent'
      )}
    />
  )
}

// The picture for work that isn't in an artifact (Keller, Dec 16): the artifact picture's tile, on its thread's
// wash, with the AI tool it's in at its middle, so every row has a picture. Work in Whyspace itself shows its thread.
function WorkThumb({ activity: a }: { activity: Activity }) {
  return (
    <span
      className="flex h-10 w-14 shrink-0 items-center justify-center rounded-picture border bg-thread-tray"
      style={threadTintOf(a.project, a.part)}
    >
      {a.tool ? (
        <ToolLogo tool={a.tool} className="size-4" />
      ) : (
        <ThreadIcon thread={threadOf(a.project, a.part)} className="size-4" />
      )}
    </span>
  )
}

// The side column's card: its title, like Events', then who's on what.
export function WhosOnWhatSection({
  className,
  ...props
}: {
  projects: string[]
  part?: string
  className?: string
}) {
  return (
    <section
      aria-label="Who’s on what"
      className={cn('flex flex-col', SIDE_CARD, 'p-(--side-inner-pad)', className)}
    >
      <h2 className="mx-3.5 mt-3.5 mb-3 flex h-8 items-center type-section">Who’s on what</h2>
      <WhosOnWhat {...props} />
    </section>
  )
}
