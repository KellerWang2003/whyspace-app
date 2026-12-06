import { useState, type ReactNode } from 'react'
import { Plus, Search, Shapes, X } from 'lucide-react'
import { navigate } from '@/lib/router'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ArtifactTile } from '@/components/app/artifact-card'
import { ArtifactDrawer } from '@/components/app/artifact-drawer'
import { DockedPanel } from '@/components/app/docked-panel'
import { GitHubMark, RepoBringing, RepoRow } from '@/components/app/github'
import { PanelExpandButton } from '@/components/app/panel-expand'
import { ProjectMark } from '@/components/app/project-mark'
import { PanelTabsHeader } from '@/components/app/panel-tabs-header'
import { StatusIcon } from '@/components/app/status-badge'
import { stateLabel } from '@/lib/marks'
import { useStore } from '@/lib/store'
import { useScrollFade } from '@/lib/use-scroll-fade'
import { cn } from '@/lib/utils'
import { DECISIONS, PEOPLE, type Project } from '@/lib/workspace'
import { AddArtifactDialog } from './artifact-parts'
import {
  artifactMatches,
  HomeArtifacts,
  ThreadArtifacts,
  useArtifactActions
} from './artifact-views'
import { DecisionList, DecisionsFooter, decisionMatches } from './decision-list'
import { pigmentOf } from './hifi-model'
import { ThreadIcon } from './thread-ui'
import { threadOf, useArchived, useThreads, type Thread } from './threads'
import { useArtifacts, type Item } from './work'
import { ContentBar, type BarCrumb } from './content-bar'
import { ContextCard } from './context-card'
import { ThreadFilter } from './thread-filter'
import {
  linkToProject,
  reposOf,
  useGitHub,
  useLinkAfterGitHub,
  workMatches,
  workOf,
  type Repo,
  type Work
} from './github-model'
import { setLibrary, useLibrary, type LibraryTab } from './library-state'
import { LinkRepoDialog } from './project-github'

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
  { value: 'decisions', label: 'Decisions' },
  { value: 'artifacts', label: 'Artifacts' }
]

// What the Library holds for a project, or for one thread of it: newest first, matching the search.
function useLibraryLists(project: Project, thread: Thread | undefined, query: string) {
  const all = useArtifacts(project.id)
  const repos = useRepoLists(project.id, thread, query)
  const inScope = (part: string) => !thread || part === thread.part
  const decisions = DECISIONS.filter(
    (d) => d.project === project.id && inScope(d.part) && decisionMatches(d, query)
  ).sort((a, b) => b.at.localeCompare(a.at) || b.loggedAt.localeCompare(a.loggedAt))
  const artifacts = all
    .filter((a) => inScope(a.part) && artifactMatches(a, query))
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
  return { all, decisions, artifacts, repos }
}

type RepoList = { repo: Repo; work: Work[] }[]

// The project's linked GitHub repos, each with its pull requests and branches: all of them on
// Home, and in a thread only the repos with something on it. A search keeps the repos whose name
// or work matches it. The newest activity comes first. One that went private was unlinked, so only
// Project settings › GitHub still says so.
function useRepoLists(projectId: string, thread: Thread | undefined, query: string): RepoList {
  useGitHub()
  const work = workOf(projectId, thread ? thread.id : undefined)
  const newest = (r: RepoList[number]) =>
    r.work[0]?.last_at ?? r.repo.last_activity_at ?? r.repo.linked_at
  return reposOf(projectId)
    .filter((repo) => repo.state !== 'private')
    .map((repo) => {
      const mine = work.filter((w) => w.project_repo_id === repo.id)
      const named = !query || repo.name.toLowerCase().includes(query)
      return { repo, work: named ? mine : mine.filter((w) => workMatches(w, query)), named }
    })
    .filter((r) => r.work.length > 0 || (!thread && r.named))
    .map(({ repo, work }) => ({ repo, work }))
    .sort((a, b) => newest(b).localeCompare(newest(a)))
}

