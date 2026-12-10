import { useState } from 'react'
import { CalendarDays, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProjectLabel } from '@/components/app/project-mark'
import { fmtDay, fmtTime, sameDay, useEvents, type CalEvent } from '@/components/app/calendar/events'
import { EventWindow } from '@/components/app/event-window'
import { ServiceMark, serviceOf } from '@/components/app/event-extras'
import { navigate } from '@/lib/router'
import { ScheduleMeetingDialog } from '@/components/app/schedule-meeting'
import { cn } from '@/lib/utils'
import { threadById } from '@/lib/workspace'
import { ThreadIcon } from './thread-ui'
import { pigmentOf } from './hifi-model'
import type { Project } from '@/lib/workspace'

// Events: meetings, next first, as a short list grouped by day. On Today it spans all your projects and Calendar
// opens every project on one calendar. Given a `project` (its Home and threads), it shows only that project's
// meetings, drops the project on each row, opens that project's calendar and can schedule a meeting.
export function ComingUp({
  className,
  limit = 8,
  project
}: {
  className?: string
  limit?: number
  project?: Project
}) {
  const [scheduling, setScheduling] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<CalEvent | null>(null)
  const all = useEvents()
  const [now] = useState(() => Date.now())
  const next = all
    .filter((e) => e.status !== 'Ended' && (!project || e.project === project.id))
    .sort((a, b) => Number(b.status === 'Live') - Number(a.status === 'Live') || a.start - b.start)
    .slice(0, limit)
  const days: [string, typeof next][] = []
  for (const e of next) {
    const day = e.status === 'Live' ? 'Now' : sameDay(e.start, now) ? 'Today' : fmtDay(e.start)
    const group = days.find(([d]) => d === day)
    if (group) group[1].push(e)
    else days.push([day, [e]])
  }
  // Join shows on what's live or starts within 10 minutes.
  const joinable = (e: CalEvent) => !!e.link && (e.status === 'Live' || e.start - now < 10 * 60_000)
  return (
    <section aria-label="Events" className={cn('flex flex-col gap-3', className)}>
      <div className="flex h-8 items-center gap-1">
        <h2 className="mr-auto type-section">Events</h2>
        {!project && !location.search.includes('b') && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => navigate('/calendar')}
          >
            <CalendarDays />
            Calendar
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground"
          aria-label="New event"
          title="New event"
          onClick={() => setScheduling(true)}
        >
          <Plus />
        </Button>
      </div>
      {days.length === 0 && <p className="text-sm text-muted-foreground">Nothing scheduled.</p>}
      {days.map(([day, events]) => (
        <div key={day} className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">{day}</p>
          {events.map((e) => {
            const service = serviceOf(e.link)
            return (
              <div
                key={e.id}
                role="button"
                tabIndex={0}
                onClick={() => setOpenId(e.id)}
                className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
              >
                <span className="w-10 shrink-0 self-start tabular-nums text-muted-foreground">
                  {e.status === 'Live' ? 'Live' : fmtTime(e.start)}
                </span>
                <span className="min-w-0 flex-1 self-start">
                  <span className="block truncate font-medium">{e.title}</span>
                  {!project ? (
                    <ProjectLabel project={e.project} className="text-xs text-muted-foreground" />
                  ) : (
                    e.thread &&
                    threadById(e.thread) && (
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ThreadIcon thread={threadById(e.thread)!} className="size-3.5" style={{ color: pigmentOf(threadById(e.thread)!) }} />
                        {threadById(e.thread)!.name}
                      </span>
                    )
                  )}
                </span>
                {joinable(e) ? (
                  <Button size="xs" onClick={(ev) => ev.stopPropagation()}>
                    Join
                  </Button>
                ) : (
                  service && <ServiceMark service={service} className="opacity-80" />
                )}
              </div>
            )
          })}
        </div>
      ))}
      <EventWindow
        event={all.find((e) => e.id === openId) ?? null}
        onClose={() => setOpenId(null)}
        onEdit={(e) => {
          setOpenId(null)
          setEditing(e)
        }}
      />
      <ScheduleMeetingDialog
        project={project?.id}
        open={scheduling || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setScheduling(false)
            setEditing(null)
          }
        }}
        draft={editing ?? undefined}
      />
    </section>
  )
}
