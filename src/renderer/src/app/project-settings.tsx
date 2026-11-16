import { useRef, useState } from 'react'
import { Archive, ArchiveRestore, MoreHorizontal, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { PersonAvatar } from '@/components/app/person'
import { ProjectCover } from '@/components/app/project-cover'
import { AI_TOOLS as TOOL_LOGOS, ToolLogo } from '@/components/app/tool-logo'
import {
  addProjectMember,
  pictureProblem,
  pictureTypes,
  removeCover,
  removeProjectMember,
  updateProject,
  uploadCover
} from '@/lib/data'
import { PROJECT_TABS } from '@/lib/project-tabs'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import {
  DECISIONS,
  ME,
  MEMBERS,
  PEOPLE,
  TIMELINE,
  change,
  firstName,
  leavingOnPurpose,
  type Project
} from '@/lib/workspace'

// Project settings, reached from the project's ⋯ in the sidebar: its name, brief and cover, and
// who's in it. Everyone in a project is a member; nobody leads it.

// The AI tools each member works in, from the decisions they logged.
const toolsOf = (person: string) =>
  [
    ...new Set(DECISIONS.filter((d) => d.owner === person && d.tool).map((d) => d.tool as string))
  ].filter((t) => TOOL_LOGOS.includes(t))

export function ProjectSettings({ project, tab: asked }: { project: Project; tab?: string }) {
  const tab = PROJECT_TABS.some(([key]) => key === asked) ? asked : 'general'
  const timeline = TIMELINE[project.id] ?? []
  const [name, setName] = useState(project.name)
  const [brief, setBrief] = useState(project.brief)
  const changed = name.trim() !== project.name || brief.trim() !== project.brief
  const save = () =>
    void change(
      () =>
        updateProject(project.id, {
          name: name.trim() || project.name,
          brief: brief.trim() || null
        }),
      'Saved'
    )
  const archive = (archived: boolean) => {
    void change(
      () => updateProject(project.id, { archived_at: archived ? new Date().toISOString() : null }),
      archived ? `${project.name} archived` : `${project.name} is back`
    )
    if (archived) navigate('/projects')
  }
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-6 sm:p-8">
      <div className="space-y-1">
        <h1 className="type-title">Project settings</h1>
        <p className="text-sm text-muted-foreground">{project.name}</p>
      </div>
      <Tabs value={tab} onValueChange={(v) => navigate(`/p/${project.id}/settings/${v}`)}>
        <TabsList>
          {PROJECT_TABS.map(([key, label]) => (
            <TabsTrigger key={key} value={key}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {tab === 'general' && (
        <FieldSet className="max-w-2xl">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="ps-name">Project name</FieldLabel>
              <Input id="ps-name" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ps-brief">Brief</FieldLabel>
              <Textarea
                id="ps-brief"
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                rows={3}
              />
              <FieldDescription>AI tools read this.</FieldDescription>
            </Field>
            <CoverField project={project} />
            {timeline.length > 0 && (
              <Field>
                <FieldLabel>Milestones</FieldLabel>
                <ul className="divide-y text-sm">
                  {timeline.map((m) => (
                    <li key={m.name} className="flex items-center gap-3 px-3 py-2">
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full border border-foreground/40',
                          m.done && 'bg-foreground/60'
                        )}
                      />
                      <span className={cn('flex-1', m.done && 'text-muted-foreground')}>
                        {m.name}
                      </span>
                      <span className="text-xs text-muted-foreground">{m.date}</span>
                    </li>
                  ))}
                </ul>
              </Field>
            )}
            <Field orientation="horizontal">
              <Button onClick={save} disabled={!changed}>
                Save changes
              </Button>
              {project.archived ? (
                <Button variant="outline" onClick={() => archive(false)}>
                  <ArchiveRestore />
                  Bring back
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  className="text-muted-foreground"
                  onClick={() => archive(true)}
                >
                  <Archive />
                  Archive
                </Button>
              )}
            </Field>
          </FieldGroup>
        </FieldSet>
      )}
      {tab === 'people' && <People project={project} />}
    </div>
  )
}

// Who's in the project and, under them, who's in the workspace but not in this project yet.
// Everyone in a project has the same say, so anyone in it can add someone, take someone out of
// it or leave it. A project needs someone in it, so its last member can't leave.
function People({ project }: { project: Project }) {
  const { setInviteOpen } = useStore()
  const [adding, setAdding] = useState<string | null>(null)
  // The member about to be taken out of the project: someone else, or you, leaving.
  const [leaver, setLeaver] = useState<string | null>(null)
  // Kept while the dialog closes, so its words don't blank on the way out.
  const [shown, setShown] = useState<string | null>(null)
  if (leaver && leaver !== shown) setShown(leaver)
  const leaving = shown === ME.id
  const [removing, setRemoving] = useState(false)
  const remove = async () => {
    if (!leaver) return
    const me = leaver === ME.id
    setRemoving(true)
    if (me) leavingOnPurpose(project.id)
    const ok = await change(
      async () => {
        await removeProjectMember(project.id, leaver)
        // You no longer see a project you left, so its page closes before the lists catch up.
        if (me) navigate('/projects')
      },
      me ? `You left ${project.name}` : `${firstName(leaver)} removed`
    )
    if (me && !ok) leavingOnPurpose('')
    setRemoving(false)
    setLeaver(null)
  }
  const others = MEMBERS.filter((m) => PEOPLE[m] && !project.members.includes(m)).sort((a, b) =>
    PEOPLE[a].name.localeCompare(PEOPLE[b].name)
  )
  const add = async (id: string) => {
    setAdding(id)
    await change(() => addProjectMember(project.id, id), `${firstName(id)} added`)
    setAdding(null)
  }
  return (
    <div className="max-w-2xl space-y-8">
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="type-section">Members</h2>
          <Button size="sm" variant="outline" onClick={() => setInviteOpen(true)}>
            <UserPlus />
            Invite
          </Button>
        </div>
        <ItemGroup>
          {project.members.map((m, i) => (
            <div key={m}>
              {i > 0 && <Separator />}
              <MemberRow
                id={m}
                onRemove={project.members.length > 1 ? () => setLeaver(m) : undefined}
              />
            </div>
          ))}
        </ItemGroup>
      </section>
      <AlertDialog open={!!leaver} onOpenChange={(o) => !o && setLeaver(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {leaving
                ? `Leave ${project.name}?`
                : `Remove ${shown ? PEOPLE[shown]?.name : ''} from ${project.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {leaving
                ? 'You stop seeing this project. What you decided stays.'
                : 'They stop seeing this project. What they decided stays.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removing}
              onClick={() => void remove()}
            >
              {removing
                ? leaving
                  ? 'Leaving…'
                  : 'Removing…'
                : leaving
                  ? 'Leave project'
                  : 'Remove'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {others.length > 0 && (
        <section className="space-y-2">
          <h2 className="type-section">Not in this project yet</h2>
          <ItemGroup>
            {others.map((m, i) => (
              <div key={m}>
                {i > 0 && <Separator />}
                <AddRow id={m} busy={adding === m} disabled={!!adding} onAdd={() => void add(m)} />
              </div>
            ))}
          </ItemGroup>
        </section>
      )}
    </div>
  )
}

// Someone in the project: the AI tools they work in, what they do, and a menu to take them out of
// the project (or, on your own row, to leave it). The last member has no menu: they can't leave.
export function MemberRow({ id, onRemove }: { id: string; onRemove?: () => void }) {
  const person = PEOPLE[id]
  return (
    <Item size="sm">
      <ItemMedia>
        <PersonAvatar id={id} className="size-8" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{person?.name}</ItemTitle>
        <ItemDescription>{person?.email}</ItemDescription>
      </ItemContent>
      <ItemActions>
        {toolsOf(id).map((t) => (
          <ToolLogo key={t} tool={t} className="size-3.5" />
        ))}
        {person?.role && <span className="ml-2 text-sm text-muted-foreground">{person.role}</span>}
        {onRemove && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground"
                  aria-label={`More for ${person?.name}`}
                >
                  <MoreHorizontal />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem variant="destructive" onClick={onRemove}>
                {id === ME.id ? 'Leave project' : 'Remove from project'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </ItemActions>
    </Item>
  )
}

// Someone in the workspace who isn't in this project yet.
export function AddRow({
  id,
  busy,
  disabled,
  onAdd
}: {
  id: string
  busy?: boolean
  disabled?: boolean
  onAdd: () => void
}) {
  return (
    <Item size="sm">
      <ItemMedia>
        <PersonAvatar id={id} className="size-8" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{PEOPLE[id]?.name}</ItemTitle>
        <ItemDescription>{PEOPLE[id]?.email}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button size="sm" variant="outline" disabled={disabled} onClick={onAdd}>
          {busy ? 'Adding…' : 'Add'}
        </Button>
      </ItemActions>
    </Item>
  )
}

// The project's cover, as its card in All projects shows it: the painted one every project starts
// with, or a picture anyone in the project uploads. A picture saves as soon as it's picked. There's
// no helper text under it: the picker only offers what a cover takes, and a toast says why a file
// can't be used.
export function CoverField({ project }: { project: Project }) {
  const [busy, setBusy] = useState<'uploading' | 'removing' | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const upload = async (picked: File | undefined) => {
    if (!picked) return
    const problem = pictureProblem('project-covers', picked)
    if (problem) return void toast.error(problem)
    setBusy('uploading')
    await change(() => uploadCover(project.id, picked), 'Cover changed')
    setBusy(null)
  }
  const remove = async () => {
    setBusy('removing')
    await change(() => removeCover(project.id), 'Picture removed')
    setBusy(null)
  }
  return (
    <Field>
      <FieldLabel>Cover</FieldLabel>
      <div className="flex flex-wrap items-center gap-4">
        <div className="w-60 shrink-0 overflow-hidden rounded-lg border bg-muted">
          <ProjectCover id={project.id} name={project.name} className="h-22" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!!busy}
            onClick={() => file.current?.click()}
          >
            {busy === 'uploading'
              ? 'Uploading…'
              : project.cover
                ? 'Change picture'
                : 'Upload a picture'}
          </Button>
          {project.cover && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              disabled={!!busy}
              onClick={() => void remove()}
            >
              {busy === 'removing' ? 'Removing…' : 'Remove picture'}
            </Button>
          )}
        </div>
        <input
          ref={file}
          type="file"
          accept={pictureTypes('project-covers')}
          aria-label="Cover picture"
          className="hidden"
          onChange={(e) => {
            void upload(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
    </Field>
  )
}
