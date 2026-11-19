import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { CalendarDays, Check, ChevronRight, Copy, Mail, MailOpen, RotateCcw, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import {
  Sheet,
  SheetColumn,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { AppShell } from '@/components/app/app-shell'
import { PersonAvatar } from '@/components/app/person'
import { StatusBadge, StatusIcon } from '@/components/app/status-badge'
import { TaskSheet, TasksView } from '@/components/app/tasks'
import {
  ARTIFACTS,
  DECISIONS,
  ME,
  MY_PROJECTS,
  PEOPLE,
  SESSIONS,
  canConfirm,
  threadById,
  useDataVersion,
  type InboxItem,
  type InboxKind,
  type Task
} from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useStatusOf } from '@/lib/work'
import { KIND_ICON } from '@/components/app/artifact-icon'
import { fmtDay } from '@/components/app/calendar/events'
import { ChatSummaries } from './chat-summary'
import { useChatSummaries, useToolNews } from './chat-summary-model'
import { ComingUp } from './coming-up'
import { NeedsFocus, Skipped } from './needs-focus'
import { WorkingByProject } from './people-cards'
import { SureMark } from './sure-mark'
import { useNeedsItems, useNeedsQueue, type NeedsItem } from './needs-model'
import { InboxWhere } from './where'
import { useAllTasks } from './work'
import { useHandledLines, useTodayRows, type Line } from './today-model'
import { Illo } from '@/components/brand/illo/pieces'

// Today: the page after signing in. It reads like a recap: what you decided in your chats with AI
// tools (while there's a summary card to go through), what needs you, your knots, who's working on
// what across your projects, then what was handled (by you and by your Duet).
// Needs you shows one thing at a time, answered in place; its sentence opens the detail as a side peek.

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
// A side column card: the faintest gray on the paper. --side-bg lets avatar rings cut out against it.
const SIDE_CARD =
  'rounded-card bg-[color-mix(in_oklab,var(--foreground)_2%,var(--background))] p-5 [--side-bg:color-mix(in_oklab,var(--foreground)_2%,var(--background))]'

export function Today() {
  useDataVersion()
  const { openDecision, patchTask, setInboxRead } = useStore()
  const rows = useTodayRows()
  const lines = useHandledLines()
  const tasks = useAllTasks()
  useToolNews()
  const summaries = useChatSummaries()
  // A guess on a summary card is confirmed there, so Needs you doesn't ask for it too. It joins the
  // stack once its card is put away, or right away when a teammate is waiting on it.
  const onCard = new Set(summaries.chats.flatMap((c) => c.decisions.map((d) => d.id)))
  const queue = useNeedsQueue(
    useNeedsItems(
      rows.filter(
        (r) =>
          !(
            r.kind === 'decide' &&
            r.ask === 'confirm' &&
            !r.waiting?.length &&
            onCard.has(r.decision.id)
          )
      )
    )
  )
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

  // What an item's sentence opens: the update behind it, the decision, the conversation or the task.
  const openItem = ({ row: r }: NeedsItem) => {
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
      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
        <div className="min-w-0 flex-1 xl:overflow-y-auto">
          <div className="relative mx-auto flex w-full max-w-4xl flex-col gap-12 p-6 sm:px-12 sm:pt-12 sm:pb-16">
            <header className="flex flex-col gap-1.5">
              <h1 className="type-title">Today</h1>
              <span className="text-sm text-muted-foreground">
                {fmtDay(now, { weekday: 'long', month: 'long', day: 'numeric' })}
              </span>
            </header>

            {summaries.chats.length > 0 && (
              <Lane
                title="From your AI tools"
                count={summaries.chats.length > 1 ? `${summaries.chats.length} chats` : undefined}
              >
                <ChatSummaries summaries={summaries} />
              </Lane>
            )}

            <Lane
              title="Needs you"
              count={queue.current ? `${queue.pos} of ${queue.total}` : undefined}
              aside={<Skipped queue={queue} />}
            >
              <NeedsFocus queue={queue} onOpen={openItem} />
            </Lane>

            {mine.length > 0 && (
              <Collapsible defaultOpen className="flex flex-col gap-4">
                <CollapsibleTrigger className="group flex items-center gap-2 text-left">
                  <ChevronRight className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-90" />
                  <h2 className="type-section">My knots</h2>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {mine.filter((t) => t.status !== 'done').length} open
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <TasksView title="My knots" tasks={mine} showProject headless />
                </CollapsibleContent>
              </Collapsible>
            )}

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

            {empty && (
              <Empty className="border border-dashed">
                <EmptyHeader>
                  <Illo name="nothing-today" className="mb-3 h-36" />
                  <EmptyTitle>Nothing yet</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
          </div>
        </div>
        {/* The side column: what's coming up and who's working where. Two soft cards on the paper, no column fill. */}
        {!empty && (
          <aside
            aria-label="Around you"
            className="flex shrink-0 flex-col gap-3 border-t p-6 sm:px-5 sm:py-12 xl:w-84 xl:overflow-y-auto xl:border-t-0"
          >
            <ComingUp limit={4} className={SIDE_CARD} />
            <Lane title="Working now" className={SIDE_CARD}>
              <WorkingByProject projects={MY_PROJECTS.map((p) => p.id)} />
            </Lane>
          </aside>
        )}
      </div>
      <ItemPeek item={peeked} onClose={() => setPeekId(null)} onTask={setTaskId} />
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
  const {
    inboxState,
    setInboxRead,
    setInboxDone,
    setInviteResponse,
    openDecision,
    patchTask,
    confirmDecision
  } = useStore()
  const tasks = useAllTasks()
  const statusOf = useStatusOf()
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
                  toast(done ? 'Back on Today' : 'Handled')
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
              <section aria-label="Knot" className="space-y-3 rounded-xl bg-muted p-4">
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
                        toast('Knot tied', {
                          action: {
                            label: 'Undo',
                            onClick: () => patchTask(task.id, { status: task.status })
                          }
                        })
                    }}
                  >
                    <Check />
                    {task.status === 'done' ? 'Tied' : 'Tie it'}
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
              <section aria-label="Decision" className="space-y-3 rounded-xl bg-muted p-4">
                <div className="flex items-center gap-2">
                  <StatusBadge status={statusOf(decision)} />
                  <span className="text-xs text-muted-foreground">
                    {decision.by ?? PEOPLE[decision.owner]?.name} ·{' '}
                    {threadById(decision.part)?.name ?? 'No thread'}
                  </span>
                </div>
                <p className="text-sm font-medium">{decision.title}</p>
                {decision.why && <p className="text-sm text-muted-foreground">{decision.why}</p>}
                <div className="flex flex-wrap gap-2">
                  {(statusOf(decision) === 'inf' || statusOf(decision) === 'prec') &&
                    canConfirm(decision) && (
                      <Button
                        size="sm"
                        onClick={() => {
                          if (!decision.why) {
                            onClose()
                            return openDecision(decision.id)
                          }
                          confirmDecision(decision.id)
                          setInboxDone(item.id, true)
                          toast('Decision confirmed')
                          onClose()
                        }}
                      >
                        <Check />
                        Confirm
                      </Button>
                    )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onClose()
                      openDecision(decision.id)
                    }}
                  >
                    Open decision
                  </Button>
                </div>
              </section>
            )}
            {(item.relatedArtifacts.length > 0 || decision) && (
              <section aria-label="Related" className="space-y-2.5">
                <h3 className="type-label text-muted-foreground">Related</h3>
                <div className="flex flex-wrap gap-2">
                  {item.relatedArtifacts.map((ref) => {
                    const artifact = ARTIFACTS.find((a) => a.id === ref.id)
                    if (!artifact) return null
                    const Icon = KIND_ICON[artifact.kind]
                    return (
                      <button
                        key={artifact.id}
                        type="button"
                        onClick={() => {
                          onClose()
                          navigate(`/p/${artifact.project}/artifacts/${artifact.id}`)
                        }}
                        className="inline-flex max-w-full items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors hover:bg-muted"
                      >
                        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="max-w-56 truncate">{artifact.name}</span>
                      </button>
                    )
                  })}
                  {decision && !item.need && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        openDecision(decision.id)
                      }}
                      className="inline-flex max-w-full items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors hover:bg-muted"
                    >
                      <StatusIcon
                        status={statusOf(decision)}
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                      <span className="max-w-56 truncate">{decision.title}</span>
                    </button>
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
