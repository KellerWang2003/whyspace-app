import { AppShell } from '@/components/app/app-shell'
import { Calendar } from '@/components/app/calendar/calendar'
import { todayNumber } from '@/lib/days'
import { MAIN_COLUMN } from './project-side'
import { cn } from '@/lib/utils'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { navigate } from '@/lib/router'

// MOCKUP A (Dec 8): every project's events on one calendar, a page of its own opened from Today's Events.
export function CalendarPage() {
  return (
    <AppShell crumbs={[{ label: 'Today', to: '/today' }, { label: 'Calendar' }]}>
      <div className={cn('flex min-h-0 flex-1 flex-col gap-6', MAIN_COLUMN, 'max-w-none')}>
        <header className="flex flex-col items-start gap-1.5">
          <Button variant="ghost" size="xs" className="-ml-2 text-muted-foreground" onClick={() => navigate('/today')}>
            <ChevronLeft />
            Today
          </Button>
          <h1 className="type-title">Calendar</h1>
        </header>
        <Calendar today={todayNumber()} title={null} tall />
      </div>
    </AppShell>
  )
}