// Repos in their own cards among the artifacts (Keller, Dec 5), each opening to its pull requests
// and branches. In the panel the first one opens by itself and a search opens every one it finds;
// the full view opens them all, with the done ones too.
function RepoRows({
  repos,
  query,
  everything = false
}: {
  repos: RepoList
  query: string
  everything?: boolean
}) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  return repos.map(({ repo, work }, i) => (
    <li key={repo.id} className="col-span-full">
      <RepoRow
        repo={repo}
        work={work}
        threads
        everything={everything}
        open={toggled[repo.id] ?? (everything || Boolean(query) || i === 0)}
        onOpenChange={(open) => setToggled((t) => ({ ...t, [repo.id]: open }))}
      />
    </li>
  ))
}

// The panel's artifacts (Keller, Dec 5), like the full view's: a shelf per thread, its tiles in a row that scrolls
// sideways and runs to the panel's edge, so every tile keeps its one size whatever the panel's width. Home has the
// project's own artifacts first, then each thread, then archived threads that still hold some; a thread shows only
// its own. A thread with nothing in it (or nothing that matches a search) has no shelf.
function ArtifactShelves({
  project,
  thread,
  artifacts,
  onOpen
}: {
  project: Project
  thread?: Thread
  artifacts: Item[]
  onOpen: (a: Item) => void
}) {
  const threads = useThreads(project.id)
  const archived = useArchived(project.id)
  const shelves = thread
    ? [thread]
    : [threadOf(project.id, ''), ...threads, ...archived].filter(
        (t, i, all) => all.findIndex((x) => x.part === t.part) === i
      )
  return shelves.map((t) => {
    const items = artifacts.filter((a) => a.part === t.part)
    return items.length ? (
      <Shelf
        key={t.id}
        project={project}
        thread={t}
        here={!!thread}
        items={items}
        onOpen={onOpen}
      />
    ) : null
  })
}

function Shelf({
  project,
  thread,
  here,
  items,
  onOpen
}: {
  project: Project
  thread: Thread
  // The thread you're on: its name doesn't need to take you there.
  here: boolean
  items: Item[]
  onOpen: (a: Item) => void
}) {
  const fade = useScrollFade<HTMLDivElement>({ wheel: false })
  const name = (
    <>
      <ThreadIcon
        thread={thread}
        className={cn(thread.archived && 'opacity-50')}
        style={thread.part ? { color: pigmentOf(thread) } : undefined}
      />
      <span className="truncate">{thread.name}</span>
    </>
  )
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="flex h-6 min-w-0 items-center gap-2 px-1 text-sm font-medium">
        {thread.part && !here ? (
          <button
            type="button"
            onClick={() => navigate(`/p/${project.id}/t/${thread.id}`)}
            className={cn(
              'flex min-w-0 items-center gap-1.5 rounded-sm outline-none hover:underline focus-ring',
              thread.archived && 'text-muted-foreground'
            )}
          >
            {name}
          </button>
        ) : (
          <span className="flex min-w-0 items-center gap-1.5">{name}</span>
        )}
        <span className="text-xs text-muted-foreground tabular-nums">{items.length}</span>
      </h3>
      <div ref={fade} className="scroll-fade -mx-3 flex gap-2 overflow-x-auto px-3">
        {items.map((a) => (
          <ArtifactTile key={a.id} artifact={a} onOpen={() => onOpen(a)} />
        ))}
      </div>
    </section>
  )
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
  const threads = useThreads(project.id)
  const all = useArtifacts(project.id)
  const { move, remove } = useArtifactActions(project.id)
  const selected = all.find((a) => a.id === id)
  return (
    <ArtifactDrawer
      artifact={selected}
      onClose={onClose}
      threads={threads}
      onMove={(p) => selected && move(selected.id, p)}
      onRemove={() => selected && remove(selected, onClose)}
    />
  )
}

