import { useState, type ReactElement } from 'react'
import { CalendarPlus, ListTodo, Plus, Spline } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ScheduleMeetingDialog } from '@/components/app/schedule-meeting'
import { AddTaskDialog } from './new-task'
import { NewThreadDialog } from './thread-ui'

// The New menu: schedule a meeting, create a knot or add a thread. Each one saves to the database.
// On a thread page, pass `thread` so a new knot lands there.
export function NewMenu({
  project,
  trigger,
  side,
  align = 'start',
  thread
}: {
  project: { id: string; name: string }
  trigger?: ReactElement
  side?: 'right' | 'bottom'
  align?: 'start' | 'end'
  thread?: string
}) {
  const [dialog, setDialog] = useState<'schedule' | 'task' | 'thread' | null>(null)
  const close = (o: boolean) => !o && setDialog(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            trigger ?? (
              <Button variant="outline" size="sm">
                <Plus />
                New
              </Button>
            )
          }
        />
        <DropdownMenuContent side={side} align={align} className="w-44">
          <DropdownMenuItem onClick={() => setDialog('schedule')}>
            <CalendarPlus />
            Schedule meeting
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('task')}>
            <ListTodo />
            New knot
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('thread')}>
            <Spline />
            New thread
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ScheduleMeetingDialog
        project={project.id}
        open={dialog === 'schedule'}
        onOpenChange={close}
      />
      <AddTaskDialog
        projectId={project.id}
        thread={thread}
        open={dialog === 'task'}
        onOpenChange={close}
      />
      <NewThreadDialog projectId={project.id} open={dialog === 'thread'} onOpenChange={close} />
    </>
  )
}
