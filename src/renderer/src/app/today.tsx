import { platform } from '@/lib/platform'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  CalendarDays,
  Check,
  ChevronRight,
  Copy,
  Mail,
  MailOpen,
  Plus,
  RotateCcw,
  X
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import {
  Sheet,
  SheetColumn,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { AppShell } from '@/components/app/app-shell'
import { DecisionCard, DecisionMention } from '@/components/decisions/decision-card'
import { PersonAvatar } from '@/components/app/person'
import { TaskSheet, TasksView } from '@/components/app/tasks'
import {
  ARTIFACTS,
  DECISIONS,
  ME,
  MY_PROJECTS,
  PEOPLE,
  SESSIONS,
  useDataVersion,
  type InboxItem,
  type InboxKind,
  type Task
} from '@/lib/workspace'
import { useRoute } from '@/lib/router'
import { openArtifact } from './artifact-open'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ArtifactChip } from '@/components/app/artifact-card'
import { fmtDay } from '@/components/app/calendar/events'
import { ComingUp } from './coming-up'
import { Calendar } from '@/components/app/calendar/calendar'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { todayNumber } from '@/lib/days'
import { navigate } from '@/lib/router'
import { NeedsList, Skipped } from './needs-focus'
import { ToolsPanel } from './needs-tools'
import { WhosOnWhatSection } from './people-cards'
import { MAIN_COLUMN, SIDE_CARD, SideColumn } from './project-side'
import { SureMark } from './sure-mark'
import { useNeedsItems, useNeedsQueue, type NeedsItem } from './needs-model'
import { InboxWhere } from './where'
import { itemOf, useAllTasks } from './work'
import { useHandledLines, useTodayStack, type Line } from './today-model'
import { closeToolsPanel, openToolsPanel, useToolNews } from './tools-model'
import { toastUndo } from './undo'
import { Illo } from '@/components/brand/illo/pieces'
import { YourProjects, useToCatchUp } from './your-projects'

// Today: the page after signing in. It reads like a recap: what needs you, your knots, who's working
// on what across your projects, then what was handled (by you and by your Duet). Someone who just joined a team
// first sees the projects they haven't caught up on (app/your-projects.tsx).
// Needs you shows one thing at a time, answered in place; its sentence opens the detail as a side peek.
// What your AI tools logged waits there too, in one card, and the panel it opens has its own link
// (#/today/ai-tools, app/needs-tools.tsx).

const KIND_LABEL: Record<InboxKind, string> = {
  review: 'Decision review',
  change: 'Project update',
  alert: 'Possible misalignment',
  invite: 'Meeting invitation',
  mention: 'Mention'
}
const labelOf = (item: InboxItem) =>
  item.need === 'do' ? 'Do' : item.need === 'decide' ? 'Decide' : KIND_LABEL[item.kind]
const isMine = (t: Task) => t.owner === ME.id || !!t.assignees?.includes(ME.id)

