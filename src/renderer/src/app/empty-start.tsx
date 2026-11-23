import { useState, type ReactNode } from 'react'
import { ListTodo, Plus, Spline, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { AddTaskDialog } from './new-task'
import { NewThreadDialog } from './thread-ui'
import { Illo } from '@/components/brand/illo/pieces'

// What a page shows before a project has anything in it. Knots and decisions can sit on the project itself, so
// Home starts with "Create your first knot" (task-list.tsx). Artifacts still sit on threads' shelves, so the
// artifacts page of a project with no threads still starts with one (StartThread).

// `art`: the illustration a project's very first page gets under High-fi, in place of the icon.
export function EmptyStart({
  icon: Icon,
  title,
  action,
  art
}: {
  icon: LucideIcon
  title: string
  action?: ReactNode
  art?: ReactNode
}) {
  const hifi = true
  return (
    <Empty className="flex-none border border-dashed py-16">
      <EmptyHeader>
        {art && hifi ? (
          art
        ) : (
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

export function StartThread({ projectId }: { projectId: string }) {
  const [creating, setCreating] = useState(false)
  return (
    <>
      <EmptyStart
        icon={Spline}
        title="Start with a thread"
        art={<Illo name="new-project" className="mb-3 h-28" />}
        action={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            New thread
          </Button>
        }
      />
      <NewThreadDialog projectId={projectId} open={creating} onOpenChange={setCreating} />
    </>
  )
}

export function StartTask({ projectId }: { projectId: string }) {
  const [creating, setCreating] = useState(false)
  return (
    <>
      <EmptyStart
        icon={ListTodo}
        title="Create your first knot"
        art={<Illo name="new-project" className="mb-3 h-28" />}
        action={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            New knot
          </Button>
        }
      />
      <AddTaskDialog projectId={projectId} open={creating} onOpenChange={setCreating} />
    </>
  )
}
