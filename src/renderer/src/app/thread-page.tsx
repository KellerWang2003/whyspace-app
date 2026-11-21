import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Archive } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Illo } from '@/components/brand/illo/pieces'
import { DECISIONS, reachOf, type Decision, type Project } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useTasks } from '@/lib/work'
import { ThreadArtifacts, artifactMatches } from './artifact-views'
import { DecisionList, DecisionsFooter, decisionMatches } from './decision-list'
import { useLibrary } from './library-state'
import { KnotsWithSide, ProjectEvents, WhoIsOnWhat } from './project-side'
import { ProjectSearch } from './project-search'
import { Count } from './home'
import { TaskList } from './task-list'
import { ThreadIcon, ThreadIconButton, ThreadMenu } from './thread-ui'
import { ThreadToolbarSlot } from './thread-toolbar'
import { intentOf, threadOf, updateThread, useAnyThread, type Thread } from './threads'
import { useAllTasks, useArtifacts } from './work'
import { NeedsFocus, Skipped } from './needs-focus'
import { useNeedsItems, useNeedsQueue } from './needs-model'
import { useTodayRows } from './today-model'

// A thread's own page (Keller, Nov 21, IA refresh): its name and what it's for (its intent, one sentence, editable,
// read by agents over MCP), what needs you here, its knots, and beside them Events, Who's on what and changes from
// other threads. Its decisions and artifacts sit in the Library; their full lists are still pages, under "See all".

export type ThreadTab = 'tasks' | 'decisions' | 'artifacts'

export function ThreadPage({
  project,
  threadId,
  tab,
  sub
}: {
  project: Project
  threadId: string
  tab: ThreadTab
  sub?: string
}) {
  const thread = useAnyThread(project.id, threadId)
  // One search for the thread's tabs; it clears when you go to another thread.
  const [found, setFound] = useState({ id: threadId, q: '' })
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)
  const search = found.id === threadId ? found.q : ''
  const query = search.trim().toLowerCase()
  const allTasks = useAllTasks()
  const artifacts = useArtifacts(project.id)
  const library = useLibrary().open
  if (!thread) {
    return (
      <div className="p-6 sm:p-8">
        <Empty className="border border-dashed py-16">
          <EmptyHeader>
            <Illo name="went-wrong" className="mb-3 h-20" />
            <EmptyTitle>This thread isn’t here anymore</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" variant="outline" onClick={() => navigate(`/p/${project.id}/home`)}>
              Go to Home
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    )
  }
  const tasks = allTasks.filter((t) => t.project === project.id && t.part === thread.part)
  const decisions = DECISIONS.filter((d) => d.project === project.id && d.part === thread.part)
  const mine = artifacts.filter((a) => a.part === thread.part)

  const archivedNote = thread.archived && (
    <div className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-2.5 text-sm">
      <Archive className="size-4 text-muted-foreground" />
      <span className="flex-1">Archived</span>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          updateThread(project.id, thread.id, { archived: false })
          toast(`${thread.name} restored`)
        }}
      >
        Restore
      </Button>
    </div>
  )

  // The full lists, one click from the Library's "See all".
  if (tab !== 'tasks')
    return (
      <>
        <div className="@container min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6 sm:p-8">
            <header className="flex items-center gap-3">
              <h1 className="flex min-w-0 items-baseline gap-2 type-title">
                {tab === 'decisions' ? 'Decisions' : 'Artifacts'}
                <Count
                  n={
                    tab === 'decisions'
                      ? decisions.filter((d) => decisionMatches(d, query)).length
                      : mine.filter((a) => artifactMatches(a, query)).length
                  }
                />
              </h1>
              <div className="ml-auto">
                <ProjectSearch
                  label={`Search ${thread.name}`}
                  value={search}
                  onChange={(q) => setFound({ id: threadId, q })}
                />
              </div>
            </header>
            {archivedNote}
            {tab === 'decisions' ? (
              <DecisionList
                key={thread.id}
                projectId={project.id}
                decisions={decisions}
                thread={thread}
                search={search}
              />
            ) : (
              <ThreadArtifacts
                key={thread.id}
                projectId={project.id}
                thread={thread}
                selectedId={sub}
                search={search}
              />
            )}
          </div>
        </div>
        {tab === 'decisions' && <DecisionsFooter />}
      </>
    )

  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 pt-8 pb-10 sm:px-10">
        <div className="flex flex-col gap-2">
          {/* The icon's button pulls left so the icon itself lines up with the knots below. */}
          <header className="flex items-center gap-2.5">
            <ThreadIconButton projectId={project.id} thread={thread} className="-mr-1 -ml-1.5" />
            <h1 className="min-w-0 truncate type-title">{thread.name}</h1>
            <ThreadMenu projectId={project.id} thread={thread} />
          </header>
          <Intent projectId={project.id} thread={thread} />
        </div>
        {archivedNote}
        <KnotsWithSide
          stacked={library}
          knots={
            // Needs you sits in the main column above the knots (Keller, Nov 21), not in the side column.
            <div className="flex flex-col gap-8">
              <ThreadNeeds project={project} thread={thread} />
              <section aria-labelledby="knots" className="flex flex-col gap-3">
                <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
                  <h2 id="knots" className="type-section">
                    Knots
                  </h2>
                  {/* The knots' own controls (filter, New knot) land here. */}
                  <div ref={setToolbar} className="flex flex-1 items-center gap-2" />
                </div>
                <ThreadToolbarSlot.Provider value={toolbar}>
                  <TaskList key={thread.id} projectId={project.id} tasks={tasks} thread={thread} />
                </ThreadToolbarSlot.Provider>
              </section>
            </div>
          }
          side={(wide) => (
            <>
              <ProjectEvents project={project} />
              <WhoIsOnWhat project={project} part={thread.part} wide={wide} />
              <FromOtherThreads project={project} thread={thread} />
            </>
          )}
        />
      </div>
    </div>
  )
}

