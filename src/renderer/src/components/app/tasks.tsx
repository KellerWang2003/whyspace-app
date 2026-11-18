import {
  Fragment,
  useRef,
  useState,
  type ComponentProps,
  type DragEvent,
  type ReactNode
} from 'react'
import { toast } from 'sonner'
import { ArrowUpDown, ListFilter, RotateCcw, Rows3 } from 'lucide-react'
import {
  AppWindow,
  Check,
  Maximize2,
  PanelRight,
  CircleCheckBig,
  Copy,
  CircleDotDashed,
  Circle,
  FileText,
  Kanban,
  LayoutList,
  Plus,
  Video
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProjectLabel } from '@/components/app/project-mark'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { SortableHead } from '@/components/app/sortable-table'
import { useSort, type Sort } from '@/lib/use-sort'
import { useSavedViews, type SavedView } from '@/lib/saved-views'
import {
  FilterMenu,
  SearchToggle,
  TablePageHeader,
  ViewActions,
  ViewSegments
} from '@/components/app/view-tabs'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { PersonAvatar } from '@/components/app/person'
import { AI_TOOLS, ToolLogo } from '@/components/app/tool-logo'
import { StatusIcon } from '@/components/app/status-badge'
import {
  ARTIFACTS,
  DECISIONS,
  PEOPLE,
  ME,
  PROJECTS,
  SESSIONS,
  STATUS_BOARD,
  TASK_STATUS_LABEL,
  projectName,
  threadById,
  type Task,
  type TaskStatus
} from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { todayNumber } from '@/lib/days'
import { AddTaskDialog } from '@/app/new-task'
import { dueDay } from '@/app/work'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ResizeHandle } from '@/components/app/resize-handle'
import { usePanelWidth } from '@/lib/use-panel-width'
import { TaskWhere } from '@/app/where'
import { ThreadTag } from '@/app/thread-ui'

// Knots, grouped by the thread they belong to. Each knot suggests a tool and a ready prompt
// that pulls its context from Whyspace over MCP; what it relates to stays folded away.
// (The code calls them tasks, like the wireframe; every word on screen says knots.)

const STATUS_ORDER: TaskStatus[] = ['prog', 'todo', 'done']
// Views work like Notion: each keeps its filters, sort and layout, and edits save into it.
// group: across projects (My knots), the table's rows fall under their project, their thread, or neither.
type Group = 'project' | 'thread' | 'none'
type TaskFilters = {
  thread: string
  status: 'all' | 'open' | TaskStatus
  owner: string
  due: 'any' | 'week'
  layout: 'list' | 'board'
  group: Group
}
const BLANK: TaskFilters = {
  thread: 'all',
  status: 'all',
  owner: 'all',
  due: 'any',
  layout: 'list',
  group: 'project'
}
const GROUPS: [Group, string][] = [
  ['project', 'Project'],
  ['thread', 'Thread'],
  ['none', 'None']
]
const SORTS: [string, string][] = [
  ['default', 'Default'],
  ['title', 'Knot'],
  ['status', 'Status'],
  ['owner', 'Assignee'],
  ['due', 'Due date'],
  ['thread', 'Thread']
]
// The views everyone starts with. They're made when the page draws, not when this file loads,
// because "My open knots" needs to know who is signed in.
const builtInViews = (): SavedView<TaskFilters>[] => [
  { id: 'all', name: 'All', filters: BLANK, sort: null, locked: true },
  {
    id: 'mine',
    name: 'My open knots',
    filters: { ...BLANK, owner: ME.id, status: 'open' },
    sort: null
  },
  {
    id: 'week',
    name: 'Due this week',
    filters: { ...BLANK, status: 'open', due: 'week' },
    sort: null
  },
  { id: 'done', name: 'Tied', filters: { ...BLANK, status: 'done' }, sort: null }
]
const STATUS_ICON = { todo: Circle, prog: CircleDotDashed, done: CircleCheckBig }
const PROJECTS_MEMBERS = (projectId: string) =>
  PROJECTS.find((p) => p.id === projectId)?.members ?? []

export function TaskStatusIcon({ status }: { status: TaskStatus }) {
  const Icon = STATUS_ICON[status]
  return <Icon className="size-4 shrink-0 text-muted-foreground" />
}

const threadName = (part: string) => threadById(part)?.name ?? 'No thread'

