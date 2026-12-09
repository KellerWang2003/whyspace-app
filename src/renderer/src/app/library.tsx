import { useState } from 'react'
import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DockedPanel } from '@/components/app/docked-panel'
import { PanelExpandButton } from '@/components/app/panel-expand'
import { ProjectMark } from '@/components/app/project-mark'
import { PanelTabsHeader } from '@/components/app/panel-tabs-header'
import { StatusIcon } from '@/components/app/status-badge'
import { againstWords } from '@/components/decisions/decision-card'
import { stateLabel } from '@/lib/marks'
import { useStore } from '@/lib/store'
import { useGoesAgainst } from '@/lib/work'
import { cn } from '@/lib/utils'
import { DECISIONS, PEOPLE, type Project } from '@/lib/workspace'
import { AddTile, ShelfAdd, useAddMenu } from './add-menu'
import { ArtifactShelves, useRepoOverlay } from './artifact-shelf'
import { ArchivedFold } from './archived-artifacts'
import { openArtifact } from './artifact-open'
import { artifactMatches } from './artifact-views'
import { DecisionList, DecisionsFooter, decisionMatches } from './decision-list'
import { pigmentOf } from './hifi-model'
import { ThreadIcon } from './thread-ui'
import { threadOf, type Thread } from './threads'
import { useArtifacts } from './work'
import { ContentBar, type BarCrumb } from './content-bar'
import { ContextCard } from './context-card'
import { ThreadFilter } from './thread-filter'
import { reposOf, useGitHub, workMatches, workOfRepo } from './github-model'
import { setLibrary, useLibrary, type LibraryTab } from './library-state'

// The Library, which people see as "Decisions and artifacts" (Keller, Nov 20 to 21, IA refresh; named for what it
// holds on Nov 29, since "Library" read as Figma's shared components and as Claude's project files): a page's
// decisions and artifacts, one level below the page.
// People rarely go to them as pages, so they left the nav and sit here: the Library button at the right of the
// page's top bar opens it, docked at the page's right for the project or thread you're on. It takes room from the
// page and never covers it, so it isn't a drawer (Keller: it must dock, never overlap). Its expand button lets it fill
// the page with the full lists (Keller, Nov 23), the one way to see everything (Nov 24: no "See all" beside it).
// Under its tabs, on top of its lists, sits the context doc for where you are (Keller, Dec 2): the project's on Home,
// the thread's in a thread (app/context-card.tsx), cut to four lines at full size too. It steps aside while you search.
// Under it, the Thread filter chip says which thread the lists show and picks another (app/thread-filter.tsx).

const LIBRARY_TABS: { value: LibraryTab; label: string }[] = [
  { value: 'artifacts', label: 'Artifacts' },
  { value: 'decisions', label: 'Decisions' }
]

// What the Library holds for a project, or for one thread of it: newest first, matching the search.
function useLibraryLists(project: Project, thread: Thread | undefined, query: string) {
  const all = useArtifacts(project.id)
  useGitHub()
  const inScope = (part: string) => !thread || part === thread.part
  const repos = reposOf(project.id).filter(
    (r) =>
      r.state !== 'private' &&
      inScope(r.thread_id ?? '') &&
      (!query ||
        r.name.toLowerCase().includes(query) ||
        workOfRepo(r).some((w) => workMatches(w, query)))
  )
  const decisions = DECISIONS.filter(
    (d) => d.project === project.id && inScope(d.part) && decisionMatches(d, query)
  ).sort((a, b) => b.at.localeCompare(a.at) || b.loggedAt.localeCompare(a.loggedAt))
  const artifacts = all
    .filter((a) => inScope(a.part) && artifactMatches(a, query))
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
  return { all, decisions, artifacts, repos }
}

