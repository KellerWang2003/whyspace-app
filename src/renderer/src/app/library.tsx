import { useState } from 'react'
import { ArrowRight, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetColumn, SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ProjectMark } from '@/components/app/project-mark'
import { StatusIcon } from '@/components/app/status-badge'
import { stateLabel } from '@/lib/marks'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { useTasks } from '@/lib/work'
import { cn } from '@/lib/utils'
import { DECISIONS, PEOPLE, type Project } from '@/lib/workspace'
import { SOURCE_ICON, ArtifactSheet } from './artifact-parts'
import { artifactMatches, useArtifactActions } from './artifact-views'
import { decisionMatches } from './decision-list'
import { pigmentOf } from './hifi-model'
import { ThreadIcon } from './thread-ui'
import { threadOf, useThreads, type Thread } from './threads'
import { useArtifacts } from './work'
import { setLibrary, useLibrary, type LibraryTab } from './library-state'

// The Library (Keller, Nov 20 to 21, IA refresh): a page's decisions and artifacts, one level below the page.
// People rarely go to them as pages, so they left the nav and sit here: the Library button at the right of the
// page's top bar opens it, docked at the page's right for the project or thread you're on. It takes room from the
// page and never covers it, so it isn't a drawer (Keller: it must dock, never overlap). The full lists stay one
// click away under "See all".

export function LibraryPanel({ project, thread }: { project: Project; thread?: Thread }) {
  const { tab } = useLibrary()
  const { openDecision } = useStore()
  const tasks = useTasks()
  const threads = useThreads(project.id)
  const all = useArtifacts(project.id)
  const { move, remove } = useArtifactActions(project.id)
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState('')
  const [openArtifact, setOpenArtifact] = useState<string | null>(null)
  const query = found.trim().toLowerCase()
  const inScope = (part: string) => !thread || part === thread.part
  const decisions = DECISIONS.filter(
    (d) => d.project === project.id && inScope(d.part) && decisionMatches(d, query)
  ).sort((a, b) => b.at.localeCompare(a.at) || b.loggedAt.localeCompare(a.loggedAt))
  const artifacts = all
    .filter((a) => inScope(a.part) && artifactMatches(a, query))
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
  const selected = all.find((a) => a.id === openArtifact)
  const base = thread ? `/p/${project.id}/t/${thread.id}` : `/p/${project.id}`

  return (
    <aside
      aria-label="Library"
      className="flex w-(--library-w) shrink-0 flex-col border-l border-border"
    >
      <div
        data-title-bar
        className="flex h-(--content-bar-h) shrink-0 items-center gap-2 border-b border-border pr-1.5 pl-5"
      >
        <h2 className="type-section">Library</h2>
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          {thread ? (
            <ThreadIcon thread={thread} style={{ color: pigmentOf(thread) }} />
          ) : (
            <ProjectMark project={project.id} look="tile" className="size-4" />
          )}
          <span className="truncate">{thread?.name ?? project.name}</span>
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto text-muted-foreground"
          aria-label="Close Library"
          onClick={() => setLibrary({ open: false })}
        >
          <X />
        </Button>
      </div>
      <div className="flex shrink-0 items-center gap-2 px-5 pt-4">
        <Tabs value={tab} onValueChange={(v) => setLibrary({ tab: v as LibraryTab })}>
          <TabsList>
            <TabsTrigger value="decisions">Decisions</TabsTrigger>
            <TabsTrigger value="artifacts">Artifacts</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn('ml-auto text-muted-foreground', searching && 'text-foreground')}
          aria-label="Search the Library"
          aria-pressed={searching}
          onClick={() => {
            setSearching(!searching)
            setFound('')
          }}
        >
          <Search />
        </Button>
      </div>
      {searching && (
        <div className="shrink-0 px-5 pt-3">
          <Input
            autoFocus
            value={found}
            onChange={(e) => setFound(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearching(false)
                setFound('')
              }
            }}
            placeholder={tab === 'decisions' ? 'Search decisions' : 'Search artifacts'}
            aria-label={tab === 'decisions' ? 'Search decisions' : 'Search artifacts'}
          />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-4">
        {tab === 'decisions' ? (
          decisions.length ? (
            <ul className="flex flex-col gap-0.5">
              {decisions.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => openDecision(d.id)}
                    className="flex w-full flex-col gap-1 rounded-card-inner px-3 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className={cn(
                        'flex items-center gap-1.5 text-xs text-muted-foreground',
                        d.status === 'flag' && 'text-rose-ink'
                      )}
                    >
                      <StatusIcon status={d.status} className="size-3 shrink-0" />
                      {stateLabel(d.status)}
                    </span>
                    <span className="text-sm">{d.title}</span>
                    <Meta
                      thread={!thread && d.part ? threadOf(project.id, d.part) : undefined}
                      who={PEOPLE[d.owner]?.name ?? d.by}
                      when={d.when}
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              {query ? 'No matches.' : 'No decisions yet.'}
            </p>
          )
        ) : artifacts.length ? (
          <ul className="flex flex-col gap-0.5">
            {artifacts.map((a) => {
              const Icon = SOURCE_ICON[a.source]
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setOpenArtifact(a.id)}
                    className="flex w-full items-start gap-3 rounded-card-inner px-3 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate text-sm">{a.name}</span>
                      <Meta
                        thread={!thread && a.part ? threadOf(project.id, a.part) : undefined}
                        who={PEOPLE[a.owner]?.name}
                        when={a.updated}
                      />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            {query ? 'No matches.' : 'No artifacts yet.'}
          </p>
        )}
      </div>
      <div className="shrink-0 border-t border-border px-3 py-2">
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => navigate(`${base}/${tab}`)}
        >
          {tab === 'decisions' ? 'See all decisions' : 'See all artifacts'}
          <ArrowRight />
        </Button>
      </div>
      <Sheet
        open={!!selected}
        onOpenChange={(o) => {
          if (!o) setOpenArtifact(null)
        }}
      >
        <SheetContent remember="artifact" className="w-full gap-0 overflow-y-auto sm:max-w-md">
          {selected && (
            <SheetColumn>
              <ArtifactSheet
                artifact={selected}
                tasks={tasks}
                threads={threads}
                onMove={(p) => move(selected.id, p)}
                onRemove={() => remove(selected, () => setOpenArtifact(null))}
              />
            </SheetColumn>
          )}
        </SheetContent>
      </Sheet>
    </aside>
  )
}

// "● Marketing · Keller · Today": where it is, who, when.
function Meta({ thread, who, when }: { thread?: Thread; who?: string; when?: string }) {
  const bits = [who, when].filter(Boolean)
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {thread && (
        <>
          <ThreadIcon thread={thread} className="size-3" style={{ color: pigmentOf(thread) }} />
          <span className="truncate">{thread.name}</span>
          {bits.length > 0 && <span aria-hidden>·</span>}
        </>
      )}
      <span className="truncate">{bits.join(' · ')}</span>
    </span>
  )
}