export function Today() {
  useDataVersion()
  const { openDecision, patchTask, setInboxRead, current, setNewProjectOpen } = useStore()
  const [, view] = useRoute()
  const rows = useTodayStack()
  const lines = useHandledLines()
  const tasks = useAllTasks()
  useToolNews()
  const queue = useNeedsQueue(useNeedsItems(rows))
  const toCatchUp = useToCatchUp()
  const mine = tasks.filter(isMine)
  const [peekId, setPeekId] = useState<string | null>(null)
  // The date in the header, read once when Today opens.
  const [now] = useState(() => Date.now())
  const [taskId, setTaskId] = useState<string | null>(null)
  const openTask = tasks.find((t) => t.id === taskId)
  const peek = (item: InboxItem) => {
    setInboxRead(item.id, true)
    setPeekId(item.id)
  }
  const peeked = [
    ...rows.flatMap((r) => ('item' in r && r.item ? [r.item] : [])),
    ...lines.flatMap((l) => (l.item ? [l.item] : []))
  ].find((i) => i.id === peekId)
  const empty = MY_PROJECTS.length === 0
  // With no projects yet, Today is the way to start the first (Keller, Dec 6): its lanes wait until there's
  // something in them. Starting a project is for members of the workspace.
  const quiet = empty && !queue.current && !queue.skipped.length
  const canStart = !current?.limited

  // What an item's sentence opens: the update behind it, the decision, the conversation or the task.
  const openItem = ({ row: r }: NeedsItem) => {
    if (r.kind === 'tools') return openToolsPanel()
    // A meeting's card opens its notes in Granola.
    if (r.kind === 'meeting')
      return platform.openExternal(`https://notes.granola.ai/d/${encodeURIComponent(r.meeting.id)}`)
    if (r.kind === 'asked') return r.line.decision ? openDecision(r.line.decision) : undefined
    if (r.kind === 'decide') return r.item ? peek(r.item) : openDecision(r.decision.id)
    if (r.kind === 'invite') return peek(r.item)
    return r.item ? peek(r.item) : setTaskId(r.task.id)
  }

  const line = (l: Line) => (
    <li key={l.id}>
      <button
        type="button"
        onClick={() =>
          l.decision
            ? openDecision(l.decision)
            : l.item
              ? peek(l.item)
              : l.task && setTaskId(l.task.id)
        }
        className="flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left text-sm hover:bg-muted/50"
      >
        {l.who ? (
          <PersonAvatar id={l.who} agent={l.agent} className="size-5" />
        ) : (
          <span className="size-5" />
        )}
        <span className="min-w-0 flex-1 truncate">{l.text}</span>
        {l.sure && <SureMark sure={l.sure} />}
        <span className="w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
          {l.when}
        </span>
      </button>
    </li>
  )
  const open = lines.filter((l) => l.day !== 'earlier')
  const earlier = lines.filter((l) => l.day === 'earlier')

  return (
    <AppShell crumbs={[{ label: 'Today' }]}>
      {view === 'calendar' ? (
        <div className={cn('flex min-h-0 flex-1 flex-col gap-6', MAIN_COLUMN, 'max-w-none')}>
          <TodayHeader now={now} view="calendar" />
          <Calendar today={todayNumber()} title={null} tall />
        </div>
      ) : (
      <div className="flex min-h-0 flex-1 flex-col @5xl/page:flex-row">
        <div className="min-w-0 flex-1 @5xl/page:overflow-y-auto">
          <div className={cn('relative gap-12', MAIN_COLUMN)}>
            <TodayHeader now={now} view={MOCK_B ? 'today' : undefined} />

            <YourProjects projects={toCatchUp} />

            <YourProjects projects={toCatchUp} />

            {!quiet && (
              <Lane
                title="Needs you"
                count={queue.queue.length ? String(queue.queue.length) : undefined}
                aside={<Skipped queue={queue} />}
                className={queue.current ? undefined : 'gap-3'}
              >
                <NeedsList queue={queue} onOpen={openItem} />
              </Lane>
            )}

            {mine.length > 0 && (
              <Collapsible defaultOpen className="flex flex-col gap-4">
                <CollapsibleTrigger className="group flex items-center gap-2 text-left">
                  <ChevronRight className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-90" />
                  <h2 className="type-section">My tasks</h2>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {mine.filter((t) => t.status !== 'done').length} open
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <TasksView title="My tasks" tasks={mine} showProject headless />
                </CollapsibleContent>
              </Collapsible>
            )}

            {!empty && (
              <Lane title="Handled">
                {open.length === 0 && (
                  <p className="py-4 text-sm text-muted-foreground">Nothing today or yesterday.</p>
                )}
                <ul className="flex flex-col">{open.map(line)}</ul>
                {earlier.length > 0 && (
                  <Collapsible>
                    <CollapsibleTrigger className="group flex items-center gap-1 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground">
                      <ChevronRight className="size-3.5 transition-transform group-data-panel-open:rotate-90" />
                      Earlier<span className="tabular-nums">{earlier.length}</span>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <ul className="flex flex-col">{earlier.map(line)}</ul>
                    </CollapsibleContent>
                  </Collapsible>
                )}
              </Lane>
            )}

            {empty && (
              <Empty className="flex-none border border-dashed py-16">
                <EmptyHeader>
                  <Illo
                    name={canStart ? 'first-project' : 'nothing-today'}
                    className={canStart ? 'mb-2 h-36' : 'mb-3 h-36'}
                  />
                  <EmptyTitle>{canStart ? 'Start your first project' : 'Nothing yet'}</EmptyTitle>
                </EmptyHeader>
                {canStart && (
                  <EmptyContent>
                    <Button onClick={() => setNewProjectOpen(true)}>
                      <Plus />
                      New project
                    </Button>
                  </EmptyContent>
                )}
              </Empty>
            )}
          </div>
        </div>
        {/* The side column: Events and Who's on what, two soft cards on the paper, no column fill. A project's Home and
            threads use the same column. */}
        {!empty && (
          <SideColumn>
            <ComingUp limit={4} className={SIDE_CARD} />
            <WhosOnWhatSection projects={MY_PROJECTS.map((p) => p.id)} />
          </SideColumn>
        )}
      </div>
      )}
      <ItemPeek item={peeked} onClose={() => setPeekId(null)} onTask={setTaskId} />
      <ToolsPanel open={view === 'ai-tools'} onClose={closeToolsPanel} />
      <TaskSheet
        task={openTask}
        onClose={() => setTaskId(null)}
        onChange={(patch) => openTask && patchTask(openTask.id, patch)}
      />
    </AppShell>
  )
}

