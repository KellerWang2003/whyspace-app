import { useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatusIcon } from '@/components/app/status-badge'
import { againstWords } from '@/components/decisions/decision-card'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useGoesAgainst, useWithdrawn } from '@/lib/work'
import { DECISIONS, ME, PEOPLE, useDataVersion, type Decision, type Project } from '@/lib/workspace'
import { isNewToMe, sinceOf, useSeen } from './caught-model'
import { ContextCard } from './context-card'
import { useContextDoc } from './context-docs'
import { pigmentOf } from './hifi-model'
import { LatestUpdates, hasUpdates, updatesOf } from './latest-updates'
import { ThreadIcon } from './thread-ui'
import { threadOf } from './threads'
import { useSummarySince } from './updates-summary'
import { useAllTasks, useArtifacts } from './work'

// Where it stands (Keller, Dec 8): the project's context doc in full, with its newest decisions and their why under
// it. It takes Latest updates' place on a project's Home when the project is new to you (you were just added to it,
// app/caught-model.ts) and when nothing is new since you last marked it as seen, and the two never show together:
// where it stands already holds everything Latest updates would. Its X puts it away until Whyspace writes the doc
// again, and Latest updates takes the spot back. It never counts anything as seen: only Mark as seen does.

const KEY = 'whyspace.where-it-stands'
// The doc version you put away, per project, for the person signed in on this computer.
let cache: { id: string; away: Record<string, number> } | null = null
let version = 0
const watchers = new Set<() => void>()
const subscribe = (w: () => void): (() => void) => {
  watchers.add(w)
  return () => watchers.delete(w)
}

function awayOf(): Record<string, number> {
  if (!ME.id) return {}
  if (cache?.id !== ME.id) {
    let away: Record<string, number> = {}
    try {
      const v = JSON.parse(localStorage.getItem(`${KEY}.${ME.id}`) ?? 'null')
      if (v && typeof v === 'object') away = v as Record<string, number>
    } catch {
      // Unreadable: nothing was put away.
    }
    cache = { id: ME.id, away }
  }
  return cache.away
}

/** Puts a project's Where it stands away until its doc is written again. */
export function putAway(projectId: string, docNumber: number): void {
  if (!ME.id) return
  const away = { ...awayOf(), [projectId]: docNumber }
  cache = { id: ME.id, away }
  try {
    localStorage.setItem(`${KEY}.${ME.id}`, JSON.stringify(away))
  } catch {
    // Storage blocked: it stays away until the page reloads.
  }
  version += 1
  watchers.forEach((w) => w())
}

/** Whether you put a project's Where it stands away, at any version of its doc. */
export const wasPutAway = (projectId: string): boolean => projectId in awayOf()

export const usePutAway = (): Record<string, number> => {
  useSyncExternalStore(subscribe, () => version)
  return awayOf()
}

/**
 * What leads a project's Home: where it stands, when the project is new to you or nothing is new, otherwise Latest
 * updates. A thread's Home (its Thread filter on) always shows that thread's Latest updates.
 */
export function HomeLead({ project, part }: { project: Project; part?: string }) {
  useDataVersion()
  useSeen()
  const since = useSummarySince('home', project.id, sinceOf(project.id))
  const artifacts = useArtifacts(project.id)
  const tasks = useAllTasks()
  const { doc } = useContextDoc(project.id)
  const away = usePutAway()
  const newToYou = isNewToMe(project.id)
  const quiet = !hasUpdates(updatesOf(project.id, since, artifacts, tasks))
  const number = doc?.body ? doc.number : 0
  if (!part && number > 0 && away[project.id] !== number && (newToYou || quiet))
    return (
      <WhereItStands
        project={project}
        quiet={!newToYou}
        onDismiss={() => putAway(project.id, number)}
      />
    )
  return <LatestUpdates project={project} part={part} />
}

/** The section: its heading (with "Nothing new since you were last here" when that's why it shows), the context doc,
 * and the newest decisions. */
