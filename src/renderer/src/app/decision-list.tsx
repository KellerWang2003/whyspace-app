import { useEffect, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Group,
  LayoutList,
  Network,
  Sparkles,
  Split,
  X
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { FilterMenu, ViewActions, ViewSegments } from '@/components/app/view-tabs'
import { ThreadToolbar } from './thread-toolbar'
import { SortableHead } from '@/components/app/sortable-table'
import { MarkIcon, StatusIcon, StatusLegend } from '@/components/app/status-badge'
import { VersionTag, againstWords } from '@/components/decisions/decision-card'
import { archivedLine } from './card-model'
import { PEOPLE, archivedDecisions, decisionDay, reachOf, type Decision } from '@/lib/workspace'
import { restoreNow } from '@/lib/decision-actions'
import { onFilterDecisions } from '@/lib/ask'
import { navigate } from '@/lib/router'
import { MARKS, MARK_LABEL, markOf, stateLabel, type Mark } from '@/lib/marks'
import { useSavedViews, type SavedView } from '@/lib/saved-views'
import { useStore } from '@/lib/store'
import { useSort, type Sort } from '@/lib/use-sort'
import { useGoesAgainst, useTasks, useWithdrawn } from '@/lib/work'
import { cn } from '@/lib/utils'
import { todayNumber } from '@/lib/days'
import { DecisionMap, type MapGroup } from './decision-map'
import { ThreadTag } from './thread-ui'
import { useAllThreads, type Thread } from './threads'
import { EmptyStart } from './empty-start'
import { Illo } from '@/components/brand/illo/pieces'

// Decisions. On Home: every thread, newest first, with saved views and a Thread column.
// On a thread page: that thread only, filters but no views. Both switch between List and Map.

// archived: the archived decisions instead of the others, each with Restore. They only show as a list.
// group: what the map gathers decisions by, a view setting like the layout.
type Filters = {
  thread: string
  state: 'all' | Mark
  update: boolean
  week: boolean
  archived: boolean
  layout: 'list' | 'map'
  group: MapGroup
}
type SortKey = 'thread' | 'title' | 'state' | 'by' | 'date' | 'reach' | 'archived'
const BLANK: Filters = {
  thread: 'all',
  state: 'all',
  update: false,
  week: false,
  archived: false,
  layout: 'list',
  group: 'thread'
}
const GROUPS: [MapGroup, string][] = [
  ['thread', 'Thread'],
  ['person', 'Decided by'],
  ['none', 'None']
]
// The views everyone starts with.
const BUILT_IN: SavedView<Filters>[] = [
  { id: 'all', name: 'All', filters: BLANK, sort: null, locked: true },
  { id: 'open', name: 'Open questions', filters: { ...BLANK, state: 'empty' }, sort: null },
  { id: 'update', name: 'Needs update', filters: { ...BLANK, update: true }, sort: null }
]
// The day a decision was made, or the day an open question is due.
const dateOf = (d: Decision) => decisionDay(d)
const NO_DATE = 1e9

// What the marks mean: a full-width footer along the bottom of the page, under Decisions (list and map).
export function DecisionsFooter() {
  return (
    <footer className="shrink-0 border-t bg-background px-4 py-2">
      <StatusLegend className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground" />
    </footer>
  )
}

export function DecisionList({
  projectId,
  decisions,
  thread,
  search = '',
  inPlace = false
}: {
  projectId: string
  decisions: Decision[]
  thread?: Thread
  search?: string
  // The Library's full view: a decision opens over the page instead of following its link.
  inPlace?: boolean
}) {
  const views = useSavedViews<Filters>({ page: 'decisions', projectId }, BUILT_IN, BLANK)
  const [local, setLocal] = useState<Filters>(BLANK)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [localSort, setLocalSort] = useState<Sort<SortKey>>(null)
  const filters = thread ? local : views.active.filters
  const setFilters = (f: Partial<Filters>) =>
    thread ? setLocal((x) => ({ ...x, ...f })) : views.setFilters(f)
  // Archived threads still own their work here; they sort last and show in the filter while they have some.
  const threads = useAllThreads(projectId).filter(
    (t) => !t.archived || decisions.some((x) => x.part === t.part)
  )
  const tasks = useTasks()
  const withdrawn = useWithdrawn()
  const goesAgainst = useGoesAgainst()
  const { openDecision } = useStore()
  const [asked, setAsked] = useState<{ ids: string[]; question: string } | null>(null)
  useEffect(
    () => (thread ? undefined : onFilterDecisions((ids, question) => setAsked({ ids, question }))),
    [thread]
  )

  const order = (part: string) => threads.findIndex((t) => t.part === part)
  const query = search.trim().toLowerCase()
  // A view saved before Nov 25 can still name a mark that's gone (◉ or ▲): it shows every state.
  const state = filters.state === 'all' || MARKS.includes(filters.state) ? filters.state : 'all'
  const archived = archivedDecisions(projectId).filter((d) => !thread || d.part === thread.part)
  const showArchived = filters.archived && filters.layout === 'list'
  const shown = (showArchived ? archived : decisions).filter(
    (d) =>
      (showArchived || !withdrawn(d)) &&
      (thread || filters.thread === 'all' || d.part === filters.thread) &&
      (state === 'all' || markOf(d.status) === state) &&
      (!filters.update || reachOf(d.id, tasks).some((r) => r.needsUpdate)) &&
      (!filters.week || (dateOf(d) ?? 0) >= todayNumber() - 7) &&
      (!asked || asked.ids.includes(d.id)) &&
      decisionMatches(d, query)
  )
  // Default order: newest first. Open questions (no date yet) sit at the top.
  const base = [...shown].sort(
    (a, b) => (dateOf(b) ?? NO_DATE) - (dateOf(a) ?? NO_DATE) || order(a.part) - order(b.part)
  )
  const {
    sorted: rows,
    sort,
    toggle
  } = useSort<Decision, SortKey>(
    base,
    {
      thread: (d) => order(d.part),
      title: (d) => d.title,
      state: (d) => stateLabel(d.status),
      by: (d) => d.by ?? PEOPLE[d.owner]?.name,
      date: (d) => dateOf(d),
      reach: (d) => reachOf(d.id, tasks).length,
      archived: (d) => d.archivedAt
    },
    null,
    thread
      ? { sort: localSort, setSort: setLocalSort }
      : { sort: views.active.sort as Sort<SortKey>, setSort: views.setSort }
  )

  const open = (d: Decision) =>
    thread || inPlace ? openDecision(d.id) : navigate(`/p/${projectId}/decisions/${d.id}`)
  const filtering =
    (!thread && filters.thread !== 'all') ||
    state !== 'all' ||
    filters.update ||
    filters.week ||
    showArchived
  const seed = views.start
  const changed = thread
    ? filtering
    : JSON.stringify({ ...filters, layout: seed.layout, group: seed.group }) !==
      JSON.stringify(seed)
  const cols = thread ? 5 : 6

  // Decisions are caught from the work, so there is nothing to create here. With archived ones, the
  // list stays so its filter can show them.
  if (!decisions.length && !archived.length && !query)
    return (
      <EmptyStart
        icon={Split}
        title="No decisions yet"
        art={<Illo name="no-projects" className="mb-3 h-20" />}
      />
    )

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ThreadToolbar>
        {!thread && <ViewSegments v={views} renaming={renaming} onRename={setRenaming} />}
        <div className="ml-auto flex items-center gap-2">
          <FilterMenu active={filtering}>
            <DropdownMenuRadioGroup
              value={filters.layout}
              onValueChange={(x) =>
                setFilters({
                  layout: x as Filters['layout'],
                  ...(x === 'map' && { archived: false })
                })
              }
            >
              <DropdownMenuRadioItem value="list">
                <LayoutList />
                List
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="map">
                <Network />
                Map
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            {filters.layout === 'map' && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Group />
                  Group by
                  <span className="ml-auto text-xs text-muted-foreground">
                    {GROUPS.find(([k]) => k === filters.group)?.[1]}
                  </span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup
                    value={filters.group}
                    onValueChange={(x) => setFilters({ group: x as MapGroup })}
                  >
                    {GROUPS.map(([k, label]) => (
                      <DropdownMenuRadioItem key={k} value={k}>
                        {label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuSeparator />
            {!thread && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Thread</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup
                    value={filters.thread}
                    onValueChange={(x) => setFilters({ thread: x })}
                  >
                    <DropdownMenuRadioItem value="all">All threads</DropdownMenuRadioItem>
                    {threads.map((x) => (
                      <DropdownMenuRadioItem key={x.id} value={x.part}>
                        <ThreadTag projectId={projectId} part={x.part} />
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>State</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={filters.state}
                  onValueChange={(x) => setFilters({ state: x as Filters['state'] })}
                >
                  <DropdownMenuRadioItem value="all">Any state</DropdownMenuRadioItem>
                  {MARKS.map((x) => (
                    <DropdownMenuRadioItem key={x} value={x}>
                      <MarkIcon mark={x} className="size-3.5 text-muted-foreground" />
                      {MARK_LABEL[x]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuCheckboxItem
              checked={filters.update}
              onCheckedChange={(c) => setFilters({ update: !!c })}
              closeOnClick={false}
            >
              Needs update
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={filters.week}
              onCheckedChange={(c) => setFilters({ week: !!c })}
              closeOnClick={false}
            >
              This week
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={showArchived}
              onCheckedChange={(c) => setFilters({ archived: !!c, ...(c && { layout: 'list' }) })}
              closeOnClick={false}
            >
              Archived
            </DropdownMenuCheckboxItem>
            {changed && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() =>
                    thread
                      ? setLocal({ ...BLANK, layout: filters.layout, group: filters.group })
                      : views.resetFilters({ layout: filters.layout, group: filters.group })
                  }
                >
                  Clear filters
                </DropdownMenuItem>
              </>
            )}
            {!thread && (
              <>
                <DropdownMenuSeparator />
                <ViewActions v={views} onRename={setRenaming} />
              </>
            )}
          </FilterMenu>
        </div>
      </ThreadToolbar>

      {asked && (
        <div className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
          <Sparkles className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">Filtered by Ask · “{asked.question}”</span>
          <Button variant="ghost" size="sm" onClick={() => setAsked(null)}>
            <X />
            Clear
          </Button>
        </div>
      )}

      {showArchived && (
        <div className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
          <Archive className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            Showing archived decisions. Restore one to bring it back.
          </span>
          <Button variant="ghost" size="sm" onClick={() => setFilters({ archived: false })}>
            <X />
            Clear
          </Button>
        </div>
      )}

      {filters.layout === 'map' && !showArchived ? (
        <DecisionMap
          projectId={projectId}
          decisions={rows}
          thread={thread}
          group={filters.group}
          onOpen={open}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {!thread && (
                <SortableHead
                  id="thread"
                  sort={sort}
                  onSort={toggle}
                  className="w-28 min-w-28 pl-4 @4xl:w-36"
                >
                  Thread
                </SortableHead>
              )}
              <SortableHead
                id="title"
                sort={sort}
                onSort={toggle}
                className={cn('w-[40%] min-w-64', thread && 'pl-4')}
              >
                Decision
              </SortableHead>
              <SortableHead id="state" sort={sort} onSort={toggle} className="min-w-28">
                State
              </SortableHead>
              <SortableHead
                id="by"
                sort={sort}
                onSort={toggle}
                className="hidden min-w-28 @4xl:table-cell"
              >
                Decided by
              </SortableHead>
              <SortableHead id="date" sort={sort} onSort={toggle} className="min-w-28">
                Date
              </SortableHead>
              {showArchived ? (
                <SortableHead id="archived" sort={sort} onSort={toggle} className="min-w-28 pr-4">
                  Archived
                </SortableHead>
              ) : (
                <SortableHead id="reach" sort={sort} onSort={toggle} className="min-w-40 pr-4">
                  Artifacts affected
                </SortableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((d) => {
              const reach = reachOf(d.id, tasks)
              const pending = reach.filter((r) => r.needsUpdate).length
              const status = d.status
              // A decision that goes against another says so in its mark's place, and names it under its title
              // (Keller, Dec 8), the same as in the panel.
              const other = showArchived ? undefined : goesAgainst(d)
              return (
                <TableRow
                  key={d.id}
                  tabIndex={0}
                  className="cursor-pointer focus-ring"
                  onClick={() => open(d)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && e.key === 'Enter') open(d)
                  }}
                >
                  {!thread && (
                    <TableCell className="pl-4 text-xs text-muted-foreground">
                      <ThreadTag projectId={projectId} part={d.part} />
                    </TableCell>
                  )}
                  <TableCell className={cn('min-w-64 py-2.5 whitespace-normal', thread && 'pl-4')}>
                    <span className="flex items-start gap-2">
                      <span className="min-w-0 font-medium">{d.title}</span>
                      <VersionTag d={d} />
                    </span>
                    {/* One gray line under the title: its why (Keller, Dec 8), or what it goes against. */}
                    {(other || d.why) && (
                      <span className="mt-0.5 block max-w-md truncate text-xs text-muted-foreground">
                        {other ? againstWords(other) : d.why}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {other ? (
                      <span className="text-xs text-rose-ink">Goes against</span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-xs">
                        <StatusIcon status={status} className="size-3.5 text-muted-foreground" />
                        {stateLabel(status)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground @4xl:table-cell">
                    {d.by ?? PEOPLE[d.owner]?.name}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {d.when ?? (d.due ? `Due ${d.due}` : '—')}
                  </TableCell>
                  {showArchived ? (
                    <TableCell className="pr-4 text-xs text-muted-foreground">
                      <span className="flex items-center justify-between gap-3">
                        <span className="truncate">{archivedLine(d)}</span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            void restoreNow(d)
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <ArchiveRestore />
                          Restore
                        </Button>
                      </span>
                    </TableCell>
                  ) : (
                    <TableCell className="pr-4 text-xs">
                      {reach.length ? (
                        <span className="flex items-center gap-1.5">
                          <span className="tabular-nums">{reach.length}</span>
                          {pending > 0 && (
                            <Badge variant="outline" className="font-normal">
                              {pending} {pending === 1 ? 'needs' : 'need'} update
                            </Badge>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              )
            })}
            {!rows.length && (
              <TableRow>
                <TableCell
                  colSpan={cols}
                  className="py-12 text-center text-sm text-muted-foreground"
                >
                  {showArchived
                    ? archived.length
                      ? 'No matches.'
                      : 'No archived decisions.'
                    : decisions.length
                      ? 'No matches.'
                      : 'No decisions yet.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

export const decisionMatches = (d: Decision, query: string) =>
  !query || `${d.title} ${d.why ?? ''} ${d.part} ${d.by ?? ''}`.toLowerCase().includes(query)