export function LibraryPanel({ project, thread }: { project: Project; thread?: Thread }) {
  const { tab } = useLibrary()
  const { openDecision } = useStore()
  const goesAgainst = useGoesAgainst()
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState('')
  const query = found.trim().toLowerCase()
  const { decisions } = useLibraryLists(project, thread, query)
  const add = useAddMenu(project, thread)
  const repo = useRepoOverlay()
  return (
    <DockedPanel id="library" label="Artifacts and decisions" className="w-(--panel-w)">
      {/* Its tabs are its header, like Chat's Context panel (Keller, Nov 21). The page's top bar says where you are,
          so there's no title. Search opens a field in the row below. */}
      <PanelTabsHeader
        tabs={LIBRARY_TABS}
        value={tab}
        onValue={(t) => setLibrary({ tab: t })}
        onClose={() => setLibrary({ open: false })}
        closeLabel="Close artifacts and decisions"
        actions={
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn('text-muted-foreground', searching && 'text-foreground')}
              aria-label="Search artifacts and decisions"
              aria-pressed={searching}
              onClick={() => {
                setSearching(!searching)
                setFound('')
              }}
            >
              <Search />
            </Button>
            <PanelExpandButton
              label="artifacts and decisions"
              onClick={() => setLibrary({ full: true })}
            />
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
        {!query && (
          <ContextCard
            key={`context-${thread?.id ?? project.id}`}
            project={project}
            thread={thread}
            compact
            className="mb-3"
          />
        )}
        {/* Artifacts sit on a shelf per thread, which names it, so only Decisions needs the filter. */}
        {tab === 'decisions' && <ThreadFilter project={project} thread={thread} className="mb-2" />}
        {tab === 'decisions' ? (
          decisions.length ? (
            <ul className="flex flex-col gap-0.5">
              {decisions.map((d) => {
                const other = goesAgainst(d)
                return (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => openDecision(d.id)}
                      className="flex w-full flex-col gap-1 rounded-card-inner px-3 py-2.5 text-left outline-none hover:bg-muted focus-ring"
                    >
                      {/* One that goes against another says so in its mark's place, as on the Decisions page
                        (Keller, Dec 8). */}
                      {other ? (
                        <span className="truncate text-xs text-muted-foreground">
                          <span className="text-rose-ink">Goes against</span>{' '}
                          {againstWords(other, true)}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <StatusIcon status={d.status} className="size-3 shrink-0" />
                          {stateLabel(d.status)}
                        </span>
                      )}
                      <span className="text-sm">{d.title}</span>
                      <Meta
                        thread={!thread && d.part ? threadOf(project.id, d.part) : undefined}
                        who={PEOPLE[d.owner]?.name ?? d.by}
                        when={d.when}
                      />
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              {query ? 'No matches.' : 'No decisions yet.'}
            </p>
          )
        ) : (
          <ArtifactShelves
            projectId={project.id}
            thread={thread}
            query={query}
            bringing={add.bringing}
            addTo={(t) => add.button(<ShelfAdd name={t.name} />, t.part)}
            addTile={(t) => add.button(<AddTile />, t.part)}
            empty={
              query ? (
                <p className="px-3 py-2 text-sm text-muted-foreground">No matches.</p>
              ) : (
                add.button(<AddTile />)
              )
            }
            onOpenArtifact={(a) => openArtifact(a.id)}
            onOpenRepo={repo.open}
          />
        )}
        {/* Archived ones fold at the end (Keller, Dec 6). */}
        {tab === 'artifacts' && (
          <ArchivedFold
            projectId={project.id}
            thread={thread}
            query={query}
            className="mt-5"
            onOpenArtifact={(a) => openArtifact(a.id)}
          />
        )}
      </div>
      {repo.overlay}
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

// The Library at full size (Keller, Nov 23, like Done for you): the page's top bar says where you are and the
// panel's name, with the shrink button and the X at its right. Its tabs with counts, and on the right a search
// button and Add artifact; then the context doc and the full lists. A decision or an artifact opens over it, so you
// stay where you are.
export function LibraryFull({ project, thread }: { project: Project; thread?: Thread }) {
  const { tab } = useLibrary()
  const [found, setFound] = useState('')
  const [searching, setSearching] = useState(false)
  const query = found.trim().toLowerCase()
  const { decisions, artifacts, repos } = useLibraryLists(project, thread, query)
  const counts = { decisions: decisions.length, artifacts: artifacts.length + repos.length }
  const add = useAddMenu(project, thread)
  const repo = useRepoOverlay()
  // The project and the thread in the top bar close it as they go there (Keller, Dec 6), like its X.
  const close = () => setLibrary({ open: false })
  const crumbs: BarCrumb[] = [
    {
      label: project.name,
      to: `/p/${project.id}/home`,
      icon: <ProjectMark project={project.id} look="tile" className="size-5" />,
      onClick: close
    },
    ...(thread
      ? [
          {
            label: thread.name,
            to: `/p/${project.id}/t/${thread.id}`,
            icon: <ThreadIcon thread={thread} style={{ color: pigmentOf(thread) }} />,
            onClick: close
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
              label="artifacts and decisions"
              onClick={() => setLibrary({ full: false })}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label="Close artifacts and decisions"
              onClick={close}
            >
              <X />
            </Button>
          </>
        }
      >
        <span className="truncate px-1">Decisions and artifacts</span>
      </ContentBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* No column of threads on the left (Keller, Dec 6): the nav's thread tabs already switch between them. */}
        <div className="mx-auto flex w-full max-w-7xl p-6 sm:p-10">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            {/* The top bar already names the page, so the tabs are its heading, in the serif heading
                size (Keller, Dec 2, picked C). The h1 stays for screen readers. */}
            <h1 className="sr-only">Artifacts and decisions</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Tabs value={tab} onValueChange={(t) => setLibrary({ tab: t as LibraryTab })}>
                <TabsList variant="line" className="-ml-2 h-auto! gap-2">
                  {LIBRARY_TABS.map((t) => (
                    <TabsTrigger
                      key={t.value}
                      value={t.value}
                      className="type-heading! gap-2 pb-1.5 text-muted-foreground data-active:text-foreground"
                    >
                      {t.label}
                      <span className="font-sans text-base text-muted-foreground tabular-nums">
                        {counts[t.value]}
                      </span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              {/* On the right: search, a button that opens into the bar, then Add artifact (Keller, Dec 6). */}
              <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2">
                {searching || found ? (
                  <div className="relative w-full max-w-72 min-w-0">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      autoFocus
                      value={found}
                      onChange={(e) => setFound(e.target.value)}
                      onBlur={() => setSearching(false)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setFound('')
                          setSearching(false)
                        }
                      }}
                      placeholder={tab === 'decisions' ? 'Search decisions' : 'Search artifacts'}
                      aria-label={tab === 'decisions' ? 'Search decisions' : 'Search artifacts'}
                      className="pl-8"
                    />
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground"
                    aria-label={tab === 'decisions' ? 'Search decisions' : 'Search artifacts'}
                    onClick={() => setSearching(true)}
                  >
                    <Search />
                  </Button>
                )}
                {tab === 'artifacts' && add.button()}
              </div>
            </div>
            {/* The context doc sits under the tabs, cut to four lines like in the panel, so the lists stay in
                view (Keller, Dec 2). */}
            {!query && (
              <ContextCard
                key={`context-${thread?.id ?? project.id}`}
                project={project}
                thread={thread}
                compact
              />
            )}
            {/* The same lists as the Decisions and Artifacts pages, with their views, filters and map, so the
                expand button is the one way to see everything (Keller, Nov 24: no "See all" beside it). */}
            {tab === 'decisions' ? (
              <DecisionList
                key={thread?.id ?? project.id}
                projectId={project.id}
                decisions={DECISIONS.filter(
                  (d) => d.project === project.id && (!thread || d.part === thread.part)
                )}
                thread={thread}
                search={found}
                inPlace
              />
            ) : (
              <ArtifactShelves
                projectId={project.id}
                thread={thread}
                query={query}
                wrap
                headless={!!thread}
                bringing={add.bringing}
                addTile={(t) => add.button(<AddTile />, t.part)}
                empty={
                  <p className="py-12 text-center text-sm text-muted-foreground">
                    {query ? 'No matches.' : 'No artifacts yet.'}
                  </p>
                }
                onOpenArtifact={(a) => openArtifact(a.id)}
                onOpenRepo={repo.open}
              />
            )}
            {tab === 'artifacts' && (
              <ArchivedFold
                projectId={project.id}
                thread={thread}
                query={query}
                wrap
                className="mt-3"
                onOpenArtifact={(a) => openArtifact(a.id)}
              />
            )}
          </div>
        </div>
      </div>
      {tab === 'decisions' && <DecisionsFooter />}
      {repo.overlay}
    </div>
  )
}
