import { useState } from 'react'
import { CalendarDays, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ProjectLabel } from '@/components/app/project-mark'
import { Calendar, ProjectCalendar } from '@/components/app/calendar/calendar'
import { fmtDay, fmtTime, useEvents } from '@/components/app/calendar/events'
import { ScheduleMeetingDialog } from '@/components/app/schedule-meeting'
import { todayNumber } from '@/lib/days'
import { cn } from '@/lib/utils'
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
  const [open, setOpen] = useState(false)
  const [scheduling, setScheduling] = useState(false)
  const next = useEvents()
    .filter((e) => e.status !== 'Ended' && (!project || e.project === project.id))
    .sort((a, b) => Number(b.status === 'Live') - Number(a.status === 'Live') || a.start - b.start)
    .slice(0, limit)
  const days: [string, typeof next][] = []
  for (const e of next) {
    const day = e.status === 'Live' ? 'Now' : fmtDay(e.start)
    const group = days.find(([d]) => d === day)
    if (group) group[1].push(e)
    else days.push([day, [e]])
  }
  return (
    <section aria-label="Events" className={cn('flex flex-col gap-3', className)}>
      <div className="flex h-8 items-center gap-1">
        <h2 className="mr-auto type-section">Events</h2>
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
          onClick={() => setOpen(true)}
        >
          <CalendarDays />
          Calendar
        </Button>
        {project && (
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground"
            aria-label="Schedule a meeting"
            title="Schedule a meeting"
            onClick={() => setScheduling(true)}
          >
            <Plus />
          </Button>
        )}
      </div>
      {days.length === 0 && <p className="text-sm text-muted-foreground">Nothing scheduled.</p>}
      {days.map(([day, events]) => (
        <div key={day} className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">{day}</p>
          {events.map((e) => (
            <div key={e.id} className="flex gap-3 px-2 py-1.5 text-sm">
              <span className="w-10 shrink-0 tabular-nums text-muted-foreground">
                {e.status === 'Live' ? 'Live' : fmtTime(e.start)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{e.title}</span>
                {!project && (
                  <ProjectLabel project={e.project} className="text-xs text-muted-foreground" />
                )}
              </span>
            </div>
          ))}
        </div>
      ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{project ? project.name : 'All projects'}</DialogTitle>
          </DialogHeader>
          {project ? (
            <ProjectCalendar project={project} today={todayNumber()} />
          ) : (
            <Calendar today={todayNumber()} title={null} />
          )}
        </DialogContent>
      </Dialog>
      {project && (
        <ScheduleMeetingDialog
          project={project.id}
          open={scheduling}
          onOpenChange={setScheduling}
        />
      )}
    </section>
  )
}