function Block({
  title,
  icon,
  count,
  aside,
  children
}: {
  title: string
  icon?: ReactNode
  count?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 className="flex items-center gap-1.5 type-section">
          {icon}
          {title}
          {count !== undefined && (
            <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
          )}
        </h2>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

// Today's Needs you, kept to the decisions in this thread: the same items and answers, one at a time. Its header
// matches the Knots' below it.
function ThreadNeeds({ project, thread }: { project: Project; thread: Thread }) {
  const { openDecision } = useStore()
  const rows = useTodayRows().filter(
    (r) => r.kind === 'decide' && r.project === project.id && r.decision.part === thread.part
  )
  const queue = useNeedsQueue(useNeedsItems(rows))
  if (!queue.current && !queue.skipped.length) return null
  return (
    <section aria-labelledby="needs" className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-2">
        <h2 id="needs" className="flex items-center gap-1.5 type-section">
          Needs you
          {queue.current && (
            <span className="font-normal text-muted-foreground tabular-nums">
              {queue.pos} of {queue.total}
            </span>
          )}
        </h2>
        <div className="ml-auto">
          <Skipped queue={queue} compact />
        </div>
      </div>
      <NeedsFocus
        compact
        queue={queue}
        onOpen={({ row }) => row.kind === 'decide' && openDecision(row.decision.id)}
      />
    </section>
  )
}

// Decisions made in other threads that changed this thread's work and still need an update here. Beside the knots.
function FromOtherThreads({ project, thread }: { project: Project; thread: Thread }) {
  const { openDecision } = useStore()
  const reachTasks = useTasks()

  const upstream: { d: Decision; what: string }[] = []
  for (const d of DECISIONS) {
    if (d.project !== project.id || d.part === thread.part) continue
    const hits = reachOf(d.id, reachTasks).filter(
      (r) => r.needsUpdate && r.artifact.part === thread.part
    )
    if (hits.length)
      upstream.push({ d, what: [...new Set(hits.map((r) => r.artifact.name))].join(', ') })
  }

  if (!upstream.length) return null
  return (
    <Block title="From other threads" count={upstream.length}>
      <ul className="space-y-2.5">
        {upstream.map(({ d, what }) => (
          <li key={d.id}>
            <button
              onClick={() => openDecision(d.id)}
              className="flex w-full items-start gap-2 text-left"
            >
              <ThreadIcon thread={threadOf(project.id, d.part)} className="mt-[3px]" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm leading-snug hover:underline">{d.title}</span>
                <span className="block truncate text-xs text-muted-foreground">Update {what}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Block>
  )
}

// What the thread is for, in one sentence the team wrote, under its name. Click to change it.
function Intent({ projectId, thread }: { projectId: string; thread: Thread }) {
  const intent = intentOf(thread)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(intent ?? '')
  const save = () => {
    const next = draft.trim()
    if (next !== (intent ?? '')) {
      updateThread(projectId, thread.id, { intent: next })
      toast('Intent saved')
    }
    setEditing(false)
  }
  return (
    <>
      {editing ? (
        <Textarea
          autoFocus
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              save()
            }
            if (e.key === 'Escape') {
              setDraft(intent ?? '')
              setEditing(false)
            }
          }}
          aria-label="Intent"
          placeholder="What is this thread for?"
          className="min-h-0 max-w-2xl resize-none type-prose"
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft(intent ?? '')
            setEditing(true)
          }}
          title="Edit"
          className={cn(
            'max-w-2xl self-start rounded-md text-left type-prose text-muted-foreground hover:bg-muted/60',
            !intent && 'opacity-70'
          )}
        >
          {intent ?? 'What is this thread for?'}
        </button>
      )}
    </>
  )
}
