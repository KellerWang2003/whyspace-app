import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ProjectLabel } from '@/components/app/project-mark'
import { Calendar } from '@/components/app/calendar/calendar'
import { fmtDay, fmtTime, useEvents } from '@/components/app/calendar/events'
import { todayNumber } from '@/lib/days'
import { cn } from '@/lib/utils'

// Meetings across all your projects, next first, as a short list grouped by day. Reads the same
// calendar the project Home edits. Calendar opens every project on one calendar.
export function ComingUp({ className, limit = 8 }: { className?: string; limit?: number }) {
  const [open, setOpen] = useState(false)
  const next = useEvents()
    .filter((e) => e.status !== 'Ended')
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
    <section className={cn('flex flex-col gap-3', className)}>
      <div className="flex h-8 items-center justify-between">
        <h2 className="type-section">Coming up</h2>
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
          onClick={() => setOpen(true)}
        >
          <CalendarDays />
          Calendar
        </Button>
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
                <ProjectLabel project={e.project} className="text-xs text-muted-foreground" />
              </span>
            </div>
          ))}
        </div>
      ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>All projects</DialogTitle>
          </DialogHeader>
          <Calendar today={todayNumber()} title={null} />
        </DialogContent>
      </Dialog>
    </section>
  )
}
