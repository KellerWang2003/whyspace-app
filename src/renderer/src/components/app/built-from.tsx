import { Blocks } from 'lucide-react'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { SourceLogo } from '@/components/app/source-logo'
import { addBuiltFrom, removeBuiltFrom } from '@/lib/data'
import { cn } from '@/lib/utils'
import { ME, change, previewRows, threadById } from '@/lib/workspace'
import { useArtifacts, type Item } from '@/app/work'

// Built from (Nov 25): an artifact can say what it was built from, other artifacts in its project, like a prototype
// built from the script. It's a plain link, not a folder: each stays in its own thread, and the link opens the other
// one where it lives. The context doc of its thread says when something it was built from changed since.

// Where an artifact opens: in its thread, or with the project's artifacts when it's in none.
const artifactPlace = (a: Pick<Item, 'id' | 'project' | 'part'>): string => {
  const thread = a.part ? threadById(a.part) : undefined
  return thread
    ? `/p/${a.project}/t/${thread.id}/artifacts/${a.id}`
    : `/p/${a.project}/artifacts/${a.id}`
}

// What an artifact can say it was built from: the project's other artifacts, newest change first, but not one that
// was built from it.
export function useBuiltFromOptions(a: Item): Item[] {
  const all = useArtifacts(a.project)
  return all
    .filter((x) => x.id !== a.id && !(x.builtFrom ?? []).includes(a.id))
    .sort((x, y) => (y.at ?? '').localeCompare(x.at ?? ''))
}

// "Built from" and a link to each, under an artifact's name. Nothing when it names none.
export function BuiltFromLine({ artifact: a, className }: { artifact: Item; className?: string }) {
  const all = useArtifacts(a.project)
  const sources = [...new Set(a.builtFrom)].flatMap((id) => all.filter((x) => x.id === id))
  if (!sources.length) return null
  return (
    <p
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground',
        className
      )}
    >
      <span>Built from</span>
      {sources.map((s) => (
        <a
          key={s.id}
          href={`#${artifactPlace(s)}`}
          className="flex min-w-0 items-center gap-1 rounded-sm text-foreground outline-none hover:underline focus-ring"
        >
          <SourceLogo source={s.source} className="size-3.5" />
          <span className="truncate">{s.name}</span>
        </a>
      ))}
    </p>
  )
}

// ⋯ › Built from: the project's other artifacts, ticked when this one was built from them. A tick saves at once.
export function BuiltFromMenu({ artifact: a, options }: { artifact: Item; options: Item[] }) {
  const from = new Set(a.builtFrom ?? [])
  const toggle = (sourceId: string, on: boolean) =>
    void change(
      () => (on ? addBuiltFrom(a.project, a.id, sourceId) : removeBuiltFrom(a.id, sourceId)),
      undefined,
      {
        // Shown at once. Once it's saved, the link that loads takes its place.
        preview: previewRows('artifactSources', (links) => {
          const rest = links.filter((l) => !(l.artifact_id === a.id && l.source_id === sourceId))
          if (!on) return rest
          const row = {
            artifact_id: a.id,
            source_id: sourceId,
            project_id: a.project,
            added_by: ME.id,
            created_at: new Date().toISOString()
          }
          return rest.length < links.length ? links : [...links, row]
        })
      }
    )
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Blocks />
        Built from
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-72 w-64 overflow-y-auto">
        {options.map((x) => (
          <DropdownMenuCheckboxItem
            key={x.id}
            checked={from.has(x.id)}
            closeOnClick={false}
            onCheckedChange={(on) => toggle(x.id, on)}
          >
            <SourceLogo source={x.source} className="size-4" />
            <span className="min-w-0 flex-1 truncate">{x.name}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
