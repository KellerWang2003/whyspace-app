import { useState } from 'react'
import { Clock, ListTodo, Pencil, Users, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { PersonAvatar } from '@/components/app/person'
import { ProjectMark } from '@/components/app/project-mark'
import { StatusIcon } from '@/components/app/status-badge'
import { ThreadIcon } from '@/app/thread-ui'
import { pigmentOf } from '@/app/hifi-model'
import { DECISIONS, PEOPLE, PROJECTS, TASKS, threadById } from '@/lib/workspace'
import { useStore } from '@/lib/store'
import { fmtDay, fmtRange, sameDay, type CalEvent } from '@/components/app/calendar/events'
import { ServiceMark, serviceOf, shortLink } from '@/components/app/event-extras'
import { cn } from '@/lib/utils'

// An event, opened from Events or the calendar. Left: what you need to show up (when, Join, who's
// coming), on one column of icons like a calendar's event page. Right: what the team has on it in
// Whyspace: what's still open in its thread, and what was decided while it ran.
export function EventWindow({
  event,
  onClose,
  onEdit
}: {
  event: CalEvent | null
  onClose: () => void
  onEdit?: (e: CalEvent) => void
}) {
  return (
    <Dialog open={!!event} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-flush className="overflow-hidden sm:max-w-[52rem]">
        {event && <Body event={event} onEdit={onEdit} />}
      </DialogContent>
    </Dialog>
  )
}

// MOCKUP: answers aren't loaded with a meeting yet.
const ANSWERS = ['Going', 'Going', 'Maybe', 'No answer'] as const

function Line({
  icon,
  children,
  className
}: {
  icon: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('grid grid-cols-[1.25rem_1fr] items-start gap-x-4', className)}>
      <span className="flex h-6 items-center justify-center text-muted-foreground">{icon}</span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function Body({ event: e, onEdit }: { event: CalEvent; onEdit?: (e: CalEvent) => void }) {
  const { openDecision } = useStore()
  const thread = e.thread ? threadById(e.thread) : undefined
  const project = PROJECTS.find((p) => p.id === e.project)
  const service = serviceOf(e.link)
  const [now] = useState(() => Date.now())
  const day = sameDay(e.start, now)
    ? 'Today'
    : fmtDay(e.start, { weekday: 'long', month: 'long', day: 'numeric' })
  const inThread = (part: string, p: string) => p === e.project && (!e.thread || part === e.thread)
  const toSettle = [
    ...DECISIONS.filter(
      (d) => d.status === 'open' && !d.archivedAt && inThread(d.part, d.project)
    ).map((d) => ({ id: d.id, title: d.title, kind: 'decision' as const })),
    ...TASKS.filter((t) => t.status !== 'done' && inThread(t.part, t.project)).map((t) => ({
      id: t.id,
      title: t.title,
      kind: 'task' as const
    }))
  ].slice(0, 5)
  const decidedHere = DECISIONS.filter((d) => {
    if (d.project !== e.project || d.status === 'open' || d.archivedAt) return false
    const at = new Date(d.decidedAt ?? d.at).getTime()
    return at >= e.start && at <= e.end + 30 * 60_000
  })
  const people = e.people.filter((p) => PEOPLE[p])
  const going = people.filter((_, i) => (ANSWERS[i] ?? 'Going') === 'Going').length

  return (
    <div className="grid min-h-[30rem] sm:grid-cols-[1fr_20rem]">
      {/* What you need to show up */}
      <div className="flex flex-col">
        <div className="flex flex-1 flex-col gap-6 p-7">
          <Line icon={<ProjectMark project={e.project} className="size-4" />}>
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <span>{project?.name}</span>
              {thread && (
                <>
                  <span>›</span>
                  <ThreadIcon
                    thread={thread}
                    className="size-3.5"
                    style={{ color: pigmentOf(thread) }}
                  />
                  <span>{thread.name}</span>
                </>
              )}
            </div>
            <DialogTitle className="sr-only">{e.title}</DialogTitle>
            <h2 className="mt-1 type-title">{e.title}</h2>
          </Line>

          <Line icon={<Clock className="size-4" />}>
            <div className="flex items-center gap-2 text-base">
              <span className="tabular-nums">
                {day} · {fmtRange(e)}
              </span>
              {e.status === 'Live' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                  <span className="size-1.5 rounded-full bg-primary" />
                  Live
                </span>
              )}
            </div>
            {e.repeats && <p className="mt-0.5 text-sm text-muted-foreground">{e.repeats}</p>}
          </Line>

          {service && e.link && e.status !== 'Ended' && (
            <Line icon={<Video className="size-4" />}>
              <Button size="lg" className="w-full justify-center">
                <ServiceMark service={service} />
                Join {service.name}
              </Button>
              <p className="mt-1.5 truncate text-xs text-muted-foreground">{shortLink(e.link)}</p>
            </Line>
          )}

          <Line icon={<Users className="size-4" />}>
            <p className="flex h-6 items-center text-sm">
              {people.length} people
              <span className="ml-1.5 text-muted-foreground">· {going} going</span>
            </p>
            <ul className="mt-2 flex flex-col gap-2.5">
              {people.map((p, i) => (
                <li key={p} className="flex items-center gap-2.5 text-sm">
                  <PersonAvatar id={p} className="size-6" />
                  <span className="min-w-0 flex-1 truncate">
                    {PEOPLE[p].name.split(' ')[0]}
                    {i === 0 && <span className="ml-1.5 text-muted-foreground">Host</span>}
                  </span>
                  <span
                    className={cn(
                      'text-xs',
                      (ANSWERS[i] ?? 'Going') === 'Going'
                        ? 'text-foreground'
                        : 'text-muted-foreground'
                    )}
                  >
                    {ANSWERS[i] ?? 'Going'}
                  </span>
                </li>
              ))}
            </ul>
          </Line>
        </div>

        <div className="flex items-center gap-3 border-t px-7 py-3.5">
          <span className="text-sm text-muted-foreground">Going?</span>
          <div className="flex gap-1">
            {['Yes', 'Maybe', 'No'].map((a, i) => (
              <Button
                key={a}
                size="sm"
                variant={i === 0 ? 'secondary' : 'ghost'}
                className={cn(i === 0 && 'bg-muted')}
              >
                {a}
              </Button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto text-muted-foreground"
            onClick={() => onEdit?.(e)}
          >
            <Pencil />
            Edit
          </Button>
        </div>
      </div>

      {/* What the team has on it */}
      <aside className="flex flex-col gap-7 border-l bg-muted/70 p-6 pt-7">
        <Group title="To settle" count={toSettle.length} empty="Nothing open.">
          {toSettle.map((x) => (
            <Item
              key={x.id}
              onClick={() => x.kind === 'decision' && openDecision(x.id)}
              mark={
                x.kind === 'decision' ? (
                  <StatusIcon status="open" />
                ) : (
                  <ListTodo className="size-4 text-muted-foreground" />
                )
              }
            >
              {x.title}
            </Item>
          ))}
        </Group>
        {(decidedHere.length > 0 || e.status !== 'Scheduled') && (
          <Group title="Decided here" count={decidedHere.length} empty="Nothing yet.">
            {decidedHere.map((d) => (
              <Item
                key={d.id}
                onClick={() => openDecision(d.id)}
                mark={<StatusIcon status="decided" />}
              >
                {d.title}
                {d.decidedBy && PEOPLE[d.decidedBy] && (
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {PEOPLE[d.decidedBy].name.split(' ')[0]}
                  </span>
                )}
              </Item>
            ))}
          </Group>
        )}
      </aside>
    </div>
  )
}

function Group({
  title,
  count,
  empty,
  children
}: {
  title: string
  count: number
  empty: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-baseline gap-1.5 pr-8 type-label">
        {title}
        {count > 0 && <span className="text-muted-foreground">{count}</span>}
      </h3>
      {count > 0 ? (
        <div className="flex flex-col gap-0.5">{children}</div>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  )
}

function Item({
  mark,
  onClick,
  children
}: {
  mark: React.ReactNode
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-2 flex items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-sm leading-snug hover:bg-muted"
    >
      <span className="flex h-5 shrink-0 items-center">{mark}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  )
}