export function WhereItStands({
  project,
  quiet,
  onDismiss
}: {
  project: Project
  quiet: boolean
  onDismiss?: () => void
}) {
  return (
    <>
      <section aria-labelledby="where-it-stands" className="flex flex-col gap-3">
        <div className="flex min-h-8 items-center gap-3">
          <h2 id="where-it-stands" className="type-section">
            Where it stands
          </h2>
          {quiet && (
            <span className="text-sm text-muted-foreground">
              Nothing new since you were last here
            </span>
          )}
          {onDismiss && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="-mr-2 ml-auto shrink-0 text-muted-foreground"
              aria-label="Close where it stands"
              onClick={onDismiss}
            >
              <X />
            </Button>
          )}
        </div>
        <ContextCard project={project} />
      </section>
      <NewestDecisions project={project} />
    </>
  )
}

const NEWEST = 5

/** The project's newest decisions with their why, under where it stands, and the way to all of them. */
function NewestDecisions({ project }: { project: Project }) {
  const withdrawn = useWithdrawn()
  const against = useGoesAgainst()
  const { openDecision } = useStore()
  const all = DECISIONS.filter((d) => d.project === project.id && !withdrawn(d)).sort(
    (a, b) => b.at.localeCompare(a.at) || b.loggedAt.localeCompare(a.loggedAt)
  )
  if (!all.length) return null
  return (
    <section aria-labelledby="newest-decisions" className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-3">
        <h2 id="newest-decisions" className="type-section">
          Decisions
        </h2>
        <span className="text-sm text-muted-foreground tabular-nums">{all.length}</span>
        <Button
          variant="ghost"
          size="sm"
          className="-mr-2 ml-auto text-muted-foreground"
          onClick={() => navigate(`/p/${project.id}/decisions`)}
        >
          All decisions
        </Button>
      </div>
      <div className="rounded-tray bg-tray p-(--tray-pad)">
        <ul className="flex flex-col rounded-tray-inner bg-paper p-1.5">
          {all.slice(0, NEWEST).map((d, i) => (
            <li
              key={d.id}
              className={cn(
                i > 0 &&
                  'relative before:absolute before:inset-x-3 before:top-0 before:border-t before:border-border'
              )}
            >
              <DecisionLine
                project={project}
                decision={d}
                against={against(d)}
                onOpen={() => openDecision(d.id)}
              />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

// One decision: its mark and title, its why (or what it goes against, in the mark's place), and its thread, who and
// when.
function DecisionLine({
  project,
  decision: d,
  against,
  onOpen
}: {
  project: Project
  decision: Decision
  against?: Decision
  onOpen: () => void
}) {
  const thread = d.part ? threadOf(project.id, d.part) : undefined
  const who = PEOPLE[d.owner]?.name ?? d.by
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full flex-col gap-1 rounded-card-inner px-3 py-3 text-left outline-none hover:bg-muted focus-ring"
    >
      <span className="flex items-center gap-2 font-medium">
        {/* A decision that goes against another says so in its mark's place (Keller, Dec 8). */}
        {against ? (
          <span aria-hidden className="w-3.5 shrink-0" />
        ) : (
          <StatusIcon status={d.status} className="size-3.5 shrink-0" />
        )}
        <span className="min-w-0">{d.title}</span>
      </span>
      {against ? (
        <span className="pl-5.5 text-sm text-muted-foreground">
          <span className="text-rose-ink">Goes against</span> {againstWords(against, true)}
        </span>
      ) : (
        d.why && <span className="pl-5.5 text-sm text-muted-foreground">{d.why}</span>
      )}
      <span className="flex min-w-0 items-center gap-1.5 pl-5.5 text-xs text-muted-foreground">
        {thread && (
          <>
            <ThreadIcon thread={thread} className="size-3" style={{ color: pigmentOf(thread) }} />
            <span className="truncate">{thread.name}</span>
            <span aria-hidden>·</span>
          </>
        )}
        <span className="truncate">{[who, d.when].filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  )
}