function Lane({
  title,
  count,
  aside,
  children,
  className
}: {
  title: string
  count?: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-label={title} className={cn('flex flex-col gap-5', className)}>
      <div className="flex h-8 items-center gap-2">
        <h2 className="type-section">{title}</h2>
        {count && <span className="text-sm text-muted-foreground tabular-nums">{count}</span>}
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

// The detail behind a row, as a side peek: what the Inbox's right pane showed.
function ItemPeek({
  item,
  onClose,
  onTask
}: {
  item?: InboxItem
  onClose: () => void
  onTask: (id: string) => void
}) {
  const { inboxState, setInboxRead, setInboxDone, setInviteResponse, openDecision, patchTask } =
    useStore()
  const tasks = useAllTasks()
  const decision = useDecision(item?.decision)
  const task = tasks.find((t) => t.id === item?.task)
  const session = SESSIONS.find((s) => s.id === item?.meeting?.sessionId)
  const response = item ? inboxState[item.id]?.response : undefined
  const unread = item ? !(inboxState[item.id]?.read ?? !item.unread) : false
  const done = item ? !!inboxState[item.id]?.done || task?.status === 'done' : false
  return (
    <Sheet open={!!item} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        remember="today-item"
        initialFocus={false}
        className="w-[560px] gap-0 overflow-y-auto sm:max-w-[560px]"
      >
        {item && (
          <SheetColumn className="flex flex-col gap-6 p-8">
            <header className="flex flex-col gap-2">
              <SheetDescription className="flex items-center gap-2 text-xs">
                {item.need && (
                  <Badge variant="outline" className="font-normal">
                    {labelOf(item)}
                  </Badge>
                )}
                <InboxWhere item={item} />
              </SheetDescription>
              <SheetTitle className="type-title">
                {item.meeting ? (session?.title ?? item.summary) : item.summary}
              </SheetTitle>
              {item.touches && (
                <p className="text-sm text-muted-foreground">
                  Touches {item.touches.charAt(0).toLowerCase() + item.touches.slice(1)}
                </p>
              )}
            </header>
            {/* The prototype's "Remind me when I open it" comes back with the floating overlay,
                which is what notices the file opening. */}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setInboxRead(item.id, unread)}>
                {unread ? <MailOpen /> : <Mail />}
                {unread ? 'Mark read' : 'Mark unread'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setInboxDone(item.id, !done)
                  if (done) toast('Back on Today')
                  else toastUndo('Handled', () => setInboxDone(item.id, false))
                  if (!done) onClose()
                }}
              >
                {done ? <RotateCcw /> : <Check />}
                {done ? 'Put back' : 'Done'}
              </Button>
            </div>
            {item.meeting ? (
              <section aria-label="Meeting invitation" className="space-y-4">
                <div className="space-y-1.5 text-sm text-muted-foreground">
                  <p className="flex items-start gap-2">
                    <CalendarDays className="mt-0.5 size-4 shrink-0" />
                    {new Intl.DateTimeFormat('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                      timeZoneName: 'short',
                      timeZone: item.meeting.timezone
                    }).format(new Date(item.meeting.startsAt))}{' '}
                    ·{' '}
                    {Math.round(
                      (Date.parse(item.meeting.endsAt) - Date.parse(item.meeting.startsAt)) / 60000
                    )}{' '}
                    min
                  </p>
                  {PEOPLE[item.from] && <p>Invited by {PEOPLE[item.from].name}</p>}
                </div>
                <p className="text-sm leading-6">{item.meeting.agenda ?? item.body}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={response === 'accepted' ? 'secondary' : 'default'}
                    aria-pressed={response === 'accepted'}
                    onClick={() => setInviteResponse(item.id, 'accepted')}
                  >
                    <Check />
                    {response === 'accepted' ? 'Accepted' : 'Accept'}
                  </Button>
                  <Button
                    size="sm"
                    variant={response === 'declined' ? 'secondary' : 'outline'}
                    aria-pressed={response === 'declined'}
                    onClick={() => setInviteResponse(item.id, 'declined')}
                  >
                    <X />
                    {response === 'declined' ? 'Declined' : 'Decline'}
                  </Button>
                </div>
              </section>
            ) : (
              <p className="text-sm leading-7">{item.body}</p>
            )}
            {item.need === 'do' && task && (
              <section aria-label="Task" className="space-y-3 rounded-xl bg-muted p-4">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onTask(task.id)
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="text-sm font-medium hover:underline">{task.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {task.due ? `Due ${task.due}` : 'No due date'}
                      {task.tool ? ` · ${task.tool}` : ''}
                    </p>
                  </button>
                  <Button
                    size="sm"
                    variant={task.status === 'done' ? 'secondary' : 'default'}
                    onClick={() => {
                      const finished = task.status !== 'done'
                      patchTask(task.id, { status: finished ? 'done' : 'todo' })
                      if (finished)
                        toast('Task done', {
                          action: {
                            label: 'Undo',
                            onClick: () => patchTask(task.id, { status: task.status })
                          }
                        })
                    }}
                  >
                    <Check />
                    {task.status === 'done' ? 'Done' : 'Mark done'}
                  </Button>
                </div>
                {task.prompt && (
                  <div className="space-y-2 rounded-md bg-background/60 p-3">
                    <p className="text-sm leading-relaxed whitespace-pre-line">{task.prompt}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        try {
                          void navigator.clipboard?.writeText(task.prompt!)
                        } catch {
                          /* clipboard blocked: the toast still explains */
                        }
                        toast('Prompt copied')
                      }}
                    >
                      <Copy />
                      Copy prompt
                    </Button>
                  </div>
                )}
              </section>
            )}
            {item.need === 'decide' && decision && (
              <DecisionCard
                decision={decision}
                onOpen={() => {
                  onClose()
                  openDecision(decision.id)
                }}
              />
            )}
            {(item.relatedArtifacts.length > 0 || decision) && (
              <section aria-label="Related" className="space-y-2.5">
                <h3 className="type-label text-muted-foreground">Related</h3>
                <div className="flex flex-wrap gap-2">
                  {item.relatedArtifacts.map((ref) => {
                    const artifact = ARTIFACTS.find((a) => a.id === ref.id)
                    if (!artifact) return null
                    return (
                      <ArtifactChip
                        key={artifact.id}
                        artifact={itemOf(artifact)}
                        className="max-w-64"
                        onOpen={() => openArtifact(artifact.id)}
                      />
                    )
                  })}
                  {decision && !item.need && (
                    <DecisionMention
                      decision={decision}
                      onOpen={() => {
                        onClose()
                        openDecision(decision.id)
                      }}
                    />
                  )}
                </div>
              </section>
            )}
            <footer className="space-y-1 text-[11px] leading-5 text-muted-foreground">
              <p>
                {item.author.kind === 'ai'
                  ? 'Written by Whyspace'
                  : `Comment by ${item.author.name}`}
              </p>
              {!item.relatedArtifacts.length && <p>Source: {item.source}</p>}
            </footer>
          </SheetColumn>
        )}
      </SheetContent>
    </Sheet>
  )
}

const useDecision = (id?: string) => DECISIONS.find((d) => d.id === id)

// MOCKUP B (Dec 8): Today switches between its overview and the calendar at the top.
const MOCK_B = typeof location !== 'undefined' && location.search.includes('b')
function TodayHeader({ now, view }: { now: number; view?: 'today' | 'calendar' }) {
  return (
    <header className="flex items-end gap-4">
      <div className="flex flex-1 flex-col gap-1.5">
        <h1 className="type-title">Today</h1>
        <span className="text-sm text-muted-foreground">
          {fmtDay(now, { weekday: 'long', month: 'long', day: 'numeric' })}
        </span>
      </div>
      {view && (
        <Tabs value={view} onValueChange={(v) => navigate(v === 'calendar' ? '/today/calendar' : '/today')}>
          <TabsList>
            <TabsTrigger value="today">Overview</TabsTrigger>
            <TabsTrigger value="calendar">Calendar</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
    </header>
  )
}
