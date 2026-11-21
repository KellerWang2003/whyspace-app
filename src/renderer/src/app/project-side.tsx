import { useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PersonAvatar } from '@/components/app/person'
import { ProjectCalendar } from '@/components/app/calendar/calendar'
import { fmtDay, fmtTime, useEvents, type CalEvent } from '@/components/app/calendar/events'
import { ScheduleMeetingDialog } from '@/components/app/schedule-meeting'
import { todayNumber } from '@/lib/days'
import { cn } from '@/lib/utils'
import type { Project } from '@/lib/workspace'
import { WorkingNow } from './people-cards'

// What sits beside a project's or thread's knots (Keller, Nov 21, IA refresh): Events, then Who's on what. Beside the
// knots they're one column; while the Library is open they move under the knots, one above the other (`wide`).

export function SideSection({
  title,
  action,
  children
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex h-8 items-center justify-between">
        <h2 className="type-section">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

// "In 2 hours", "Tomorrow at 9:30", "Fri at 18:00": how far off the next meeting is.
function whenOf(e: CalEvent, now = Date.now()) {
  if (e.status === 'Live') return 'Now'
  const mins = Math.round((e.start - now) / 60000)
  if (mins < 60) return `In ${Math.max(1, mins)} min`
  const today = new Date(now).toDateString()
  const tomorrow = new Date(now + 86_400_000).toDateString()
  const day = new Date(e.start).toDateString()
  if (day === today) {
    const hours = Math.round(mins / 60)
    return `In ${hours} ${hours === 1 ? 'hour' : 'hours'}`
  }
  if (day === tomorrow) return `Tomorrow at ${fmtTime(e.start)}`
  return `${fmtDay(e.start, { weekday: 'short' })} at ${fmtTime(e.start)}`
}

const SHOWN = 4

// Events, option C (Keller, Nov 21): the next meeting in a soft box with who's going, then the rest one line each.
// The project's meetings: a meeting belongs to a project, not a thread, so a thread shows its project's too.
export function ProjectEvents({ project }: { project: Project }) {
  const [scheduling, setScheduling] = useState(false)
  const [calendar, setCalendar] = useState(false)
  const events = useEvents()
    .filter((e) => e.project === project.id && e.status !== 'Ended')
    .sort((a, b) => Number(b.status === 'Live') - Number(a.status === 'Live') || a.start - b.start)
  const [next, ...rest] = events
  const more = rest.length - SHOWN
  return (
    <SideSection
      title="Events"
      action={
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label="Schedule a meeting"
          onClick={() => setScheduling(true)}
        >
          <Plus />
        </Button>
      }
    >
      {next ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setCalendar(true)}
            className="flex flex-col gap-1 rounded-card-inner bg-muted px-3 py-2.5 text-left outline-none hover:bg-muted/80 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                'text-xs text-muted-foreground',
                next.status === 'Live' && 'text-foreground'
              )}
            >
              Next · {whenOf(next)}
            </span>
            <span className="truncate text-sm font-medium">{next.title}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {fmtDay(next.start, { weekday: 'short' })} {fmtTime(next.start)}
              </span>
              {next.repeats && (
                <>
                  <span aria-hidden>·</span>
                  <span className="truncate">{next.repeats}</span>
                </>
              )}
              <span className="ml-auto flex shrink-0 -space-x-1.5">
                {next.people.slice(0, 4).map((id) => (
                  <PersonAvatar key={id} id={id} className="size-5 ring-2 ring-muted" />
                ))}
              </span>
            </span>
          </button>
          {rest.length > 0 && (
            <ul className="flex flex-col px-3">
              {rest.slice(0, SHOWN).map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => setCalendar(true)}
                    className="flex w-full items-baseline gap-3 rounded-md py-1.5 text-left text-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="w-(--event-when-w) shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      {fmtDay(e.start, { weekday: 'short' })} {fmtTime(e.start)}
                    </span>
                    <span className="min-w-0 truncate">{e.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {more > 0 && (
            <button
              type="button"
              onClick={() => setCalendar(true)}
              className="self-start px-3 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {more} more
            </button>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
      )}
      <ScheduleMeetingDialog project={project.id} open={scheduling} onOpenChange={setScheduling} />
      <Dialog open={calendar} onOpenChange={setCalendar}>
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{project.name}</DialogTitle>
          </DialogHeader>
          <ProjectCalendar project={project} today={todayNumber()} />
        </DialogContent>
      </Dialog>
    </SideSection>
  )
}

// Who's on what: the little person cards (people-cards.tsx). One column beside the knots, two under them.
export function WhoIsOnWhat({
  project,
  part,
  wide
}: {
  project: Project
  part?: string
  wide?: boolean
}) {
  return (
    <SideSection title="Who’s on what">
      <WorkingNow
        projects={[project.id]}
        part={part}
        className={wide ? 'grid-cols-2' : '@4xl:grid-cols-1'}
      />
    </SideSection>
  )
}

// The knots and what sits beside them. Beside: Events and Who's on what in a column at the right. With the Library
// open (or in a narrow page) they stack under the knots, Events first, the cards two across.
export function KnotsWithSide({
  stacked,
  knots,
  side
}: {
  stacked: boolean
  knots: ReactNode
  side: (wide: boolean) => ReactNode
}) {
  return (
    <div
      className={cn(
        'grid items-start gap-10',
        !stacked && '@4xl:grid-cols-[minmax(0,1fr)_var(--side-column-w)]'
      )}
    >
      {/* The knots size their table to their own width, not the page's. */}
      <div className="@container min-w-0">{knots}</div>
      <aside aria-label="Events and people" className="flex min-w-0 flex-col gap-8">
        {side(stacked)}
      </aside>
    </div>
  )
}