// A knot without its own prompt still gets one, built from its thread and title.
export function promptFor(t: Task) {
  return (
    t.prompt ??
    `Use the Whyspace MCP to read ${projectName(t.project)}'s ${threadName(t.part)} thread and its latest decisions.\n\nThen help me ${t.title.charAt(0).toLowerCase()}${t.title.slice(1)}.`
  )
}

// headless: no page title; the search sits in the views row (Today shows My knots as a section).
type Props = {
  title: string
  tasks: Task[]
  showProject?: boolean
  defaultProject?: string
  headless?: boolean
}

export function TasksView({
  title,
  tasks: initial,
  showProject = false,
  defaultProject,
  headless = false
}: Props) {
  const [renaming, setRenaming] = useState<string | null>(null)
  // Changes go to the shared store, so tying a knot here clears it from Today too.
  const { taskPatches, patchTask } = useStore()
  const tasks = initial.map((t) => (taskPatches[t.id] ? { ...t, ...taskPatches[t.id] } : t))
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  // Your knots across projects keep their views with no project; a single project's are its own.
  const v = useSavedViews<TaskFilters>(
    showProject
      ? { page: 'knots', projectId: null }
      : defaultProject
        ? { page: 'knots', projectId: defaultProject }
        : null,
    builtInViews(),
    BLANK
  )
  const { thread, status, owner, due, layout } = v.active.filters
  // Grouping only applies across projects; a project's own table stays one list.
  const group: Group = showProject ? v.active.filters.group : 'none'
  const [search, setSearch] = useState('')
  const update = (id: string, patch: Partial<Task>) => patchTask(id, patch)
  const owners = [...new Set(tasks.flatMap(assigneesOf))]
  const threadOf = (t: Task) =>
    showProject ? `${projectName(t.project)} · ${threadName(t.part)}` : threadName(t.part)
  const threads = [...new Set(tasks.map(threadOf))]
  const open = tasks.find((t) => t.id === openId)
  const query = search.trim().toLowerCase()
  const shown = tasks.filter(
    (t) =>
      (status === 'all' || (status === 'open' ? t.status !== 'done' : t.status === status)) &&
      (owner === 'all' || assigneesOf(t).includes(owner)) &&
      (thread === 'all' || threadOf(t) === thread) &&
      (due === 'any' || dueDay(t) <= todayNumber() + 7) &&
      `${t.title} ${t.description ?? ''} ${threadName(t.part)}`.toLowerCase().includes(query)
  )
  // Default order: by thread, open work first, then by due date. Headers re-sort.
  const base = [...shown].sort(
    (a, b) =>
      threadOf(a).localeCompare(threadOf(b)) ||
      STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
      dueDay(a) - dueDay(b)
  )
  const {
    sorted: rows,
    sort,
    toggle
  } = useSort(
    base,
    {
      thread: (t) => threadOf(t),
      title: (t) => t.title,
      status: (t) => STATUS_ORDER.indexOf(t.status),
      owner: (t) =>
        assigneesOf(t)
          .map((id) => PEOPLE[id]?.name)
          .join(', '),
      due: (t) => dueDay(t)
    },
    null,
    {
      sort: v.active.sort as Sort<'thread' | 'title' | 'status' | 'owner' | 'due'>,
      setSort: v.setSort
    }
  )
  // The groups in the order the rows came in, so a header sort reorders inside each group.
  const keyOf = (t: Task) =>
    group === 'project' ? t.project : group === 'thread' ? threadOf(t) : ''
  const groups =
    group === 'none'
      ? []
      : [...new Set(rows.map(keyOf))]
          .sort((a, b) => a.localeCompare(b))
          .map((key) => ({ key, rows: rows.filter((t) => keyOf(t) === key) }))
  const seed = v.start
  const changed =
    JSON.stringify({ ...v.active.filters, layout: seed.layout, group: seed.group }) !==
    JSON.stringify(seed)
  const filtering = thread !== 'all' || status !== 'all' || owner !== 'all' || due !== 'any'

  // The ⋯ menu holds the layout, the filters and the open view's actions.
  const menu = (
    <FilterMenu active={filtering}>
      <DropdownMenuRadioGroup
        value={layout}
        onValueChange={(x) => v.setFilters({ layout: x as TaskFilters['layout'] })}
      >
        <DropdownMenuRadioItem value="list">
          <LayoutList />
          Table
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="board">
          <Kanban />
          Board
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      {showProject && layout === 'list' && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Rows3 />
            Group by
            <span className="ml-auto text-xs text-muted-foreground">
              {GROUPS.find(([g]) => g === group)?.[1]}
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={group}
              onValueChange={(x) => v.setFilters({ group: x as Group })}
            >
              {GROUPS.map(([g, label]) => (
                <DropdownMenuRadioItem key={g} value={g}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <ListFilter />
          Filter{filtering && <span className="ml-auto size-1.5 rounded-full bg-foreground" />}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-48">
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Thread</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={thread}
                onValueChange={(x) => v.setFilters({ thread: x })}
              >
                <DropdownMenuRadioItem value="all">All threads</DropdownMenuRadioItem>
                {threads.map((x) => (
                  <DropdownMenuRadioItem key={x} value={x}>
                    {x}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Status</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={status}
                onValueChange={(x) => v.setFilters({ status: x as TaskFilters['status'] })}
              >
                <DropdownMenuRadioItem value="all">Any status</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="open">Not done</DropdownMenuRadioItem>
                {STATUS_ORDER.map((x) => (
                  <DropdownMenuRadioItem key={x} value={x}>
                    {TASK_STATUS_LABEL[x]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Assignee</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={owner}
                onValueChange={(x) => v.setFilters({ owner: x })}
              >
                <DropdownMenuRadioItem value="all">Anyone</DropdownMenuRadioItem>
                {owners.map((o) => (
                  <DropdownMenuRadioItem key={o} value={o}>
                    {o === ME.id ? 'Me' : PEOPLE[o]?.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuCheckboxItem
            checked={due === 'week'}
            onCheckedChange={(c) => v.setFilters({ due: c ? 'week' : 'any' })}
            closeOnClick={false}
          >
            Due this week
          </DropdownMenuCheckboxItem>
          {changed && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => v.resetFilters({ layout, group: v.active.filters.group })}
              >
                Clear filters
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <ArrowUpDown />
          Sort
          <span className="ml-auto text-xs text-muted-foreground">
            {SORTS.find(([k]) => k === (sort?.key ?? 'default'))?.[1]}
          </span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-44">
          <DropdownMenuRadioGroup
            value={sort?.key ?? 'default'}
            onValueChange={(k) =>
              v.setSort(k === 'default' ? null : { key: k, dir: sort?.dir ?? 'asc' })
            }
          >
            {SORTS.map(([k, label]) => (
              <DropdownMenuRadioItem key={k} value={k}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {sort && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup
                value={sort.dir}
                onValueChange={(d) => v.setSort({ ...sort, dir: d as 'asc' | 'desc' })}
              >
                <DropdownMenuRadioItem value="asc">Ascending</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="desc">Descending</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSeparator />
      <ViewActions v={v} onRename={setRenaming} />
    </FilterMenu>
  )

  return (
    <div className="flex flex-col gap-4">
      {!headless && (
        <TablePageHeader
          title={title}
          search={search}
          onSearch={setSearch}
          placeholder="Search knots…"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <ViewSegments v={v} renaming={renaming} onRename={setRenaming} />
        <div className="ml-auto flex items-center gap-2">
          {headless && (
            <SearchToggle value={search} onChange={setSearch} placeholder="Search knots…" />
          )}
          {menu}
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            New knot
          </Button>
        </div>
      </div>

      {layout === 'list' ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pl-4" />
              {group !== 'thread' && (
                <SortableHead
                  id="thread"
                  sort={sort}
                  onSort={toggle}
                  className={group === 'project' ? 'w-36' : 'w-44'}
                >
                  Thread
                </SortableHead>
              )}
              <SortableHead id="title" sort={sort} onSort={toggle}>
                Knot
              </SortableHead>
              <SortableHead id="status" sort={sort} onSort={toggle} className="w-32">
                Status
              </SortableHead>
              <SortableHead id="owner" sort={sort} onSort={toggle} className="w-44">
                Assignees
              </SortableHead>
              <SortableHead id="due" sort={sort} onSort={toggle} className="w-28 pr-4">
                Due
              </SortableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {group === 'none'
              ? rows.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    thread={threadOf(t)}
                    onOpen={() => setOpenId(t.id)}
                    onToggle={(done) => update(t.id, { status: done ? 'done' : 'todo' })}
                  />
                ))
              : groups.map((g) => (
                  <Fragment key={g.key}>
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={group === 'thread' ? 5 : 6}
                        className="px-4 pt-5 pb-2 text-xs font-medium"
                      >
                        {group === 'project' ? (
                          <ProjectLabel project={g.key} />
                        ) : (
                          <TaskWhere task={g.rows[0]} />
                        )}
                      </TableCell>
                    </TableRow>
                    {g.rows.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        thread={group === 'project' ? t.part : undefined}
                        onOpen={() => setOpenId(t.id)}
                        onToggle={(done) => update(t.id, { status: done ? 'done' : 'todo' })}
                      />
                    ))}
                  </Fragment>
                ))}
            {!rows.length && (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                  No matches.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      ) : (
        <TaskBoard
          tasks={rows}
          filter={status}
          onOpen={(t) => setOpenId(t.id)}
          onMove={(t, status) => update(t.id, { status })}
          card={(t) => (
            <>
              <span className="truncate text-xs text-muted-foreground">
                {showProject ? <ProjectLabel project={t.project} /> : threadName(t.part)}
              </span>
              <span className="font-medium leading-snug">{t.title}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {showProject && <span className="truncate">{threadName(t.part)}</span>}
                <span className="ml-auto">{t.due}</span>
                <MiniStack ids={assigneesOf(t)} />
              </span>
            </>
          )}
        />
      )}

      <TaskSheet
        task={open}
        onClose={() => setOpenId(null)}
        onChange={(patch) => open && update(open.id, patch)}
      />
      <AddTaskDialog projectId={defaultProject} open={creating} onOpenChange={setCreating} />
    </div>
  )
}

// thread: what the Thread column says; left out when the rows are grouped by thread.
function TaskRow({
  task: t,
  thread,
  onOpen,
  onToggle
}: {
  task: Task
  thread?: string
  onOpen: () => void
  onToggle: (done: boolean) => void
}) {
  const done = t.status === 'done'
  return (
    <TableRow className="cursor-pointer" onClick={onOpen}>
      <TableCell className="pl-4" onClick={(e) => e.stopPropagation()}>
        <Checkbox checked={done} onCheckedChange={(v) => onToggle(!!v)} />
      </TableCell>
      {thread !== undefined && (
        <TableCell className="truncate text-xs text-muted-foreground">
          {thread !== t.part ? (
            <TaskWhere task={t} />
          ) : (
            <ThreadTag projectId={t.project} part={t.part} />
          )}
        </TableCell>
      )}
      <TableCell
        className={cn(
          'max-w-0 truncate py-3',
          done ? 'text-muted-foreground line-through' : 'font-medium'
        )}
      >
        {t.title}
      </TableCell>
      <TableCell>
        <span className="flex items-center gap-1.5 text-xs">
          <TaskStatusIcon status={t.status} />
          {TASK_STATUS_LABEL[t.status]}
        </span>
      </TableCell>
      <TableCell>
        <span className="flex items-center gap-2 text-xs">
          <MiniStack ids={assigneesOf(t)} />
          <span className="truncate">{namesOf(assigneesOf(t))}</span>
        </span>
      </TableCell>
      <TableCell className="pr-4 text-xs text-muted-foreground">{t.due}</TableCell>
    </TableRow>
  )
}

// What a dragged card carries: its knot's id.
const KNOT_DRAG = 'whyspace/knot'

// The board: a column for each status. Dragging a card to another column gives its knot that
// column's status, the same change as picking a Status in the knot's window.
export function TaskBoard({
  tasks,
  filter = 'all',
  onOpen,
  onMove,
  card
}: {
  tasks: Task[]
  // The statuses the view shows, when it filters by status.
  filter?: 'all' | 'open' | TaskStatus
  onOpen: (t: Task) => void
  onMove: (t: Task, status: TaskStatus) => void
  // What a card says. A project's board and Today's put different lines around the title.
  card: (t: Task) => ReactNode
}) {
  // The knot being dragged, and the column it is held over.
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<TaskStatus | null>(null)
  const held = useRef<string | null>(null)
  const from = tasks.find((t) => t.id === dragging)?.status
  const end = (): void => {
    held.current = null
    setDragging(null)
    setOver(null)
  }
  // A card is over this column, and may be dropped on it. Anything else being dragged is ignored.
  const hold = (e: DragEvent<HTMLElement>, st: TaskStatus): void => {
    if (!e.dataTransfer.types.includes(KNOT_DRAG)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setOver(st)
  }
  return (
    <div className="grid grid-cols-3 gap-3">
      {STATUS_BOARD.map((st) => {
        const col = tasks.filter((t) => t.status === st)
        return (
          <BoardColumn
            key={st}
            status={st}
            count={col.length}
            // The column a card came from stays as it is: dropping it back there changes nothing.
            over={over === st && from !== st}
            onDragEnter={(e) => hold(e, st)}
            onDragOver={(e) => hold(e, st)}
            onDragLeave={(e) => {
              if (outside(e)) setOver((now) => (now === st ? null : now))
            }}
            onDrop={(e) => {
              e.preventDefault()
              // A card that moves is drawn again in its new column, so the one that was picked up
              // never hears that the drag ended.
              end()
              const t = tasks.find((x) => x.id === e.dataTransfer.getData(KNOT_DRAG))
              if (!t || t.status === st) return
              onMove(t, st)
              // A view that hides this column's knots takes the card off the board, so a toast
              // says where it went and offers the way back.
              if (filter === 'all' || (filter === 'open' ? st !== 'done' : st === filter)) return
              toast(st === 'done' ? 'Knot tied' : `Moved to ${TASK_STATUS_LABEL[st]}`, {
                action: { label: 'Undo', onClick: () => onMove(t, t.status) }
              })
            }}
          >
            {col.map((t) => (
              <BoardCard
                key={t.id}
                dragging={dragging === t.id}
                onOpen={() => onOpen(t)}
                onDragStart={(e) => {
                  e.dataTransfer.setData(KNOT_DRAG, t.id)
                  e.dataTransfer.effectAllowed = 'move'
                  // The card fades a frame later, so the picture that follows the pointer is the
                  // whole card. A drag that is already over by then leaves nothing faded.
                  held.current = t.id
                  requestAnimationFrame(() => held.current === t.id && setDragging(t.id))
                }}
                onDragEnd={end}
              >
                {card(t)}
              </BoardCard>
            ))}
          </BoardColumn>
        )
      })}
    </div>
  )
}

// Leaving fires for every card the pointer crosses inside a column too, so go by where the
// pointer is.
function outside(e: DragEvent<HTMLElement>): boolean {
  const box = e.currentTarget.getBoundingClientRect()
  return (
    e.clientX < box.left || e.clientX >= box.right || e.clientY < box.top || e.clientY >= box.bottom
  )
}

// One column of the board. `over` is how it looks while a card from another column is held
// over it.
export function BoardColumn({
  status,
  count,
  over = false,
  children,
  ...drop
}: {
  status: TaskStatus
  count: number
  over?: boolean
  children?: ReactNode
} & Pick<ComponentProps<'div'>, 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'>) {
  return (
    <div
      {...drop}
      className={cn(
        'flex min-h-40 flex-col gap-2 rounded-xl p-2 transition-colors',
        over ? 'bg-muted' : 'bg-muted/60'
      )}
    >
      <div className="flex items-center gap-2 px-1 py-1 text-sm font-medium">
        <TaskStatusIcon status={status} />
        {TASK_STATUS_LABEL[status]}
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">{count}</span>
      </div>
      {children}
    </div>
  )
}

// A knot's card on the board. A click opens the knot; dragging moves it to another column.
// `dragging` is how it looks in the place it was picked up from, while it is held.
// It isn't a <button>, because some browsers won't start a drag from one.
export function BoardCard({
  dragging = false,
  onOpen,
  children,
  ...drag
}: {
  dragging?: boolean
  onOpen: () => void
  children: ReactNode
} & Pick<ComponentProps<'div'>, 'onDragStart' | 'onDragEnd'>) {
  return (
    <div
      {...drag}
      role="button"
      tabIndex={0}
      draggable
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
        e.preventDefault()
        onOpen()
      }}
      className={cn(
        'flex cursor-default flex-col gap-1.5 rounded-lg bg-background p-3 text-left text-sm transition-colors select-none hover:bg-background/70',
        dragging && 'opacity-40'
      )}
    >
      {children}
    </div>
  )
}

// What a knot came from.
function relatedOf(t: Task) {
  const r = t.related ?? {}
  const decisions = [...new Set([t.decision, ...(r.decisions ?? [])])].flatMap((id) =>
    DECISIONS.filter((d) => d.id === id)
  )
  const meetings = (r.meetings ?? []).flatMap((id) => SESSIONS.filter((s) => s.id === id))
  const artifacts = (r.artifacts ?? []).flatMap((id) => ARTIFACTS.filter((a) => a.id === id))
  return {
    decisions,
    meetings,
    artifacts,
    count: decisions.length + meetings.length + artifacts.length
  }
}

// A knot can have several assignees: the first is the one it's on, the rest are in `assignees`.
export const assigneesOf = (t: Task) =>
  [t.owner, ...(t.assignees ?? []).filter((id) => id !== t.owner)].filter(Boolean)
const firstName = (id: string) => PEOPLE[id]?.name.split(' ')[0] ?? 'Someone'
export const namesOf = (ids: string[]) =>
  !ids.length
    ? 'Nobody yet'
    : ids.length > 2
      ? `${firstName(ids[0])} +${ids.length - 1}`
      : ids.map(firstName).join(', ')

export function MiniStack({ ids }: { ids: string[] }) {
  return (
    <span className="flex shrink-0 -space-x-1.5 *:ring-2 *:ring-background">
      {ids.slice(0, 3).map((id) => (
        <PersonAvatar key={id} id={id} className="size-5" />
      ))}
    </span>
  )
}

// Pick one or more people from the project. At least one stays assigned once someone is.
function AssigneePicker({
  ids,
  members,
  onChange
}: {
  ids: string[]
  members: string[]
  onChange: (ids: string[]) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent/60">
            <MiniStack ids={ids} />
            <span className="min-w-0 flex-1 truncate">{namesOf(ids)}</span>
          </button>
        }
      />
      <DropdownMenuContent align="start" className="w-52">
        {members
          .flatMap((id) => (PEOPLE[id] ? [PEOPLE[id]] : []))
          .map((p) => {
            const on = ids.includes(p.id)
            return (
              <DropdownMenuCheckboxItem
                key={p.id}
                checked={on}
                disabled={on && ids.length === 1}
                closeOnClick={false}
                onCheckedChange={(v) =>
                  onChange(v ? [...ids, p.id] : ids.filter((x) => x !== p.id))
                }
              >
                <PersonAvatar id={p.id} className="size-5" />
                {p.name}
              </DropdownMenuCheckboxItem>
            )
          })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// How a knot opens, like Notion: centered pop-up (default), side panel or full page. Remembered per browser.
type OpenMode = 'center' | 'side' | 'full'
const OPEN_MODES: [OpenMode, string, typeof PanelRight][] = [
  ['center', 'Center peek', AppWindow],
  ['side', 'Side peek', PanelRight],
  ['full', 'Full page', Maximize2]
]
function useOpenMode() {
  const [mode, setMode] = useState<OpenMode>(() => {
    try {
      const m = localStorage.getItem('whyspace-task-open')
      return m === 'side' || m === 'full' ? m : 'center'
    } catch {
      return 'center'
    }
  })
  return [
    mode,
    (m: OpenMode) => {
      setMode(m)
      try {
        localStorage.setItem('whyspace-task-open', m)
      } catch {
        /* storage blocked: still switches for now */
      }
    }
  ] as const
}

export function TaskSheet({
  task: t,
  onClose,
  onChange
}: {
  task?: Task
  onClose: () => void
  onChange: (patch: Partial<Task>) => void
}) {
  const [comment, setComment] = useState('')
  const [sideWidth, setSideWidth] = usePanelWidth('task-details', 280)
  const [mode, setMode] = useOpenMode()
  const ModeIcon = OPEN_MODES.find(([m]) => m === mode)![2]
  const body = t && (
    <div
      className="relative grid h-full min-h-0"
      style={{ gridTemplateColumns: `minmax(0,1fr) ${sideWidth}px` }}
    >
      <ResizeHandle
        edge="left"
        getWidth={() => sideWidth}
        onWidth={setSideWidth}
        min={220}
        max={520}
        reset={280}
        className="left-auto"
        style={{ right: sideWidth - 4 }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-2.5 right-11 size-7 text-muted-foreground"
              aria-label="Open as"
            >
              <ModeIcon />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          {OPEN_MODES.map(([m, label, Icon]) => (
            <DropdownMenuItem key={m} onClick={() => setMode(m)}>
              <Icon />
              {label}
              {m === mode && <Check className="ml-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Main: what the knot is and how to start it */}
      <div
        className={cn(
          'flex min-h-0 flex-col gap-6 overflow-y-auto p-8',
          mode === 'full' && 'px-[max(2rem,calc((100%-48rem)/2))]'
        )}
      >
        <div className="flex items-start gap-4">
          <SheetHeader className="min-w-0 flex-1 gap-1.5 p-0">
            <SheetDescription>
              {projectName(t.project)} · {threadName(t.part)}
            </SheetDescription>
            <SheetTitle className="type-title">{t.title}</SheetTitle>
          </SheetHeader>
          {t.status === 'done' ? (
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0 text-muted-foreground"
              onClick={() => onChange({ status: 'todo' })}
            >
              <RotateCcw />
              Reopen
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="shrink-0"
              onClick={() => {
                onChange({ status: 'done' })
                toast('Knot tied')
              }}
            >
              <Check />
              Tie it
            </Button>
          )}
        </div>
        <Textarea
          key={t.id}
          defaultValue={t.description}
          onBlur={(e) => {
            if (e.target.value.trim() !== (t.description ?? ''))
              onChange({ description: e.target.value.trim() })
          }}
          placeholder="Add a description…"
          rows={5}
          className="-mx-3 -mt-3 min-h-32 resize-none border-transparent text-base shadow-none hover:border-input focus-visible:border-input"
        />

        <Related task={t} onClose={onClose} />

        <div className="mt-auto">
          <StartWith task={t} onChange={onChange} />
        </div>
      </div>

      {/* Side: the knot's details */}
      <aside className="flex min-h-0 flex-col gap-6 overflow-y-auto border-l px-5 pt-14 pb-8">
        <div className="flex flex-col gap-1">
          <Prop label="Status">
            <Select
              items={STATUS_BOARD.map((s) => ({
                value: s,
                label: (
                  <>
                    <TaskStatusIcon status={s} />
                    {TASK_STATUS_LABEL[s]}
                  </>
                )
              }))}
              value={t.status}
              onValueChange={(v) => v && onChange({ status: v as TaskStatus })}
            >
              <SelectTrigger size="sm" className={PROP_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_BOARD.map((s) => (
                  <SelectItem key={s} value={s}>
                    <TaskStatusIcon status={s} />
                    {TASK_STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Prop>
          <Prop label="Assignees">
            <AssigneePicker
              ids={assigneesOf(t)}
              members={PROJECTS_MEMBERS(t.project)}
              onChange={(ids) => {
                // It stays on the same person while they're still on it, else on the first one
                // still in the project. Someone who left stays on a tied knot, but it can't move to them.
                const members = PROJECTS_MEMBERS(t.project)
                const owner = ids.includes(t.owner)
                  ? t.owner
                  : (ids.find((id) => members.includes(id)) ?? ids[0] ?? '')
                onChange({ owner, assignees: ids.filter((id) => id !== owner) })
              }}
            />
          </Prop>
          <Prop label="Due">
            <Input
              key={t.id}
              type="date"
              defaultValue={t.dueOn ?? ''}
              onChange={(e) => onChange({ dueOn: e.target.value })}
              className={cn(PROP_TRIGGER, 'h-8')}
            />
          </Prop>
        </div>
        <div className="space-y-3 border-t pt-4">
          <div className="text-sm font-medium">Activity</div>
          {(t.comments ?? []).map((c, i) => (
            <div key={i} className="flex gap-2.5 text-sm">
              <PersonAvatar id={c.who} className="size-6" />
              <div className="min-w-0">
                <div>
                  <span className="font-medium">{PEOPLE[c.who]?.name}</span>{' '}
                  <span className="text-xs text-muted-foreground">{c.when}</span>
                </div>
                <p className="leading-snug">{c.text}</p>
              </div>
            </div>
          ))}
          {!t.comments?.length && <p className="text-xs text-muted-foreground">No comments yet.</p>}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!comment.trim()) return
              onChange({
                comments: [
                  ...(t.comments ?? []),
                  { who: ME.id, text: comment.trim(), when: 'Just now' }
                ]
              })
              setComment('')
            }}
          >
            <Input
              placeholder="Comment…"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="h-8"
            />
            <Button type="submit" size="sm" variant="outline">
              Send
            </Button>
          </form>
        </div>
      </aside>
    </div>
  )
  if (mode === 'side') {
    return (
      <Sheet open={!!t} onOpenChange={(o) => !o && onClose()}>
        <SheetContent
          resizeKey="task"
          initialFocus={false}
          className="w-[920px] gap-0 overflow-hidden sm:max-w-[920px]"
        >
          {body}
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Dialog open={!!t} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        initialFocus={false}
        className={cn(
          'gap-0 overflow-hidden p-0',
          mode === 'full'
            ? 'top-0 left-0 h-screen w-screen max-w-none translate-x-0 translate-y-0 rounded-none border-0 sm:max-w-none'
            : 'h-[85vh] max-w-5xl sm:max-w-5xl'
        )}
      >
        {body}
      </DialogContent>
    </Dialog>
  )
}

// Side-panel fields: quiet controls that only show a border on hover.
const PROP_TRIGGER =
  'w-full justify-between border-transparent bg-transparent px-2 shadow-none hover:bg-accent/60 dark:bg-transparent'
function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_1fr] items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}

// Suggestions for how to start: a tool and a prompt ready to paste into it.
function StartWith({
  task: t,
  onChange
}: {
  task: Task
  onChange: (patch: Partial<Task>) => void
}) {
  const tool = t.tool ?? 'Claude'
  const prompt = promptFor(t)
  return (
    <section className="space-y-3 rounded-xl bg-muted/60 p-4">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">Start with</span>
        <Select
          items={[...new Set([tool, ...AI_TOOLS])].map((x) => ({
            value: x,
            label: (
              <>
                <ToolLogo tool={x} />
                {x}
              </>
            )
          }))}
          value={tool}
          onValueChange={(v) => v && onChange({ tool: v })}
        >
          <SelectTrigger
            size="sm"
            className="h-8 w-auto gap-2 border-transparent bg-background shadow-none dark:bg-background"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[...new Set([tool, ...AI_TOOLS])].map((x) => (
              <SelectItem key={x} value={x}>
                <ToolLogo tool={x} />
                {x}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          className="ml-auto"
          onClick={() => {
            try {
              void navigator.clipboard?.writeText(prompt)
            } catch {
              /* clipboard blocked: the toast still explains */
            }
            toast(`Prompt copied. Paste it into ${tool}.`)
          }}
        >
          <Copy />
          Copy prompt
        </Button>
      </div>
      <p className="max-h-64 overflow-y-auto rounded-lg bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap">
        {prompt}
      </p>
    </section>
  )
}

// What the knot came from, shown like email attachments: decisions, meetings, artifacts.
// Meetings only name where it came from; they have no page to open.
function Related({ task: t, onClose }: { task: Task; onClose: () => void }) {
  const { openDecision } = useStore()
  const [all, setAll] = useState(false)
  const r = relatedOf(t)
  if (!r.count) return null
  const pid = t.project
  const go = (path: string) => {
    onClose()
    navigate(path)
  }
  const icon = 'size-4 shrink-0 text-muted-foreground'
  const items: {
    key: string
    icon: ReactNode
    label: string
    kind: string
    onClick?: () => void
  }[] = [
    ...r.decisions.map((d) => ({
      key: d.id,
      icon: <StatusIcon status={d.status} className={icon} />,
      label: d.title,
      kind: 'Decision',
      onClick: () => {
        onClose()
        openDecision(d.id)
      }
    })),
    ...r.meetings.map((m) => ({
      key: m.id,
      icon: <Video className={icon} />,
      label: m.title,
      kind: 'Meeting'
    })),
    ...r.artifacts.map((a) => ({
      key: a.id,
      icon: <FileText className={icon} />,
      label: a.name,
      kind: 'Artifact',
      onClick: () => go(`/p/${pid}/artifacts/${a.id}`)
    }))
  ]
  const shown = all ? items : items.slice(0, 4)
  return (
    <div className="space-y-2">
      <div className="text-xs text-muted-foreground">Related · {items.length}</div>
      <div className="grid grid-cols-2 gap-2">
        {shown.map((x) => {
          const body = (
            <>
              {x.icon}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{x.label}</span>
                <span className="block text-xs text-muted-foreground">{x.kind}</span>
              </span>
            </>
          )
          const box = 'flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left'
          return x.onClick ? (
            <button
              key={x.key}
              onClick={x.onClick}
              title={x.label}
              className={cn(box, 'transition-colors hover:bg-accent/50')}
            >
              {body}
            </button>
          ) : (
            <div key={x.key} title={x.label} className={box}>
              {body}
            </div>
          )
        })}
      </div>
      {items.length > 4 && (
        <button
          onClick={() => setAll(!all)}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          {all ? 'Show less' : `Show ${items.length - 4} more`}
        </button>
      )}
    </div>
  )
}
