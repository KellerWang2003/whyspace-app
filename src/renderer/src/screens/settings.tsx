import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table'
import { SortableHead } from '@/components/app/sortable-table'
import { PersonAvatar } from '@/components/app/person'
import { renameWorkspace } from '@/lib/data'
import { PEOPLE, PROJECTS, WORKSPACE, change, useDataVersion } from '@/lib/workspace'
import { useSort } from '@/lib/use-sort'
import { useStore } from '@/lib/store'

// Workspace settings: its name, and everyone in it. Everyone is a member: there are no roles.

export function General() {
  useDataVersion()
  const [name, setName] = useState(WORKSPACE.name)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    await change(() => renameWorkspace(WORKSPACE.id, name), 'Saved')
    setBusy(false)
  }
  return (
    <FieldSet className="max-w-xl">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="wg-name">Workspace name</FieldLabel>
          <Input id="wg-name" value={name} onChange={(e) => setName(e.target.value)} />
          <FieldDescription>Everyone in the workspace sees this name.</FieldDescription>
        </Field>
        <Field orientation="horizontal">
          <Button
            onClick={() => void save()}
            disabled={busy || !name.trim() || name.trim() === WORKSPACE.name}
          >
            Save changes
          </Button>
        </Field>
      </FieldGroup>
    </FieldSet>
  )
}

// The people you work with: everyone who shares a project with you.
export function Members() {
  useDataVersion()
  const { setInviteOpen } = useStore()
  const people = Object.values(PEOPLE)
  const projectsOf = (id: string) =>
    PROJECTS.filter((p) => !p.archived && p.members.includes(id))
      .map((p) => p.name)
      .join(', ')
  const { sorted, sort, toggle } = useSort(people, {
    name: (p) => p.name,
    email: (p) => p.email,
    projects: (p) => projectsOf(p.id)
  })
  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <span className="text-sm text-muted-foreground">{people.length} members</span>
        <Button size="sm" className="ml-auto" onClick={() => setInviteOpen(true)}>
          <Plus />
          Invite people
        </Button>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <SortableHead id="name" sort={sort} onSort={toggle}>
              Name
            </SortableHead>
            <SortableHead id="email" sort={sort} onSort={toggle}>
              Email
            </SortableHead>
            <SortableHead id="projects" sort={sort} onSort={toggle}>
              Projects
            </SortableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((p) => (
            <TableRow key={p.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <PersonAvatar id={p.id} />
                  {p.name}
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">{p.email}</TableCell>
              <TableCell className="text-muted-foreground">{projectsOf(p.id)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
