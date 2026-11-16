import { useState } from 'react'
import { Archive, ArchiveRestore, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { AI_TOOLS as TOOL_LOGOS, ToolLogo } from '@/components/app/tool-logo'
import { updateProject } from '@/lib/data'
import { PROJECT_TABS } from '@/lib/project-tabs'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { DECISIONS, PEOPLE, TIMELINE, change, type Project } from '@/lib/workspace'

// Project settings, reached from the project's ⋯ in the sidebar: its name and brief, and who's in it.
// Everyone in a project is a member; nobody leads it.

// The AI tools each member works in, from the decisions they logged.
const toolsOf = (person: string) =>
  [
    ...new Set(DECISIONS.filter((d) => d.owner === person && d.tool).map((d) => d.tool as string))
  ].filter((t) => TOOL_LOGOS.includes(t))

export function ProjectSettings({ project, tab: asked }: { project: Project; tab?: string }) {
  const tab = PROJECT_TABS.some(([key]) => key === asked) ? asked : 'general'
  const { setInviteOpen } = useStore()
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
      {tab === 'people' && (
        <div className="max-w-2xl space-y-2">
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
                <Item size="sm">
                  <ItemMedia>
                    <PersonAvatar id={m} className="size-8" />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>{PEOPLE[m]?.name}</ItemTitle>
                    <ItemDescription>{PEOPLE[m]?.email}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    {toolsOf(m).map((t) => (
                      <ToolLogo key={t} tool={t} className="size-3.5" />
                    ))}
                    {PEOPLE[m]?.role && (
                      <span className="ml-2 text-sm text-muted-foreground">{PEOPLE[m].role}</span>
                    )}
                  </ItemActions>
                </Item>
              </div>
            ))}
          </ItemGroup>
        </div>
      )}
    </div>
  )
}