// + on the artifacts adds one, or links a GitHub repo to the project (Keller, Dec 5, picked A). Anyone in the
// project links a repo, limited access included; an archived project takes neither, and an archived thread
// takes no new artifacts. GitHub sends you back to this page if you go there to add Whyspace.
function useAddMenu(project: Project, thread: Thread | undefined) {
  const [adding, setAdding] = useState(false)
  const [linking, setLinking] = useState(false)
  const [bringing, setBringing] = useState<string | null>(null)
  const threads = useThreads(project.id)
  const back = thread ? `/p/${project.id}/t/${thread.id}` : `/p/${project.id}/home`
  const link = (repo: string, quiet = false): void => {
    setLinking(false)
    setBringing(repo)
    void linkToProject(project.id, repo, quiet).then(() => setBringing(null))
  }
  useLinkAfterGitHub(project.id, (repo) => link(repo, true))
  const menu = project.archived ? null : (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            aria-label="Add to artifacts"
          />
        }
      >
        <Plus />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {!thread?.archived && (
          <DropdownMenuItem onClick={() => setAdding(true)}>
            <Shapes />
            Add artifact
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => setLinking(true)}>
          <GitHubMark />
          Link a GitHub repo
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const dialogs = (
    <>
      <AddArtifactDialog
        projectId={project.id}
        open={adding}
        thread={thread?.part}
        threads={threads}
        onClose={() => setAdding(false)}
      />
      <LinkRepoDialog
        project={project}
        back={back}
        open={linking}
        onOpenChange={setLinking}
        onLink={(repo) => link(repo)}
      />
    </>
  )
  return { menu, dialogs, bringing: bringing?.split('/')[1] ?? null }
}

export function LibraryPanel({ project, thread }: { project: Project; thread?: Thread }) {
  const { tab } = useLibrary()
  const { openDecision } = useStore()
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState('')
  const [openArtifact, setOpenArtifact] = useState<string | null>(null)
  const query = found.trim().toLowerCase()
  const { decisions, artifacts, repos } = useLibraryLists(project, thread, query)
  const add = useAddMenu(project, thread)
  return (
    <DockedPanel id="library" label="Decisions and artifacts" className="w-(--panel-w)">
      {/* Its tabs are its header, like Chat's Context panel (Keller, Nov 21). The page's top bar says where you are,
          so there's no title. Search opens a field in the row below. */}
      <PanelTabsHeader
        tabs={LIBRARY_TABS}
        value={tab}
        onValue={(t) => setLibrary({ tab: t })}
        onClose={() => setLibrary({ open: false })}
        closeLabel="Close decisions and artifacts"
        actions={
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn('text-muted-foreground', searching && 'text-foreground')}
              aria-label="Search decisions and artifacts"
              aria-pressed={searching}
              onClick={() => {
                setSearching(!searching)
                setFound('')
              }}
            >
              <Search />
            </Button>
            {tab === 'artifacts' && add.menu}
            <PanelExpandButton
              label="decisions and artifacts"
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
              {decisions.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => openDecision(d.id)}
                    className="flex w-full flex-col gap-1 rounded-card-inner px-3 py-2.5 text-left outline-none hover:bg-muted focus-ring"
                  >
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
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
        ) : artifacts.length || repos.length || add.bringing ? (
          <div className="flex flex-col gap-4">
            {(repos.length > 0 || add.bringing) && (
              <ul className="flex flex-col gap-2">
                {add.bringing && (
                  <li>
                    <RepoBringing name={add.bringing} />
                  </li>
                )}
                <RepoRows repos={repos} query={query} />
              </ul>
            )}
            <ArtifactShelves
              project={project}
              thread={thread}
              artifacts={artifacts}
              onOpen={(a) => setOpenArtifact(a.id)}
            />
          </div>
        ) : (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            {query ? 'No matches.' : 'No artifacts yet.'}
          </p>
        )}
      </div>
      <LibraryArtifactSheet
        project={project}
        id={openArtifact}
        onClose={() => setOpenArtifact(null)}
      />
      {add.dialogs}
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
// panel's name, with the shrink button and the X at its right. On the left, the project and its threads to switch
// between; beside them its tabs with counts and a search, then the context doc and the full lists. A decision or an
// artifact opens over it, so you stay where you are.
export function LibraryFull({ project, thread }: { project: Project; thread?: Thread }) {
  const { tab } = useLibrary()
  const [found, setFound] = useState('')
  const query = found.trim().toLowerCase()
  const { decisions, artifacts, repos } = useLibraryLists(project, thread, query)
  const counts = { decisions: decisions.length, artifacts: artifacts.length + repos.length }
  const add = useAddMenu(project, thread)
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
              label="decisions and artifacts"
              onClick={() => setLibrary({ full: false })}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label="Close decisions and artifacts"
              onClick={() => setLibrary({ open: false })}
            >
              <X />
            </Button>
          </>
        }
      >
        <span className="truncate px-1">Decisions and artifacts</span>
      </ContentBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* The project and its threads sit in a column on the left, so you switch between them without leaving
            (Keller, Dec 2, picked A). Picking one opens that page with the view still expanded. */}
        <div className="mx-auto flex w-full max-w-7xl gap-8 p-6 sm:p-10">
          <ScopeList project={project} thread={thread} tab={tab} />
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            {/* The top bar already names the page, so the tabs are its heading, in the serif heading
                size (Keller, Dec 2, picked C). The h1 stays for screen readers. */}
            <h1 className="sr-only">Decisions and artifacts</h1>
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
              {tab === 'artifacts' && add.menu}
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
            ) : thread ? (
              <ThreadArtifacts
                key={thread.id}
                projectId={project.id}
                thread={thread}
                search={found}
                inPlace
              />
            ) : (
              <HomeArtifacts key={project.id} projectId={project.id} search={found} inPlace />
            )}
            {tab === 'artifacts' && (repos.length > 0 || add.bringing) && (
              <section className="flex flex-col gap-3">
                <h2 className="flex items-center gap-2 type-section">
                  <GitHubMark className="size-4" />
                  Repos
                </h2>
                <ul className="flex max-w-2xl flex-col gap-2">
                  {add.bringing && (
                    <li>
                      <RepoBringing name={add.bringing} />
                    </li>
                  )}
                  <RepoRows repos={repos} query={query} everything />
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
      {tab === 'decisions' && <DecisionsFooter />}
      {add.dialogs}
    </div>
  )
}

