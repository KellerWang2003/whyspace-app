import { useState } from 'react'
import { ArrowRight, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetColumn, SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DockedPanel } from '@/components/app/docked-panel'
import { PanelExpandButton } from '@/components/app/panel-expand'
import { ProjectMark } from '@/components/app/project-mark'
import { PanelTabsHeader } from '@/components/app/panel-tabs-header'
import { StatusIcon } from '@/components/app/status-badge'
import { stateLabel } from '@/lib/marks'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { useTasks } from '@/lib/work'
import { cn } from '@/lib/utils'
import { DECISIONS, PEOPLE, type Project } from '@/lib/workspace'
import { SOURCE_ICON, ArtifactSheet, Tile, stateOf } from './artifact-parts'
import { artifactMatches, useArtifactActions } from './artifact-views'
import { decisionMatches } from './decision-list'
import { pigmentOf } from './hifi-model'
import { ThreadIcon } from './thread-ui'
import { threadOf, useThreads, type Thread } from './threads'
import { useArtifacts } from './work'
import { ContentBar, type BarCrumb } from './content-bar'
import { setLibrary, useLibrary, type LibraryTab } from './library-state'

// The Library (Keller, Nov 20 to 21, IA refresh): a page's decisions and artifacts, one level below the page.
// People rarely go to them as pages, so they left the nav and sit here: the Library button at the right of the
// page's top bar opens it, docked at the page's right for the project or thread you're on. It takes room from the
// page and never covers it, so it isn't a drawer (Keller: it must dock, never overlap). The full lists stay one
// click away under "See all". Its expand button lets it fill the page, with a table of decisions and the artifacts
// as they look (Keller, Nov 23).

const LIBRARY_TABS: { value: LibraryTab; label: string }[] = [
  { value: 'decisions', label: 'Decisions' },
  { value: 'artifacts', label: 'Artifacts' }
]

// What the Library holds for a project, or for one thread of it: newest first, matching the search.
function useLibraryLists(project: Project, thread: Thread | undefined, query: string) {
  const all = useArtifacts(project.id)
  const inScope = (part: string) => !thread || part === thread.part
  const decisions = DECISIONS.filter(
    (d) => d.project === project.id && inScope(d.part) && decisionMatches(d, query)
  ).sort((a, b) => b.at.localeCompare(a.at) || b.loggedAt.localeCompare(a.loggedAt))
  const artifacts = all
    .filter((a) => inScope(a.part) && artifactMatches(a, query))
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
  return { all, decisions, artifacts }
}

// An artifact opens in its drawer, from the panel or the full view.
function LibraryArtifactSheet({
  project,
  id,
  onClose
}: {
  project: Project
  id: string | null
  onClose: () => void
}) {
  const tasks = useTasks()
  const threads = useThreads(project.id)
  const all = useArtifacts(project.id)
  const { move, remove } = useArtifactActions(project.id)
  const selected = all.find((a) => a.id === id)
  return (
    <Sheet
      open={!!selected}
      onOpenChange={(o) => {
        if (!o) onClose()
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
              onRemove={() => remove(selected, onClose)}
            />
          </SheetColumn>
        )}
      </SheetContent>
    </Sheet>
  )
}

