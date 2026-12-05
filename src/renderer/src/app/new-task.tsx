import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { addKnot } from '@/lib/data'
import { ME, MY_PROJECTS, PEOPLE, PROJECTS, change } from '@/lib/workspace'
import { ThreadTag } from './thread-ui'
import { threadOf, useThreads } from './threads'

// A new knot lands in a thread when the project has one. From a thread page the thread is set already; from
// your own knots (no project yet) you pick the project first, and its threads and members follow. A project
// with no threads yet (Keller, Nov 23) keeps its knots on the project itself, so the Thread field stays out.
export function AddTaskDialog({
  projectId: fixed,
  thread,
  open,
  onOpenChange
}: {
  projectId?: string
  thread?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [chosen, setChosen] = useState<string | null>(null)
  const projectId = fixed ?? chosen ?? MY_PROJECTS[0]?.id ?? ''
  const threads = useThreads(projectId)
  const members = PROJECTS.find((p) => p.id === projectId)?.members ?? [ME.id]
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [owner, setOwner] = useState(ME.id)
  const [due, setDue] = useState('')
  const part = picked ?? thread ?? threads[0]?.part ?? ''
  const close = () => {
    setTitle('')
    setDue('')
    setPicked(null)
    setChosen(null)
    onOpenChange(false)
  }

  const create = () => {
    if (!projectId) return
    const input = {
      projectId,
      threadId: part || null,
      title: title.trim() || 'Untitled task',
      assigneeId: owner || null,
      dueOn: due || null
    }
    void change(
      () => addKnot(input),
      part ? `Task created in ${threadOf(projectId, part).name}` : 'Task created'
    )
    close()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New task</DialogTitle>
          <DialogDescription className="sr-only">Create a task.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            create()
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="ntb-title">Title</FieldLabel>
              <Input
                id="ntb-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What needs doing?"
                autoFocus
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              {!fixed && (
                <Field className="col-span-2">
                  <FieldLabel>Project</FieldLabel>
                  <Select
                    items={MY_PROJECTS.map((p) => ({ value: p.id, label: p.name }))}
                    value={projectId}
                    onValueChange={(id) => {
                      if (id === null) return
                      setChosen(id)
                      setPicked(null)
                      setOwner(ME.id)
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Pick a project" />
                    </SelectTrigger>
                    <SelectContent>
                      {MY_PROJECTS.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              {threads.length > 0 && (
                <Field>
                  <FieldLabel>Thread</FieldLabel>
                  <Select
                    items={threads.map((t) => ({
                      value: t.part,
                      label: <ThreadTag projectId={projectId} part={t.part} />
                    }))}
                    value={part}
                    onValueChange={(v) => v !== null && setPicked(v)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {threads.map((t) => (
                        <SelectItem key={t.id} value={t.part}>
                          <ThreadTag projectId={projectId} part={t.part} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <Field>
                <FieldLabel>Assignee</FieldLabel>
                <Select
                  items={members.map((id) => ({ value: id, label: PEOPLE[id]?.name }))}
                  value={owner}
                  onValueChange={(v) => v !== null && setOwner(v)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {members.map((id) => (
                      <SelectItem key={id} value={id}>
                        {PEOPLE[id]?.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="ntb-due">Due</FieldLabel>
                <Input
                  id="ntb-due"
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </Field>
            </div>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <DialogClose
              render={
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              }
            />
            <Button type="submit" disabled={!projectId}>
              Create task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