// The column on the left of the full view: the whole project, then each live thread, with how many decisions or
// artifacts it holds for the tab you're on. An archived thread you opened shows at the end, so you can see where
// you are. Narrow windows leave it out; the top bar's crumbs still go back to the project.
function ScopeList({
  project,
  thread,
  tab
}: {
  project: Project
  thread?: Thread
  tab: LibraryTab
}) {
  const live = useThreads(project.id)
  const artifacts = useArtifacts(project.id)
  const threads = thread && !live.some((t) => t.id === thread.id) ? [...live, thread] : live
  const count = (part?: string) =>
    tab === 'decisions'
      ? DECISIONS.filter((d) => d.project === project.id && (!part || d.part === part)).length
      : artifacts.filter((a) => !part || a.part === part).length
  return (
    <nav
      aria-label="Project and threads"
      className="sticky top-0 hidden w-52 shrink-0 self-start pt-1 lg:block"
    >
      <ul className="flex flex-col gap-0.5">
        <ScopeRow
          label="Whole project"
          icon={<ProjectMark project={project.id} look="tile" className="size-4" />}
          active={!thread}
          count={count()}
          onClick={() => navigate(`/p/${project.id}/home`)}
        />
        {threads.length > 0 && (
          <li aria-hidden className="px-2.5 pt-4 pb-1 text-xs text-muted-foreground">
            Threads
          </li>
        )}
        {threads.map((t) => (
          <ScopeRow
            key={t.id}
            label={t.name}
            icon={<ThreadIcon thread={t} className="size-4" style={{ color: pigmentOf(t) }} />}
            active={thread?.id === t.id}
            count={count(t.part)}
            onClick={() => navigate(`/p/${project.id}/t/${t.id}`)}
          />
        ))}
      </ul>
    </nav>
  )
}

function ScopeRow({
  label,
  icon,
  active,
  count,
  onClick
}: {
  label: string
  icon: ReactNode
  active: boolean
  count: number
  onClick: () => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-card-inner px-2.5 py-1.5 text-left text-sm outline-none hover:bg-muted focus-ring',
          active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
        )}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      </button>
    </li>
  )
}