export function LibraryPanel({ project, thread }: { project: Project; thread?: Thread }) {
  const { tab } = useLibrary()
  const { openDecision } = useStore()
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState('')
  const [openArtifact, setOpenArtifact] = useState<string | null>(null)
  const query = found.trim().toLowerCase()
  const { decisions, artifacts } = useLibraryLists(project, thread, query)
  const base = thread ? `/p/${project.id}/t/${thread.id}` : `/p/${project.id}`

  return (
    <DockedPanel id="library" label="Library" className="w-(--panel-w)">
      {/* Its tabs are its header, like Chat's Context panel (Keller, Nov 21). The page's top bar says where you are,
          so there's no title. Search opens a field in the row below. */}
      <PanelTabsHeader
        tabs={LIBRARY_TABS}
        value={tab}
        onValue={(t) => setLibrary({ tab: t })}
        onClose={() => setLibrary({ open: false })}
        closeLabel="Close Library"
        actions={
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn('text-muted-foreground', searching && 'text-foreground')}
              aria-label="Search the Library"
              aria-pressed={searching}
              onClick={() => {
                setSearching(!searching)
                setFound('')
              }}
            >
              <Search />
            </Button>
            <PanelExpandButton label="the Library" onClick={() => setLibrary({ full: true })} />
          </>
        }
      />
      {searching && (
        <div className="shrink-0 px-4 pt-3">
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
      <LibraryArtifactSheet
        project={project}
        id={openArtifact}
        onClose={() => setOpenArtifact(null)}
      />
    </DockedPanel>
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

// ---- Expanded: the Library fills the page ------------------------------------------------------------------------

// The Library at full size (Keller, Nov 23, like Done for you): the page's top bar says where you are and "Library",
// with the shrink button and the X at its right. Under the title, its tabs with counts and a search; decisions as a
// table, artifacts as they look. A row opens the decision or the artifact's drawer, as in the panel.
export function LibraryFull({ project, thread }: { project: Project; thread?: Thread }) {
  const { tab } = useLibrary()
  const { openDecision } = useStore()
  const tasks = useTasks()
  const [found, setFound] = useState('')
  const [openArtifact, setOpenArtifact] = useState<string | null>(null)
  const query = found.trim().toLowerCase()
  const { decisions, artifacts } = useLibraryLists(project, thread, query)
  const counts = { decisions: decisions.length, artifacts: artifacts.length }
  const crumbs: BarCrumb[] = [
    {
      label: project.name,
      to: `/p/${project.id}/home`,
      icon: <ProjectMark project={project.id} look="tile" className="size-5" />
    },
    ...(thread
      ? [
          {
            label: thread.name,
            to: `/p/${project.id}/t/${thread.id}`,
            icon: <ThreadIcon thread={thread} style={{ color: pigmentOf(thread) }} />
          }
        ]
      : [])
  ]
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ContentBar
        crumbs={crumbs}
        actions={
          <>
            <PanelExpandButton
              expanded
              label="the Library"
              onClick={() => setLibrary({ full: false })}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label="Close Library"
              onClick={() => setLibrary({ open: false })}
            >
              <X />
            </Button>
          </>
        }
      >
        <span className="truncate px-1">Library</span>
      </ContentBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6 sm:p-10">
          <h1 className="type-title">Library</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Tabs value={tab} onValueChange={(t) => setLibrary({ tab: t as LibraryTab })}>
              <TabsList variant="line" className="-ml-2">
                {LIBRARY_TABS.map((t) => (
                  <TabsTrigger key={t.value} value={t.value}>
                    {t.label}
                    <span className="text-muted-foreground tabular-nums">{counts[t.value]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="relative ml-auto w-full max-w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={found}
                onChange={(e) => setFound(e.target.value)}
                placeholder={tab === 'decisions' ? 'Search decisions' : 'Search artifacts'}
                aria-label={tab === 'decisions' ? 'Search decisions' : 'Search artifacts'}
                className="pl-8"
              />
            </div>
          </div>
          {tab === 'decisions' ? (
            decisions.length ? (
              <div role="table" aria-label="Decisions" className="flex flex-col text-sm">
                <div
                  role="row"
                  className="flex items-center gap-6 border-b px-2 pb-2 type-caption text-muted-foreground"
                >
                  <span role="columnheader" className="w-28 shrink-0">
                    State
                  </span>
                  <span role="columnheader" className="min-w-0 flex-1">
                    Decision
                  </span>
                  {!thread && (
                    <span role="columnheader" className="w-40 shrink-0">
                      Thread
                    </span>
                  )}
                  <span role="columnheader" className="w-32 shrink-0">
                    Who
                  </span>
                  <span role="columnheader" className="w-24 shrink-0">
                    When
                  </span>
                </div>
                {decisions.map((d) => {
                  const t = !thread && d.part ? threadOf(project.id, d.part) : undefined
                  return (
                    <button
                      key={d.id}
                      role="row"
                      type="button"
                      onClick={() => openDecision(d.id)}
                      className="flex w-full items-start gap-6 border-b px-2 py-3 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        role="cell"
                        className={cn(
                          'flex w-28 shrink-0 items-center gap-1.5 text-muted-foreground',
                          d.status === 'flag' && 'text-rose-ink'
                        )}
                      >
                        <StatusIcon status={d.status} className="size-3 shrink-0" />
                        {stateLabel(d.status)}
                      </span>
                      <span role="cell" className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span>{d.title}</span>
                        {d.why && (
                          <span className="line-clamp-1 text-muted-foreground">{d.why}</span>
                        )}
                      </span>
                      {!thread && (
                        <span
                          role="cell"
                          className="flex w-40 shrink-0 items-center gap-1.5 text-muted-foreground"
                        >
                          {t && (
                            <>
                              <ThreadIcon
                                thread={t}
                                className="size-3"
                                style={{ color: pigmentOf(t) }}
                              />
                              <span className="truncate">{t.name}</span>
                            </>
                          )}
                        </span>
                      )}
                      <span role="cell" className="w-32 shrink-0 truncate text-muted-foreground">
                        {PEOPLE[d.owner]?.name ?? d.by}
                      </span>
                      <span role="cell" className="w-24 shrink-0 text-muted-foreground">
                        {d.when}
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {query ? 'No matches.' : 'No decisions yet.'}
              </p>
            )
          ) : artifacts.length ? (
            <div className="flex flex-wrap gap-3">
              {artifacts.map((a) => (
                <Tile
                  key={a.id}
                  artifact={a}
                  needsUpdate={stateOf(a, tasks).pending.length > 0}
                  onOpen={() => setOpenArtifact(a.id)}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {query ? 'No matches.' : 'No artifacts yet.'}
            </p>
          )}
        </div>
      </div>
      <LibraryArtifactSheet
        project={project}
        id={openArtifact}
        onClose={() => setOpenArtifact(null)}
      />
    </div>
  )
}
