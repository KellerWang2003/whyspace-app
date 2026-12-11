import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  Kanban,
  LayoutGrid,
  LayoutList,
  MessageCircle,
  MoreHorizontal,
  MessageCircleCheck,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  Settings as SettingsIcon,
  ListTodo,
  Shapes,
  Spline,
  Trash2,
  UserPlus
} from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ItemGroup } from '@/components/ui/item'
import { Kbd } from '@/components/ui/kbd'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetColumn,
  SheetContent,
  SheetDescription,
  SheetTitle,
  type SheetLook
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { SidebarProvider } from '@/components/ui/sidebar'
import { AccessField } from '@/components/app/access-field'
import {
  Composer,
  Greeting,
  Jumpstarts,
  Messages as DuetMessages
} from '@/components/app/ask-whyspace'
import { SUGGESTIONS } from '@/components/app/conversation'
import { CountBadge, NeedsDot } from '@/components/app/count-badge'
import { PersonAvatar } from '@/components/app/person'
import { ArchivedProjects, ProjectRow } from '@/screens/projects'
import { MARK_COLORS, pillMarks } from '@/components/app/project-icon'
import { ProjectIconButton } from '@/components/app/project-icon-picker'
import { MarkTile, ProjectLabel, ProjectMark } from '@/components/app/project-mark'
import { StandingInstructions, StandingLine } from '@/components/app/standing-instructions'
import { StatusBadge } from '@/components/app/status-badge'
import { BoardCard, BoardColumn, MiniStack, TaskBoard, assigneesOf } from '@/components/app/tasks'
import { ArchivedProjectNote } from '@/app/archived-project-note'
import { DecisionCard } from '@/app/card'
import {
  DecisionCard as DecisionSlip,
  DecisionMention,
  DecisionRow
} from '@/components/decisions/decision-card'
import { decisionsOf } from '@/app/card-model'
import { CaughtForYou, CaughtList } from '@/app/caught'
import {
  AskToLog,
  ChatRow,
  DraftReply,
  LogLine,
  LoggedBy,
  Message,
  Offer,
  WhichProject
} from '@/app/chats'
import {
  foldReplies,
  useChats,
  type AskToLog as Ask,
  type Chat,
  type ChatMsg
} from '@/app/chats-model'
import { DecisionCount, ThreadCount } from '@/app/decision-count'
import { DuetAvatar, DuetFaceMaker } from '@/app/duet-avatar'
import { PIGMENTS, SHAPES, startFace } from '@/app/duet-face'
import {
  DuetSettings,
  DuetSettingsPage,
  LEVELS,
  LogSettings,
  TeammatesAsk
} from '@/app/duet-settings'
import { EmptyStart } from '@/app/empty-start'
import { StartCard } from '@/app/project-start'
import { StartHereCard } from '@/app/start-here'
import type { Step } from '@/app/onboarding'
import { Hint } from '@/app/onboarding-hint'
import { OverviewExamples } from '@/app/overview-examples'
import { LibraryLoop, TasksLoop } from '@/app/tour-loops'
import { pigmentOf } from '@/app/hifi-model'
import { Count } from '@/app/home'
import { NeedsList, Skipped } from '@/app/needs-focus'
import { useNeedsItems, useNeedsQueue } from '@/app/needs-model'
import { ProjectSearch } from '@/app/project-search'
import { LatestUpdatesCard, updatesOf, type Updates } from '@/app/latest-updates'
import { WhereItStands } from '@/app/where-it-stands'
import { CatchUpRowView, YourProjectsFrame } from '@/app/your-projects'
import { CAUGHT_UP, NOTHING_NEW, plainSummary, type Said } from '@/app/updates-summary'
import { accentOf } from '@/app/artifact-parts'
import { ArtifactPicture } from '@/components/app/artifact-picture'
import { useAllTasks, useArtifacts } from '@/app/work'
import { AddRow, LookField, MemberRow } from '@/app/project-settings'
import { Bubble, DuetNote } from '@/app/reply-dialog'
import { TaskList } from '@/app/task-list'
import { ThreadIcon, ThreadLookPicker, ThreadTag } from '@/app/thread-ui'
import { ContentBar } from '@/app/content-bar'
import { AiOff, DuetBar, OutOfCredits, WRITTEN_BY } from '@/app/duet-page'
import { DonePanel, DoneSortButton, DoubtFlag, DuetSaid } from '@/app/done-for-you'
import { ArchivedSlip, LoggedSlip, WhichProjectSlip } from '@/app/told-slip'
import { DriveChangeView, SelectOnceDialog } from '@/app/drive-change'
import type { DriveChange } from '@/app/duet-state'
import { DONE_SORTS } from '@/app/done-model'
import { RepliedCard } from '@/app/chats'
import { intentOf, summaryOf, useThreads, type Thread } from '@/app/threads'
import { ProjectBar } from '@/app/project-header'
import { PanelTabsHeader } from '@/components/app/panel-tabs-header'
import { PanelToggle } from '@/components/app/panel-toggle'
import { useNeedsRows, useTodayStack } from '@/app/today-model'
import { ViewPills } from '@/app/view-pills'
import { sentence } from '@/lib/format'
import { navigate } from '@/lib/router'
import { useSavedViews, type SavedView } from '@/lib/saved-views'
import { useStore } from '@/lib/store'
import { useGoesAgainst, useTasks } from '@/lib/work'
import { VersionRow } from '@/components/app/account-menu'
import { ComingSoon, Notifications, PhotoField } from '@/screens/account'
import { PlanSettings } from '@/screens/plan-settings'
import { InviteRow, LimitDialog, RoleSelect, WorkspaceAi } from '@/screens/settings'
import { CreateWorkspaceSoon, InviteItem, InvitedContent } from '@/screens/welcome'
import {
  ARTIFACTS,
  DECISIONS,
  archivedDecisions,
  ME,
  MY_PROJECTS,
  PEOPLE,
  PROJECTS,
  TASKS,
  TASK_STATUS_LABEL,
  THREAD_COLORS,
  type Artifact,
  type Decision,
  type Project,
  type Status,
  type Task,
  type TaskStatus,
  projectName
} from '@/lib/workspace'
import { OverlayPill } from '@/components/app/overlay-kit'
import { errorText } from '@/lib/data'
import { OverlayPanel } from '../desktop-overlay'
import { firstWhere, foldLabel, isHere, isOverlayRow, wheresNow } from '../overlay-model'
import { ModePreview } from '../overlay-settings'
import { OverlayFailed, OverlayLoading } from '../overlay-window'
import { Group, NoData, Row, Specimen } from './kit'
import { px, useComputed } from './measure'
import { pilotProject } from './pilot'

// Every specimen here is the component the app renders, with the pilot workspace's own content, so
// answering or deciding here acts as it does in the app.

const first = (id: string) => PEOPLE[id]?.name.split(' ')[0] ?? ''

// Sections that need a project get the pilot one, or say there's none.
function WithPilot({ body: Body }: { body: (p: { project: Project }) => React.JSX.Element }) {
  const project = pilotProject()
  return project ? <Body project={project} /> : <NoData />
}

/* ---------- Buttons ---------- */

type Variant = 'default' | 'secondary' | 'outline' | 'ghost' | 'link' | 'destructive'
type Size = 'xs' | 'sm' | 'default' | 'lg'
type IconSize = 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg'

const VARIANTS: { v: Variant; label: string; Icon?: typeof Check }[] = [
  { v: 'default', label: 'Save decision', Icon: Check },
  { v: 'outline', label: 'Talk it over' },
  { v: 'secondary', label: 'Reply' },
  { v: 'ghost', label: 'Open in Bobbin', Icon: MessageCircle },
  { v: 'link', label: 'Copy as text' },
  { v: 'destructive', label: 'Delete', Icon: Trash2 }
]

function SizedButton({ size }: { size: Size }) {
  const [ref, c] = useComputed<HTMLButtonElement>()
  return (
    <Specimen name={size} note={c && `${px(c.height)}px`}>
      <Button ref={ref} size={size}>
        <Plus />
        New thread
      </Button>
    </Specimen>
  )
}

function IconButton({ size }: { size: IconSize }) {
  const [ref, c] = useComputed<HTMLButtonElement>()
  return (
    <Specimen name={size} note={c && `${px(c.height)}px`}>
      <Button ref={ref} size={size} variant="outline" aria-label="New thread">
        <Plus />
      </Button>
    </Specimen>
  )
}

export function ButtonsSection() {
  return (
    <>
      <Group title="Variants">
        <Row className="gap-x-8">
          {VARIANTS.map(({ v, label, Icon }) => (
            <Specimen key={v} name={v}>
              <Button variant={v}>
                {Icon && <Icon />}
                {label}
              </Button>
            </Specimen>
          ))}
        </Row>
      </Group>
      <Group title="Primary" note="Every labeled primary button is one size">
        <Row className="items-end">
          <Specimen name="Page">
            <Button>
              <Plus />
              New project
            </Button>
          </Specimen>
          <Specimen name="Dialog">
            <Button>Create</Button>
          </Specimen>
          <Specimen name="Delete">
            <Button variant="destructive">
              <Trash2 />
              Delete
            </Button>
          </Specimen>
        </Row>
      </Group>
      <Group title="Sizes" note="sm and lg match default; xs stays for actions inside rows">
        <Row className="items-end">
          {(['xs', 'sm', 'default', 'lg'] as const).map((s) => (
            <SizedButton key={s} size={s} />
          ))}
        </Row>
      </Group>
      <Group title="Icon only">
        <Row className="items-end">
          {(['icon-xs', 'icon-sm', 'icon', 'icon-lg'] as const).map((s) => (
            <IconButton key={s} size={s} />
          ))}
        </Row>
      </Group>
      <Group title="Disabled">
        <Row>
          <Specimen name="default">
            <Button disabled>
              <Check />
              Save decision
            </Button>
          </Specimen>
          <Specimen name="outline">
            <Button variant="outline" disabled>
              Talk it over
            </Button>
          </Specimen>
        </Row>
      </Group>
    </>
  )
}

/* ---------- Badges ---------- */

const STATES: Status[] = ['decided', 'open']

export function BadgesSection() {
  return (
    <>
      <Group title="Variants">
        <Row>
          <Specimen name="default">
            <Badge>New</Badge>
          </Specimen>
          <Specimen name="secondary">
            <Badge variant="secondary">Pinned</Badge>
          </Specimen>
          <Specimen name="outline">
            <Badge variant="outline">Archived</Badge>
          </Specimen>
        </Row>
      </Group>
      <Group title="Decision state" note="One mark and its word">
        <Row>
          {STATES.map((s) => (
            <Specimen key={s} name={s}>
              <StatusBadge status={s} />
            </Specimen>
          ))}
        </Row>
      </Group>
      <Group
        title="Count badge"
        note="A painted pebble in ink with a paper number. On the rail, Waiting for you and Today."
      >
        <Row>
          <Specimen name="CountBadge">
            <CountBadge n={3} />
          </Specimen>
          <Specimen name="CountBadge">
            <CountBadge n={12} />
          </Specimen>
          <Specimen name='suffix="new"'>
            <CountBadge n={2} suffix="new" />
          </Specimen>
          <Specimen name="NeedsDot">
            <NeedsDot />
          </Specimen>
        </Row>
      </Group>
      <Group title="Count">
        <Row>
          <Specimen name="Count">
            <span className="flex items-center gap-1.5 text-sm font-medium">
              Tasks
              <Count n={3} />
            </span>
          </Specimen>
        </Row>
      </Group>
    </>
  )
}

/* ---------- Inputs ---------- */

export function InputsSection() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<TaskStatus>('prog')
  const project = pilotProject()
  const [whole, setWhole] = useState('')
  const [joins, setJoins] = useState(project?.id ?? '')
  const teammate = Object.values(PEOPLE).find((p) => p.id !== ME.id)
  return (
    <>
      <Group title="Text">
        <div className="flex max-w-sm flex-col gap-6">
          <Field>
            <FieldLabel htmlFor="ds-thread-name">Name</FieldLabel>
            <Input id="ds-thread-name" placeholder="Untitled thread" />
          </Field>
          <Field>
            <FieldLabel htmlFor="ds-thread-intent">What is it for?</FieldLabel>
            <Textarea id="ds-thread-intent" placeholder="What is this thread for?" />
          </Field>
          <Field>
            <FieldLabel htmlFor="ds-disabled">Email</FieldLabel>
            <Input id="ds-disabled" value={ME.email} readOnly disabled />
          </Field>
        </div>
      </Group>
      <Group title="Search">
        <Row>
          <Specimen name="ProjectSearch">
            <ProjectSearch
              value={search}
              onChange={setSearch}
              label={`Search ${project?.name ?? 'a project'}`}
            />
          </Specimen>
          <Specimen name="Kbd">
            <Kbd>⌘K</Kbd>
          </Specimen>
        </Row>
      </Group>
      <Group title="Select">
        <Specimen name="Select">
          <Select
            items={TASK_STATUS_LABEL}
            value={status}
            onValueChange={(v) => v && setStatus(v as TaskStatus)}
          >
            <SelectTrigger className="w-44" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.entries(TASK_STATUS_LABEL) as [TaskStatus, string][]).map(
                ([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                )
              )}
            </SelectContent>
          </Select>
        </Specimen>
      </Group>
      {teammate && (
        <Group
          title="Select that acts"
          note="Settings › Members, for the owner. It reads what they have, Member or Limited access. Picking the other one changes it, Owner hands the workspace over and Remove takes them out, each after asking."
        >
          <Row>
            <Specimen name="RoleSelect" note="A member">
              <RoleSelect
                person={{ ...teammate, signedIn: true, limited: false }}
                onMember={() => undefined}
                onLimit={() => toast(`${first(teammate.id)} now has limited access`)}
                onOwner={() => toast(`${first(teammate.id)} now owns the workspace`)}
                onRemove={() => toast(`${first(teammate.id)} removed`)}
              />
            </Specimen>
            <Specimen name="RoleSelect" note="Limited access, and hasn't signed in: no Owner">
              <RoleSelect
                person={{ ...teammate, signedIn: false, limited: true }}
                onMember={() => toast(`${first(teammate.id)} is now a member`)}
                onOwner={() => undefined}
                onRemove={() => toast(`${first(teammate.id)} removed`)}
              />
            </Specimen>
          </Row>
        </Group>
      )}
      <Group
        title="Access"
        note="Invite people. The whole workspace makes a member, who is in every project. One project gives limited access."
      >
        <div className="grid max-w-2xl gap-6 sm:grid-cols-2">
          <AccessField value={whole} onChange={setWhole} />
          <AccessField value={joins} onChange={setJoins} />
        </div>
      </Group>
      <Group
        title="Copy a line"
        note="The standing line people paste in their AI tool’s instructions"
      >
        <Row>
          <Specimen name="StandingLine" note="Connect, Manage and Settings" className="w-96">
            <StandingLine className="w-full" />
          </Specimen>
          <Specimen
            name="StandingInstructions"
            note="Settings › Connectors, once a tool is connected, and the testing page"
            className="w-112"
          >
            <StandingInstructions className="w-full" />
          </Specimen>
        </Row>
      </Group>
    </>
  )
}

/* ---------- Choices ---------- */

export function ChoicesSection() {
  const project = pilotProject()
  const knots = TASKS.filter((t) => t.project === project?.id).slice(0, 2)
  return (
    <>
      <Group title="Checkbox">
        <div className="flex flex-col gap-3">
          {knots.map((t, i) => (
            <label key={t.id} className="flex items-center gap-2.5 text-sm">
              <Checkbox defaultChecked={i === 1} />
              {t.title}
            </label>
          ))}
        </div>
      </Group>
      <Group title="Radio">
        <RadioGroup
          defaultValue={LEVELS[0].value}
          aria-label="When teammates ask your Bobbin"
          className="gap-3"
        >
          {LEVELS.map((l) => (
            <label key={l.value} className="flex items-center gap-2.5 text-sm">
              <RadioGroupItem value={l.value} />
              {l.label}
            </label>
          ))}
        </RadioGroup>
      </Group>
      <Group title="Radio cards" note="Settings › Bobbin. Picking one saves it.">
        <div className="flex max-w-md flex-col gap-10">
          <DuetSettings />
          <LogSettings />
        </div>
      </Group>
      <Group
        title="Setting beside a title"
        note="Decided for you: what it's set to, and the choices in a popover"
      >
        <TeammatesAsk />
      </Group>
      <Group title="Switch">
        <div className="flex flex-col gap-3">
          <label className="flex items-center gap-3 text-sm">
            <Switch defaultChecked />
            Email me about clashes
          </label>
          <label className="flex items-center gap-3 text-sm">
            <Switch />
            Email me about mentions
          </label>
        </div>
      </Group>
      <Group title="Switch list" note="Settings › Notifications. Flipping one saves it.">
        <div className="max-w-2xl">
          <Notifications />
        </div>
      </Group>
      <Group
        title="Switch with its words"
        note="Settings › General: AI for the workspace. Only the owner flips it; everyone else reads it."
      >
        <div className="max-w-xl">
          <WorkspaceAi />
        </div>
      </Group>
      <Group
        title="Plan"
        note="Settings › Plan: the plan, then this month's AI credits, then who used them for the owner. Free with 186 of 300 used, then a pilot workspace with no limit."
      >
        <div className="flex max-w-xl flex-col gap-12">
          <PlanSettings
            shown={{
              plan: 'free',
              allowance: 300,
              used: 186,
              resetsOn: '2027-01-01',
              state: 'fine'
            }}
          />
          <PlanSettings
            shown={{
              plan: 'pilot',
              allowance: null,
              used: 42,
              resetsOn: '2027-01-01',
              state: 'fine'
            }}
          />
        </div>
      </Group>
      <Group title="Toggle group">
        <ToggleGroup variant="outline" size="sm" defaultValue={['week']} aria-label="Calendar view">
          <ToggleGroupItem value="day" className="px-3">
            Day
          </ToggleGroupItem>
          <ToggleGroupItem value="week" className="px-3">
            Week
          </ToggleGroupItem>
          <ToggleGroupItem value="month" className="px-3">
            Month
          </ToggleGroupItem>
        </ToggleGroup>
      </Group>
      <Group title="Thread look" note="Rename in a thread’s row opens it from the icon.">
        <ThreadLookSpecimen />
      </Group>
    </>
  )
}

function ThreadLookSpecimen() {
  const [icon, setIcon] = useState('film')
  const [color, setColor] = useState<string>(THREAD_COLORS[2].value)
  return (
    <div className="w-fit rounded-md border bg-popover p-2">
      <ThreadLookPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
    </div>
  )
}

/* ---------- Tabs ---------- */

// The saved views a knot list starts with. These are the page's own copies, kept for this visit
// and never saved, so trying them here leaves your real views alone.
type NoFilters = Record<string, never>
const VIEW_SEED: SavedView<NoFilters>[] = [
  { id: 'all', name: 'All tasks', filters: {}, sort: null, locked: true },
  { id: 'mine', name: 'My open tasks', filters: {}, sort: null },
  { id: 'week', name: 'Due this week', filters: {}, sort: null }
]

function Tabbed({ project }: { project: Project }) {
  const views = useSavedViews<NoFilters>(null, VIEW_SEED, {})
  const threads = useThreads(project.id)
  const thread = threads.find((t) => t.name === 'Marketing') ?? threads[0]
  const part = thread?.part ?? ''
  const n = {
    knots: TASKS.filter((t) => t.project === project.id && t.part === part && t.status !== 'done')
      .length,
    decisions: DECISIONS.filter((d) => d.project === project.id && d.part === part).length,
    artifacts: ARTIFACTS.filter((a) => a.project === project.id && a.part === part).length
  }
  return (
    <>
      <Group title="Segmented">
        <Tabs defaultValue="list">
          <TabsList className="h-8 [&_button]:text-xs">
            <TabsTrigger value="list">
              <LayoutList />
              Table
            </TabsTrigger>
            <TabsTrigger value="board">
              <Kanban />
              Board
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </Group>
      <Group title="Line" note={thread?.name}>
        <Tabs defaultValue="knots">
          <div className="border-b pb-1.5">
            <TabsList variant="line" className="-ml-2 [&>button]:after:!bottom-[-11px]">
              <TabsTrigger value="knots">
                Tasks
                <Count n={n.knots} />
              </TabsTrigger>
              <TabsTrigger value="decisions">
                Decisions
                <Count n={n.decisions} />
              </TabsTrigger>
              <TabsTrigger value="artifacts">
                Artifacts
                <Count n={n.artifacts} />
              </TabsTrigger>
            </TabsList>
          </div>
        </Tabs>
      </Group>
      <Group title="Saved views" note="Deleting one says so in a toast, with Undo.">
        <ViewPills v={views} />
      </Group>
      <Group
        title="Panel header"
        note="A side panel's tabs are its top row, extra buttons and the X beside them: Chat's Context"
      >
        <PanelHeaderSpecimen />
      </Group>
      <Group
        title="Panel toggle"
        note="Opens a panel docked at the page's right. While it's open, a sidebar icon closes it"
      >
        <PanelToggleSpecimen />
      </Group>
    </>
  )
}
export const TabsSection = () => <WithPilot body={Tabbed} />

// Chat's Context panel's header.
function PanelHeaderSpecimen() {
  const [tab, setTab] = useState<'decisions' | 'artifacts'>('decisions')
  const tabs = [
    { value: 'decisions' as const, label: 'Decisions' },
    { value: 'artifacts' as const, label: 'Artifacts' }
  ]
  return (
    <Row>
      <Specimen name="Context">
        <div className="w-sm rounded-xl border bg-background">
          <PanelTabsHeader tabs={tabs} value={tab} onValue={setTab} onClose={() => {}} />
        </div>
      </Specimen>
    </Row>
  )
}

// The toggle for each panel, closed and open. Each one works, so the open state is one click away too.
function PanelToggleSpecimen() {
  const [open, setOpen] = useState<Record<string, boolean>>({ open: true })
  const one = (key: string, icon: ReactNode, label: string, variant?: 'outline') => (
    <PanelToggle
      open={!!open[key]}
      onOpenChange={(on) => setOpen((all) => ({ ...all, [key]: on }))}
      icon={icon}
      label={label}
      variant={variant}
    />
  )
  return (
    <Row>
      <Specimen name="Closed" note="The panel's name">
        <div className="flex items-center gap-2">
          {one('done', <MessageCircleCheck />, 'Done for you')}
          {one('context', <PanelRight />, 'Context', 'outline')}
        </div>
      </Specimen>
      <Specimen name="Something new" note="Closed, with what's new since you last looked">
        <PanelToggle
          open={false}
          onOpenChange={() => {}}
          icon={<MessageCircleCheck />}
          label="Done for you"
          badge={<CountBadge n={3} suffix="new" className="-mr-1" />}
        />
      </Specimen>
      <Specimen name="Open" note="The panel says its name, so the button is an icon">
        {one('open', <PanelRight />, 'Context', 'outline')}
      </Specimen>
    </Row>
  )
}

// The project's bar in each state. Its links go to the project's real pages. With the nav hidden in the desktop app
// the bar starts after the window's buttons; the web app has none, so that only shows in the desktop app.
function ProjectBarSpecimens({ project, threads }: { project: Project; threads: Thread[] }) {
  const open = threads.find((t) => t.intent) ?? threads[0]
  const states: [string, ReactNode, string?][] = [
    ['Home', <ProjectBar key="home" project={project} />],
    ['A thread', open && <ProjectBar key="thread" project={project} thread={open} />]
  ]
  return (
    <SidebarProvider className="min-h-0 flex-col gap-8">
      {states.map(([name, body, note]) => (
        <Specimen key={name} name={name} note={note}>
          <div className="w-xl max-w-full rounded-xl border bg-background">{body}</div>
        </Specimen>
      ))}
    </SidebarProvider>
  )
}

/* ---------- Menus and dialogs ---------- */

// A drawer from the right, with the one button beside its X that turns it into an overlay and back.
function DrawerSpecimen({ look, project }: { look: SheetLook; project: Project }) {
  const [open, setOpen] = useState(false)
  const decision = DECISIONS.find((d) => d.project === project.id && d.why)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        {look === 'drawer' ? 'Open a drawer' : 'Open as an overlay'}
      </Button>
      <SheetContent
        defaultLook={look}
        initialFocus={false}
        className="w-[560px] gap-0 overflow-y-auto sm:max-w-[560px]"
      >
        <SheetColumn className="flex flex-col gap-6 p-8">
          <header className="flex flex-col gap-2">
            <SheetDescription className="text-xs">{project.name}</SheetDescription>
            <SheetTitle className="type-title">{decision?.title ?? project.name}</SheetTitle>
          </header>
          {decision?.why && <p className="leading-relaxed">{decision.why}</p>}
        </SheetColumn>
      </SheetContent>
    </Sheet>
  )
}

function Overlays({ project }: { project: Project }) {
  const { openDecision, setInviteOpen, setWorkspaceOpen } = useStore()
  const threads = useThreads(project.id)
  const [open, setOpen] = useState(false)
  const [limiting, setLimiting] = useState(false)
  const teammate = Object.values(PEOPLE).find((p) => p.id !== ME.id)
  const decision = DECISIONS.find((d) => d.project === project.id && d.why)
  return (
    <>
      <Group title="Menus">
        <Row>
          <Specimen name="DropdownMenu">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="outline" size="icon-sm" aria-label="Thread options">
                    <MoreHorizontal />
                  </Button>
                }
              />
              <DropdownMenuContent align="start" className="w-44">
                <DropdownMenuItem>
                  <Pencil />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem>
                  <ArrowUp />
                  Move up
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <ArrowDown />
                  Move down
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">
                  <Archive />
                  Archive
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </Specimen>
          {/* The bottom of the account menu in the desktop app (components/app/account-menu.tsx). */}
          <Specimen name="VersionRow · up to date">
            <div className="w-72 rounded-md border bg-popover p-1 text-popover-foreground">
              <VersionRow update={{ version: '1.0.0', status: 'none' }} onRestart={() => {}} />
            </div>
          </Specimen>
          <Specimen name="VersionRow · update ready">
            <div className="w-72 rounded-md border bg-popover p-1 text-popover-foreground">
              <VersionRow
                update={{ version: '1.0.0', status: 'ready', next: '1.1.0' }}
                onRestart={() => {}}
              />
            </div>
          </Specimen>
          <Specimen name="Popover">
            <Popover>
              <PopoverTrigger
                render={
                  <Button variant="outline" size="sm">
                    Threads
                  </Button>
                }
              />
              <PopoverContent align="start" className="flex w-52 flex-col gap-2.5 text-sm">
                {threads.map((t) => (
                  <ThreadTag key={t.id} projectId={project.id} part={t.part} />
                ))}
              </PopoverContent>
            </Popover>
          </Specimen>
          <Specimen name="Tooltip">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button variant="outline" size="icon-sm" aria-label="Collapse sidebar">
                    <PanelLeft />
                  </Button>
                }
              />
              <TooltipContent>Collapse sidebar</TooltipContent>
            </Tooltip>
          </Specimen>
        </Row>
      </Group>
      <Group
        title="Main nav and page bar"
        note="A row is a paper tile while open, a faint gray on hover. A project page's bar names where you are."
      >
        <Row>
          <Specimen
            name="Nav rows"
            note="Open, hover, quiet. A project's threads are tabs on its page."
          >
            <div className="flex w-56 flex-col gap-0.5 rounded-xl bg-sidebar p-2 text-sm">
              <span className="flex h-(--nav-row-h) items-center gap-2.5 rounded-lg bg-background px-2.5">
                <ProjectMark project={project.id} look="tile" className="size-5" />
                {project.name}
              </span>
              <span className="flex h-(--nav-row-h) items-center gap-2.5 rounded-lg bg-foreground/5 px-2.5">
                <MessageCircle className="size-4 text-muted-foreground" />
                Chats
              </span>
              <span className="flex h-(--nav-row-h) items-center gap-2.5 rounded-lg px-2.5">
                <LayoutGrid className="size-4 text-muted-foreground" />
                All projects
              </span>
            </div>
          </Specimen>
          <Specimen name="Pinned" note="Only pinned projects; a quiet line while none are">
            <div className="flex gap-4">
              {[true, false].map((any) => (
                <div
                  key={String(any)}
                  className="flex w-56 flex-col gap-0.5 rounded-xl bg-sidebar p-2 text-sm"
                >
                  <span className="mb-1 flex h-7 items-center px-2.5 text-xs text-muted-foreground">
                    Pinned projects
                  </span>
                  {any ? (
                    <span className="flex h-(--nav-row-h) items-center gap-2.5 rounded-lg px-2.5">
                      <ProjectMark project={project.id} look="tile" className="size-5" />
                      {project.name}
                    </span>
                  ) : (
                    <p className="px-2.5 py-1 text-sm text-muted-foreground">
                      Pin a project to keep it here.
                    </p>
                  )}
                </div>
              ))}
            </div>
          </Specimen>
          <Specimen
            name="Pinned, focused and dragged"
            note="Keyboard focus is the app's one focus ring, inside the row. Drag a row to reorder: it fades where it is held."
          >
            <div className="flex w-56 flex-col gap-0.5 rounded-xl bg-sidebar p-2 text-sm">
              <span className="flex h-(--nav-row-h) items-center gap-2.5 rounded-lg bg-background px-2.5 outline-2 -outline-offset-2 outline-ring">
                <ProjectMark project={project.id} look="tile" className="size-5" />
                {project.name}
              </span>
              <span className="flex h-(--nav-row-h) items-center gap-2.5 rounded-lg bg-foreground/5 px-2.5">
                <ProjectMark project={project.id} look="tile" className="size-5" />
                {project.name}
              </span>
              <span className="flex h-(--nav-row-h) items-center gap-2.5 rounded-lg px-2.5 opacity-40">
                <ProjectMark project={project.id} look="tile" className="size-5" />
                {project.name}
              </span>
            </div>
          </Specimen>
          <Specimen
            name="Nav bottom"
            note="Chats above you, with unread messages; no number at 0. The only row with a count."
          >
            <div className="flex gap-4">
              {[4, 0].map((n) => (
                <div key={n} className="flex w-56 flex-col rounded-xl bg-sidebar p-2 text-sm">
                  <span className="flex h-(--nav-row-h) items-center gap-2.5 rounded-lg px-2.5">
                    <MessageCircle className="size-4 text-muted-foreground" />
                    <span className="flex-1">Chats</span>
                    {n > 0 && <CountBadge n={n} />}
                  </span>
                  <div className="mx-2 mt-2 h-px bg-border" />
                  <span className="mt-2 flex h-11 items-center gap-2.5 rounded-lg px-2">
                    <PersonAvatar id={ME.id} className="size-6" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{ME.name || 'Account'}</span>
                      <span className="truncate text-xs text-muted-foreground">Workspace</span>
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </Specimen>
          <Specimen
            name="Page bar"
            note="Settings, Tasks, Artifacts and Decisions: breadcrumb and hairline"
          >
            <SidebarProvider className="min-h-0 w-xl">
              <div className="w-full rounded-xl border bg-background">
                <ContentBar
                  crumbs={[
                    {
                      label: project.name,
                      to: '/dev',
                      icon: <ProjectMark project={project.id} look="tile" className="size-5" />
                    },
                    ...threads.slice(0, 1).map((t) => ({
                      label: t.name,
                      icon: <ThreadIcon thread={t} />
                    })),
                    { label: 'Decisions' }
                  ]}
                />
              </div>
            </SidebarProvider>
          </Specimen>
          <Specimen
            name="Bobbin bar"
            note="The chat's name opens your chats, with search. Done for you docks at the right"
          >
            <SidebarProvider className="min-h-0 w-xl">
              <div className="w-full rounded-xl border bg-background">
                <DuetBar />
              </div>
            </SidebarProvider>
          </Specimen>
          <Specimen
            name="Done for you"
            note="Docked beside your Bobbin chats. A tab per place it answers; each group is a tray of rows under its name and count, like While you were away. The expand button fills the page, the trail icon opens Because"
          >
            <div className="flex h-96 overflow-hidden rounded-xl border bg-background">
              <DonePanel />
            </div>
          </Specimen>
          <Specimen
            name="Sort Done for you"
            note="Beside the expand button: newest first, then sorted, with a dot. Each sort brings its own headings"
          >
            <div className="flex items-center gap-2">
              {(['newest', 'doubt'] as const).map((sort) => (
                <DoneSortButton
                  key={sort}
                  sort={sort}
                  onSort={(s) => toast(DONE_SORTS.find((x) => x.value === s)?.label ?? s)}
                />
              ))}
            </div>
          </Specimen>
          <Specimen
            name="Your Bobbin in Chats"
            note="At the top of the Chats list, on a wash in your Bobbin's color: how many times it replied for you, who it answered, its latest answer, and what's new. Then open"
          >
            <div className="flex flex-col gap-3">
              <div className="w-64 rounded-xl border bg-background p-2">
                <RepliedCard active={false} />
              </div>
              <div className="w-64 rounded-xl border bg-background p-2">
                <RepliedCard active />
              </div>
            </div>
          </Specimen>
          <Specimen
            name="Your Bobbin said"
            note="The answer on the painted strand of a Bobbin reply, with your Bobbin's face. Only doubt is flagged"
          >
            <div className="flex w-80 flex-col gap-3">
              {(['sure', 'fairly', 'unsure'] as const).map((sure) => (
                <span key={sure} className="flex items-center gap-2">
                  <DuetSaid text="Blue, from Trevor’s brand decision." />
                  <span className="ml-auto">
                    <DoubtFlag x={{ sure }} />
                  </span>
                </span>
              ))}
            </div>
          </Specimen>
        </Row>
      </Group>
      <Group
        title="Told your Bobbin"
        note="On the Bobbin page, what you tell your Bobbin you decided is logged right away, and its reply is the slip"
      >
        <Row>
          {(() => {
            const told = (title: string, over: Partial<Decision> = {}): Decision => ({
              id: `told-${title}`,
              project: project.id,
              part: threads[0]?.part ?? '',
              title,
              status: 'decided',
              owner: ME.id,
              at: new Date().toISOString(),
              loggedAt: new Date().toISOString(),
              version: 1,
              ...over
            })
            const opens = () => toast('Opens the decision')
            return (
              <>
                <Specimen name="Logged" className="block w-xl">
                  <LoggedSlip
                    d={told('Offer a 14-day free trial, with a card up front')}
                    onOpen={opens}
                    onEdit={() => toast('Opens the decision on its words')}
                    onUndo={() => toast('Decision archived')}
                  />
                </Specimen>
                <Specimen name="An open question" className="block w-xl">
                  <LoggedSlip
                    d={told('Should the trial need a card?', { status: 'open' })}
                    onOpen={opens}
                    onEdit={opens}
                    onUndo={() => toast('Decision archived')}
                  />
                </Specimen>
                <Specimen name="Changed since" note="No Undo once it's a V2" className="block w-xl">
                  <LoggedSlip
                    d={told('Offer a 30-day free trial, with a card up front', { version: 2 })}
                    onOpen={opens}
                    onEdit={opens}
                  />
                </Specimen>
                <Specimen name="Which project" className="block w-xl">
                  <WhichProjectSlip
                    title="Ship the beta to 20 people first"
                    decided
                    projects={MY_PROJECTS.slice(0, 3).map((p) => p.id)}
                    onPick={(p) => toast(`Logs it in ${projectName(p)}`)}
                  />
                </Specimen>
                <Specimen name="Logging there" className="block w-xl">
                  <WhichProjectSlip
                    title="Ship the beta to 20 people first"
                    decided
                    projects={MY_PROJECTS.slice(0, 3).map((p) => p.id)}
                    busy
                    onPick={() => undefined}
                  />
                </Specimen>
                <Specimen name="Taken back" className="block w-xl">
                  <ArchivedSlip
                    d={told('Offer a 14-day free trial, with a card up front')}
                    onRestore={() => toast('Decision restored')}
                  />
                </Specimen>
              </>
            )
          })()}
        </Row>
      </Group>
      <Group
        title="Your Bobbin changes a Drive file"
        note="Asked to change a Google Drive file, your Bobbin suggests it under its answer, and nothing changes in Drive until you press Make the change"
      >
        <Row>
          <DriveChangeSpecimens project={project} />
        </Row>
      </Group>
      <Group
        title="Project bar"
        note="Home and each thread: the project, then the thread, with the ⋯ and Invite at the right"
      >
        <ProjectBarSpecimens project={project} threads={threads} />
      </Group>
      <Group title="Drawers" note="The button beside the X turns one into the other">
        <Row>
          <Specimen name="Drawer">
            <DrawerSpecimen look="drawer" project={project} />
          </Specimen>
          <Specimen name="Overlay">
            <DrawerSpecimen look="overlay" project={project} />
          </Specimen>
        </Row>
      </Group>
      <Group title="Dialogs">
        <Row>
          <Specimen name="Dialog">
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger
                render={
                  <Button variant="outline" size="sm">
                    <Plus />
                    New thread
                  </Button>
                }
              />
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>New thread</DialogTitle>
                </DialogHeader>
                <Field>
                  <FieldLabel htmlFor="ds-dialog-name">Name</FieldLabel>
                  <Input id="ds-dialog-name" placeholder="Untitled thread" autoFocus />
                </Field>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={() => setOpen(false)}>Create</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </Specimen>
          <Specimen name="AlertDialog" note="Asks before a step that's hard to take back">
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button variant="outline" size="sm">
                    Leave workspace
                  </Button>
                }
              />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Leave the workspace?</AlertDialogTitle>
                  <AlertDialogDescription>
                    You leave all its projects. What you decided stays.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction>Leave workspace</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </Specimen>
          <Specimen name="AlertDialog, removing" note="Rose only where something is taken away">
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button variant="outline" size="sm">
                    Remove from project
                  </Button>
                }
              />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove them from {project.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    They stop seeing this project. What they decided stays.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive">Remove</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </Specimen>
          {decision && (
            <Specimen name="Decision sheet">
              <Button variant="outline" size="sm" onClick={() => openDecision(decision.id)}>
                Open a decision
              </Button>
            </Specimen>
          )}
          <Specimen name="Settings" note="Opens over the page, as the account menu opens it">
            <Button variant="outline" size="sm" onClick={() => navigate('/settings/profile')}>
              <SettingsIcon />
              Open Settings
            </Button>
          </Specimen>
          <Specimen name="Invite people" note="Emails, and the whole workspace or one project">
            <Button variant="outline" size="sm" onClick={() => setInviteOpen(true)}>
              <UserPlus />
              Invite people
            </Button>
          </Specimen>
          {teammate && (
            <Specimen name="Limit access" note="The owner picks the one project a member keeps">
              <Button variant="outline" size="sm" onClick={() => setLimiting(true)}>
                Limit access
              </Button>
              <LimitDialog
                person={limiting ? teammate : null}
                onClose={() => setLimiting(false)}
                onLimit={() => {
                  setLimiting(false)
                  toast(`${first(teammate.id)} now has limited access`)
                }}
              />
            </Specimen>
          )}
          <Specimen
            name="New workspace"
            note="Closed for now: the account menu says Coming soon instead"
          >
            <Button variant="outline" size="sm" onClick={() => setWorkspaceOpen(true)}>
              <Plus />
              New workspace
            </Button>
          </Specimen>
        </Row>
      </Group>
      <Group
        title="Toast"
        note="Deleting something says so in a toast that can take it back. News about your workspaces comes with where to go."
      >
        <Row>
          <Specimen name="toast">
            <Button variant="outline" size="sm" onClick={() => toast('Decision saved')}>
              Show a toast
            </Button>
          </Specimen>
          <Specimen name="With Undo">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                toast('View deleted', { action: { label: 'Undo', onClick: () => undefined } })
              }
            >
              Show a toast with Undo
            </Button>
          </Specimen>
          <Specimen name="With where to go" note="A teammate added you to a project">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                toast(`You were added to ${project.name}`, {
                  action: { label: 'Open', onClick: () => undefined }
                })
              }
            >
              Show a toast with an action
            </Button>
          </Specimen>
          <Specimen name="toast.error">
            <Button
              variant="outline"
              size="sm"
              onClick={() => toast.error("Can't reach Whyspace. Check your internet connection.")}
            >
              Show a change that failed
            </Button>
          </Specimen>
        </Row>
      </Group>
    </>
  )
}
export const OverlaysSection = () => <WithPilot body={Overlays} />

// A change your Bobbin suggested to a Drive file, in each of its states (app/drive-change.tsx).
function DriveChangeSpecimens({ project }: { project: Project }) {
  const [selecting, setSelecting] = useState(false)
  const DOC = 'application/vnd.google-apps.document'
  const SHEET = 'application/vnd.google-apps.spreadsheet'
  const file = (name: string, mime: string, access: 'edit' | 'view' = 'edit'): Artifact => ({
    id: `drive-${name}`,
    project: project.id,
    part: '',
    name,
    kind: mime === SHEET ? 'Sheet' : 'Doc',
    owner: ME.id,
    updated: '2 h',
    decisions: 0,
    meta: '',
    drive: { fileId: name, mime, readAt: new Date().toISOString(), cut: false, access }
  })
  const notes = file('Interview notes', DOC)
  const survey = file('Survey results', SHEET, 'view')
  const change = (over: Partial<DriveChange>): DriveChange => ({
    id: `change-${over.how ?? 'add_after'}-${over.state ?? 'proposed'}`,
    artifact: notes.id,
    project: project.id,
    how: 'add_after',
    passage: 'Most want one number, not a chart.',
    body: 'Two owners asked to share the number with their vet. Both said they’d pay for it.',
    summary: 'Adds the vet finding under What owners told us',
    state: 'proposed',
    ...over
  })
  const acts = {
    onMake: () => setSelecting(true),
    onNotNow: () => toast('Not changed.', { action: { label: 'Undo', onClick: () => undefined } }),
    onOpen: () => toast('Opens the file over the page'),
    onOpenInDrive: () => toast('Opens it in Google')
  }
  return (
    <>
      <Specimen
        name="Asks first"
        note="Make the change asks to select a teammate's file once"
        className="block w-md"
      >
        <DriveChangeView change={change({})} file={notes} {...acts} />
      </Specimen>
      <Specimen name="Replaces words" className="block w-md">
        <DriveChangeView
          change={change({
            how: 'replace',
            passage: 'They check it once a day, after dinner.',
            body: 'They check it twice a day, after breakfast and after dinner.'
          })}
          file={notes}
          {...acts}
        />
      </Specimen>
      <Specimen name="Rows in a sheet" className="block w-md">
        <DriveChangeView
          change={change({
            artifact: survey.id,
            how: 'add_rows',
            passage: undefined,
            body: undefined,
            rows: [
              ['Ben', 'Vet tech', '5'],
              ['Cy', 'Owner', '4']
            ],
            sheet: 'Answers'
          })}
          file={{ ...survey, drive: { ...survey.drive!, access: 'edit' } }}
          {...acts}
        />
      </Specimen>
      <Specimen name="Making it" className="block w-md">
        <DriveChangeView change={change({})} file={notes} working {...acts} />
      </Specimen>
      <Specimen name="Done" className="block w-md">
        <DriveChangeView change={change({ state: 'made' })} file={notes} {...acts} />
      </Specimen>
      <Specimen name="View only for you" className="block w-md">
        <DriveChangeView
          change={change({ artifact: survey.id, state: 'failed', problem: 'view_only' })}
          file={survey}
          {...acts}
        />
      </Specimen>
      <Specimen name="Moved since" className="block w-md">
        <DriveChangeView
          change={change({ state: 'failed', problem: 'moved' })}
          file={notes}
          {...acts}
        />
      </Specimen>
      <Specimen name="Didn't work" className="block w-md">
        <DriveChangeView
          change={change({ state: 'failed', problem: 'failed' })}
          file={notes}
          {...acts}
        />
      </Specimen>
      <Specimen name="Not now" className="block w-md">
        <DriveChangeView change={change({ state: 'dismissed' })} file={notes} {...acts} />
      </Specimen>
      <SelectOnceDialog
        open={selecting}
        name={notes.name}
        onOpenChange={setSelecting}
        onContinue={() => {
          setSelecting(false)
          toast('Opens Google’s picker with Interview notes selected')
        }}
      />
    </>
  )
}

/* ---------- People ---------- */

const AVATAR_SIZES = ['size-4', 'size-5', 'size-6', 'size-8', 'size-14']

export function PeopleSection() {
  const people = Object.values(PEOPLE)
  const teammates = people.filter((p) => p.id !== ME.id).slice(0, 4)
  const noPhoto = people.find((p) => !p.photo)
  return (
    <>
      <Group title="Avatars">
        <Row>
          {people.map((p) => (
            <Specimen key={p.id} name={first(p.id)} note={p.role || undefined}>
              <PersonAvatar id={p.id} />
            </Specimen>
          ))}
        </Row>
      </Group>
      <Group title="Sizes">
        <Row className="items-end">
          {AVATAR_SIZES.map((s) => (
            <Specimen key={s} name={s}>
              <PersonAvatar id={ME.id} className={s} />
            </Specimen>
          ))}
        </Row>
      </Group>
      <Group
        title="Bobbin"
        note="Every Bobbin is painted in one of five colors and seven shapes, the same paint as the rail's project tiles. Only the main nav’s Bobbin hops and grins on hover."
      >
        <div className="flex flex-col gap-8">
          <Row className="items-end">
            {['size-5', 'size-6', 'size-8', 'size-14'].map((s) => (
              <Specimen key={s} name={s} note={s === 'size-5' ? 'Your Bobbin' : undefined}>
                <PersonAvatar id={ME.id} agent className={s} />
              </Specimen>
            ))}
          </Row>
          <Row>
            {teammates.map((p) => (
              <Specimen key={p.id} name={first(p.id)} note={`${first(p.id)}’s Bobbin`}>
                <PersonAvatar id={p.id} agent className="size-8" />
              </Specimen>
            ))}
          </Row>
          <Row>
            {SHAPES.map((shape, i) => (
              <Specimen key={shape} name={shape} note={PIGMENTS[i % PIGMENTS.length]}>
                <DuetAvatar
                  owner={ME.id}
                  badge={false}
                  face={{ ...startFace(ME.id), shape, pigment: PIGMENTS[i % PIGMENTS.length] }}
                  className="size-8"
                />
              </Specimen>
            ))}
          </Row>
          <Row>
            <Specimen
              name="DuetFaceMaker"
              note="Change face, in the Bobbin list's ⋯ and Settings › Bobbin"
            >
              <DuetFaceMaker />
            </Specimen>
          </Row>
          <Row>
            <Specimen
              name="DuetSettingsPage"
              note="Settings › Bobbin: the face maker opens in a popover"
            >
              <div className="w-xl">
                <DuetSettingsPage />
              </div>
            </Specimen>
          </Row>
        </div>
      </Group>
      {noPhoto && (
        <Group title="No photo">
          <Row>
            <Specimen name="initials" note={noPhoto.name}>
              <PersonAvatar id={noPhoto.id} />
            </Specimen>
          </Row>
        </Group>
      )}
      <Group
        title="Your photo"
        note="Settings › Profile. A photo saves as soon as it's picked, and removing it brings your initials back."
      >
        <Specimen name="PhotoField">
          <PhotoField />
        </Specimen>
      </Group>
      <Group title="Together">
        <Row>
          <Specimen name="MiniStack" note="On a task">
            <MiniStack ids={people.slice(0, 3).map((p) => p.id)} />
          </Specimen>
        </Row>
      </Group>
    </>
  )
}

/* ---------- Projects and threads ---------- */

function Places({ project }: { project: Project }) {
  const threads = useThreads(project.id)
  const decisions = DECISIONS.filter((d) => d.project === project.id)
  const [now] = useState(() => Date.now())
  const teammate = Object.values(PEOPLE).find((p) => p.id !== ME.id)
  // Made-up archives of the pilot's projects: one an AI tool archived for a teammate, one you archived, and one from
  // before Whyspace kept who.
  const archived: Project[] = PROJECTS.slice(0, 3).map((p, i) => ({
    ...p,
    archived: true,
    archivedAt: new Date(now - [1, 3, 40][i] * 86_400_000).toISOString(),
    archivedBy: [teammate?.id, ME.id, undefined][i],
    archivedTool: i === 0 ? 'Claude' : undefined
  }))
  return (
    <>
      <Group
        title="Project marks"
        note="In the rail, the project header and the New project dialog, a hand-cut painted tile with an ink icon. In rows, the icon alone in its pigment. There are no letter marks."
      >
        <div className="flex flex-col gap-8">
          <Row>
            <Specimen name="16px" note="In rows">
              <ProjectMark project={project.id} className="size-4" />
            </Specimen>
            <Specimen name="30px tile" note="Rail">
              <ProjectMark project={project.id} look="tile" className="size-7.5" />
            </Specimen>
            <Specimen name="36px" note="Project header, Today">
              <ProjectMark project={project.id} className="size-9" />
            </Specimen>
            <Specimen name="Change it" note="Click the header mark">
              <ProjectIconButton id={project.id} className="size-9 rounded-lg" />
            </Specimen>
          </Row>
          <Row className="gap-x-8">
            {MARK_COLORS.map((c) => (
              <Specimen key={c} name={c}>
                <MarkTile
                  id={`ds-${c}`}
                  name={project.name}
                  icon={{ icon: 'cat', color: c }}
                  className="size-6"
                />
              </Specimen>
            ))}
          </Row>
        </div>
      </Group>
      <Group title="Projects">
        <ul className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          {PROJECTS.map((p) => (
            <li key={p.id} className="min-w-0">
              <ProjectLabel project={p.id} />
            </li>
          ))}
        </ul>
      </Group>
      <Group
        title="Project rows"
        note="All projects and Project settings. Projects have no cover (Keller, Dec 10)."
      >
        <div className="flex flex-col gap-8">
          <Specimen
            name="LookField"
            note="Project settings › General. Click the mark for colors and icons; a pick saves at once."
            className="block w-full max-w-2xl"
          >
            <LookField project={project} />
          </Specimen>
          <Specimen
            name="Project row"
            note="All projects, two to a line: its mark, name, when it changed and the pin."
            className="block w-full max-w-2xl"
          >
            <ProjectRow project={project} />
          </Specimen>
        </div>
      </Group>
      <Group
        title="Archived projects"
        note="The Archived tab on All projects, the latest first, each with who archived it and the AI tool they did it through. An archived project's pages open with a note. Only members of the workspace get Bring back."
      >
        <div className="flex flex-col gap-8">
          <Specimen
            name="Archived"
            note="All projects, as a member"
            className="block w-full max-w-2xl"
          >
            <ArchivedProjects projects={archived} canBringBack />
          </Specimen>
          <Specimen
            name="Archived"
            note="All projects, with limited access"
            className="block w-full max-w-2xl"
          >
            <ArchivedProjects projects={archived} canBringBack={false} />
          </Specimen>
          <Specimen
            name="ArchivedProjectNote"
            note="As a member"
            className="block w-full max-w-2xl"
          >
            <ArchivedProjectNote project={archived[0]} member />
          </Specimen>
          <Specimen
            name="ArchivedProjectNote"
            note="With limited access"
            className="block w-full max-w-2xl"
          >
            <ArchivedProjectNote project={archived[0]} member={false} />
          </Specimen>
        </div>
      </Group>
      <Group
        title="Thread tiles"
        note="On a project's home: the thread's icon in its pigment, how many decisions it holds, and what it is for"
      >
        <ul className="flex max-w-md flex-col gap-1.5">
          {threads.slice(0, 4).map((t) => {
            const summary = intentOf(t) ?? summaryOf(project.id, t.part)
            return (
              <li key={t.id}>
                <button
                  type="button"
                  data-tile
                  className="flex w-full flex-col gap-1 rounded-lg bg-muted/60 px-3 py-2 text-left transition-colors hover:bg-muted"
                >
                  <span className="flex w-full items-center gap-2 text-sm">
                    <ThreadIcon thread={t} style={{ color: pigmentOf(t) }} />
                    <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                    <DecisionCount decisions={decisions.filter((d) => d.part === t.part)} />
                  </span>
                  {summary && (
                    <span className="line-clamp-2 pl-5.5 text-xs leading-relaxed text-muted-foreground">
                      {summary}
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </Group>
      <Group title="Thread tags" note="Where a task, decision or artifact belongs, with its count">
        <ul className="flex max-w-sm flex-col gap-3 text-sm">
          {threads.map((t) => (
            <li key={t.id} className="flex items-center gap-3">
              <ThreadTag projectId={project.id} part={t.part} className="min-w-0 flex-1" />
              <ThreadCount projectId={project.id} part={t.part} />
            </li>
          ))}
        </ul>
      </Group>
    </>
  )
}
export const PlacesSection = () => <WithPilot body={Places} />

/* ---------- Latest updates ---------- */

// What your Duet might write about the pilot project's week. The real sentences come from the duet function.
const SAID =
  'You planned the promo video: 15 seconds with a blue title card, but the red end card clashes with Trevor’s blue brand.'
const SAID_MORE = `${SAID} Kelly updated the prototype and the app design.`

// The pilot project's week, in every state the card has.
function LatestUpdatesStates({ projectId }: { projectId: string }) {
  const artifacts = useArtifacts(projectId)
  const tasks = useAllTasks()
  const [since] = useState(() => new Date(Date.now() - 7 * 86_400_000).toISOString())
  const week = updatesOf(projectId, since, artifacts, tasks)
  const noArtifacts = { ...week, artifacts: [] }
  const nothing = { ...week, artifacts: [], changes: [] }
  const states: {
    name: string
    updates: Updates
    said: Said
    open?: boolean
    refresh?: boolean
    seen?: boolean
  }[] = [
    {
      name: 'Your Bobbin’s sentence, with Refresh and Mark as seen',
      updates: week,
      said: { state: 'duet', text: SAID_MORE },
      refresh: true,
      seen: true
    },
    {
      name: 'Decisions open',
      updates: week,
      said: { state: 'duet', text: SAID_MORE },
      open: true
    },
    {
      name: 'Your Bobbin is writing, or rewriting after Refresh',
      updates: week,
      said: { state: 'writing' },
      refresh: true
    },
    { name: 'No artifacts changed', updates: noArtifacts, said: { state: 'duet', text: SAID } },
    {
      name: 'AI off, or your Bobbin couldn’t write it',
      updates: week,
      said: { state: 'plain', text: plainSummary(week) }
    },
    { name: 'After Mark as seen', updates: nothing, said: { state: 'plain', text: CAUGHT_UP } },
    {
      name: 'Nothing new, never marked as seen',
      updates: nothing,
      said: { state: 'plain', text: NOTHING_NEW }
    }
  ]
  if (!week.artifacts.length && !week.changes.length) return <NoData />
  return (
    <div className="flex max-w-3xl flex-col gap-8 @container [&_figure]:items-stretch">
      {states.map((state) => (
        <Specimen key={state.name} name={state.name} className="block w-full">
          <LatestUpdatesCard
            projectId={projectId}
            updates={state.updates}
            said={state.said}
            onRefresh={state.refresh ? () => undefined : undefined}
            onMarkSeen={state.seen ? () => undefined : undefined}
            defaultOpen={state.open}
          />
        </Specimen>
      ))}
    </div>
  )
}

function ArtifactPictures({ projectId }: { projectId: string }) {
  const artifacts = useArtifacts(projectId)
  const kinds = ['Prototype', 'Figma', 'Video', 'Doc', 'Sheet', 'Repo', 'AI output'] as const
  const sample = artifacts.find((a) => a.part) ?? artifacts[0]
  if (!sample) return <NoData />
  return (
    <div className="flex flex-wrap gap-3">
      {kinds.map((kind) => (
        <Specimen key={kind} name={kind}>
          <div className="h-24 w-40 overflow-hidden rounded-xl bg-muted p-2.5">
            <ArtifactPicture
              artifact={{ ...sample, kind, where: 'whiskr-proto.vercel.app' }}
              accent={accentOf(sample)}
            />
          </div>
        </Specimen>
      ))}
    </div>
  )
}

/* ---------- Rows ---------- */

// When the sample invites below were made, and when they stop working.
const SAMPLE_SENT = new Date().toISOString()
const SAMPLE_ENDS = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()

function Rows({ project }: { project: Project }) {
  // A teammate stands in for whoever sent an invite, and for someone to add to the project.
  const teammate = Object.values(PEOPLE).find((p) => p.id !== ME.id)
  return (
    <>
      <Group
        title="Latest updates"
        note="The top of a project's Home: your Bobbin's sentence on what changed since your last visit, the artifacts that changed, and one line that counts the decisions and opens them. There's always a sentence: with nothing new, it says so, and after Mark as seen it stays and says you're all caught up."
      >
        <LatestUpdatesStates projectId={project.id} />
      </Group>
      <Group
        title="Where it stands"
        note="Latest updates' place on a project's Home when the project is new to you: the context doc in full. The X puts it away until the doc is written again."
      >
        <div className="flex max-w-3xl flex-col gap-8 @container [&_figure]:items-stretch">
          <Specimen name="A project new to you" className="block w-full">
            <WhereItStands project={project} onDismiss={() => undefined} />
          </Specimen>
        </div>
      </Group>
      <Group
        title="Your projects"
        note="The top of Today for someone who just joined: the projects they haven't caught up on, stacked, each with where it stands and what's still open from its context doc. Catch up opens its Home on Where it stands."
      >
        <div className="flex max-w-3xl flex-col gap-8 [&_figure]:items-stretch">
          <Specimen name="Two projects to catch up on" className="block w-full">
            <YourProjectsFrame>
              <CatchUpRowView
                project={project.id}
                name={project.name}
                decisions={17}
                body={
                  'A swipe app for cat playdates.\n\nThe brand is blue, the swipe card fills the screen, and the launch is in Austin with a 15-second promo video.\n\nStill open: the posters and the promo’s end card are still red.'
                }
                onCatchUp={() => undefined}
              />
              <CatchUpRowView
                project={project.id}
                name="A project with nothing open"
                decisions={1}
                body="Course PDFs turned into cited practice questions."
                onCatchUp={() => undefined}
              />
            </YourProjectsFrame>
          </Specimen>
        </div>
      </Group>
      <Group
        title="Artifact pictures"
        note="What each kind of artifact looks like, drawn in its thread's color. Pasted text shows itself."
      >
        <ArtifactPictures projectId={project.id} />
      </Group>
      <Group title="While you were away" note="A project's home">
        <div className="mb-6 max-w-2xl @container">
          <CaughtForYou project={project} />
        </div>
        <div className="max-w-2xl">
          <CaughtList projectId={project.id} />
        </div>
      </Group>
      <Group
        title="Coming soon"
        note="Settings › Connectors: a connector that's on the way is the same row, grayed out, and doesn't connect yet."
      >
        <ItemGroup className="max-w-2xl gap-3">
          <ComingSoon />
        </ItemGroup>
      </Group>
      <Group
        title="Create your workspace, while closed"
        note="When you're in no workspace and creating one is closed: an invite sent to your email, and creating a workspace, which says Coming soon. Open, the page is only the form."
      >
        <ItemGroup className="max-w-sm gap-3">
          <InviteItem
            invite={DS_INVITE(teammate?.name ?? '')}
            busy={false}
            disabled={false}
            primary
            onJoin={() => toast('You’re in Litterbox Labs')}
          />
          <CreateWorkspaceSoon />
        </ItemGroup>
      </Group>
      <Group
        title="You’re invited"
        note="Over Today once you have a workspace of your own: an invite sent to your email, with Not now and Join. Not now keeps it in the account menu."
      >
        <InvitedSpecimen by={teammate?.name ?? ''} />
      </Group>
      {teammate && (
        <Group
          title="Invited"
          note="Settings › Members. An emailed invite nobody has used yet: one to a single project, as its sender sees it, one to the whole workspace while it sends again, and one as everyone else sees it."
        >
          <ItemGroup className="max-w-2xl">
            <InviteRow
              invite={{
                id: 'ds-invite',
                email: 'new.teammate@whiskr.example',
                project: project.id,
                by: ME.id,
                at: SAMPLE_SENT,
                expires: SAMPLE_ENDS
              }}
              onSendAgain={() => toast('Invite sent again')}
              onCancel={() => toast('Invite cancelled')}
            />
            <Separator />
            <InviteRow
              invite={{
                id: 'ds-invite-sending',
                email: 'sending.again@whiskr.example',
                by: ME.id,
                at: SAMPLE_SENT,
                expires: SAMPLE_ENDS
              }}
              sending
              disabled
              onSendAgain={() => undefined}
              onCancel={() => undefined}
            />
            <Separator />
            <InviteRow
              invite={{
                id: 'ds-invite-theirs',
                email: 'someone.elses@whiskr.example',
                by: teammate.id,
                at: SAMPLE_SENT,
                expires: SAMPLE_ENDS
              }}
            />
          </ItemGroup>
        </Group>
      )}
      {teammate && (
        <Group
          title="In a project"
          note="Project settings › People. A member of the workspace, who is in every project and has no menu. Someone with limited access, with the menu that takes them out of the project, and you with limited access, who can leave. Under them, someone with limited access who isn't in the project yet."
        >
          <ItemGroup className="max-w-2xl">
            <MemberRow id={ME.id} />
            <Separator />
            <MemberRow id={teammate.id} onRemove={() => toast(`${first(teammate.id)} removed`)} />
            <Separator />
            <MemberRow id={ME.id} onRemove={() => toast(`You left ${project.name}`)} />
            <Separator />
            <AddRow id={teammate.id} onAdd={() => toast(`${first(teammate.id)} added`)} />
          </ItemGroup>
        </Group>
      )}
    </>
  )
}
export const RowsSection = () => <WithPilot body={Rows} />

/* ---------- Decisions ---------- */

// Every decision's one look (picked Nov 19): the folded slip as a card, as a mention in a sentence,
// and a plain row in a list. One of the pilot project's decisions shows every state. Then the window
// every decision opens in, in each of its states (Nov 25).
function Decisions({ project }: { project: Project }) {
  const { openDecision } = useStore()
  const all = DECISIONS.filter((d) => d.project === project.id)
  const d = all.find((x) => x.owner === ME.id && x.why && x.part) ?? all[0]
  const edited = all.find((x) => x.version > 1)
  // The why is optional: a decision without one shows a field under Why to add it.
  const noWhy =
    all.find((x) => !x.why && x.status !== 'open') ??
    DECISIONS.find((x) => !x.why && x.status !== 'open' && !x.archivedAt)
  // The window's states can come from another project when this one has none, like an open question.
  const question =
    all.find((x) => x.status === 'open') ??
    DECISIONS.find((x) => x.status === 'open' && !x.archivedAt)
  const archived = archivedDecisions(project.id)[0]
  if (!d) return <NoData />
  const someone = all.find((x) => x.owner !== ME.id && x.why) ?? d
  return (
    <>
      <Group title="Card" note="Where it lives and when, the decision and why, its mark and who">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
          {STATES.map((s) => (
            <Specimen key={s} name={s} className="w-full">
              <DecisionSlip decision={d} status={s} className="w-full" />
            </Specimen>
          ))}
          <Specimen name="Edited" note="V2 once someone changed it" className="w-full">
            <DecisionSlip decision={{ ...d, version: 2 }} className="w-full" />
          </Specimen>
          <Specimen name="Goes against" note="Until one of the two changes" className="w-full">
            <DecisionSlip decision={{ ...d, clashes: someone.id }} className="w-full" />
          </Specimen>
          <Specimen name="Waiting for someone" className="w-full">
            <DecisionSlip
              className="w-full"
              decision={someone}
              status="open"
              note={`Waiting for ${first(someone.owner)}`}
            />
          </Specimen>
        </div>
      </Group>
      <Group title="Small" note="Inside another card, like Needs you">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
          <DecisionSlip decision={{ ...d, clashes: someone.id }} size="sm" clamp />
          <DecisionSlip decision={someone} size="sm" clamp />
        </div>
      </Group>
      <Group title="Mention" note="Named in a sentence, like Goes against">
        <div className="flex flex-col items-start gap-2">
          <DecisionMention decision={someone} onOpen={() => toast('Opens the decision')} />
          <DecisionMention decision={d} status="open" />
        </div>
      </Group>
      <Group title="Row" note="Plain in a list, no fold">
        <div className="flex max-w-3xl flex-col divide-y overflow-hidden rounded-xl border bg-paper">
          {all.slice(0, 4).map((x) => (
            <DecisionRow key={x.id} decision={x} onOpen={() => toast('Opens the decision')} />
          ))}
        </div>
      </Group>
      <Group title="Row, stacked" note="A narrow list, like Context beside a chat">
        <ul className="flex max-w-sm flex-col">
          {all.slice(0, 4).map((x, i) => (
            <li key={x.id}>
              <DecisionRow decision={x} stacked selected={i === 1} onOpen={() => {}} />
            </li>
          ))}
        </ul>
      </Group>
      <Group
        title="Window"
        note="Anyone in the project can edit a decision, bring back an earlier version, archive it and restore it. These save for real."
      >
        <Row>
          <Specimen name="Decided">
            <Button variant="outline" size="sm" onClick={() => openDecision(d.id)}>
              Open
            </Button>
          </Specimen>
          {noWhy && (
            <Specimen name="No why" note="Add a reason, in place">
              <Button variant="outline" size="sm" onClick={() => openDecision(noWhy.id)}>
                Open
              </Button>
            </Specimen>
          )}
          <Specimen name="Editing" note="Its title and why, in place">
            <Button
              variant="outline"
              size="sm"
              onClick={() => openDecision(d.id, { edit: 'title' })}
            >
              Edit
            </Button>
          </Specimen>
          {edited && (
            <Specimen name="History" note={`V1 to V${edited.version}`}>
              <Button variant="outline" size="sm" onClick={() => openDecision(edited.id)}>
                Open
              </Button>
            </Specimen>
          )}
          {question && (
            <Specimen name="Open question" note="Decide it">
              <Button variant="outline" size="sm" onClick={() => openDecision(question.id)}>
                Open
              </Button>
            </Specimen>
          )}
          {archived && (
            <Specimen name="Archived" note="Restore it">
              <Button variant="outline" size="sm" onClick={() => openDecision(archived.id)}>
                Open
              </Button>
            </Specimen>
          )}
        </Row>
      </Group>
    </>
  )
}
export const DecisionsSection = () => <WithPilot body={Decisions} />

/* ---------- Decision card ---------- */

function Card({ project }: { project: Project }) {
  const artifact = ARTIFACTS.find(
    (a) => a.project === project.id && decisionsOf(a, TASKS).length > 1
  )
  if (!artifact) return <NoData />
  return (
    <Group title={artifact.name}>
      <DecisionCard
        artifact={artifact}
        decisions={decisionsOf(artifact, TASKS)}
        title={artifact.name}
        className="max-w-2xl"
      />
    </Group>
  )
}
export const CardSection = () => <WithPilot body={Card} />

/* ---------- Needs you ---------- */

export function NeedsSection() {
  // Today's list, with From your AI tools first in its place.
  const queue = useNeedsQueue(useNeedsItems(useTodayStack()))
  return (
    <Group
      title="On Today"
      note="A short list: every item a row with one verb, the top one open and answered in place. Skipped ones wait in the list above"
    >
      <div className="max-w-3xl">
        <div className="mb-4 flex h-8 items-center gap-2 text-sm">
          <span className="text-muted-foreground tabular-nums">{queue.queue.length}</span>
          <div className="ml-auto">
            <Skipped queue={queue} />
          </div>
        </div>
        <NeedsList queue={queue} onOpen={() => {}} />
      </div>
    </Group>
  )
}

/* ---------- Messages ---------- */

// Rows of the Chats list, made up from the people here. Each is as wide as the list.
function ChatListSpecimen({ teammate }: { teammate: string }) {
  const left = Object.values(PEOPLE).find((p) => p.left)?.id
  const [now] = useState(() => Date.now())
  const ago = (days: number, hours = 0) =>
    new Date(now - days * 86400000 - hours * 3600000).toISOString()
  const said = (who: string, text: string, at: string, more: Partial<ChatMsg> = {}): ChatMsg => ({
    id: `${who}-${at}`,
    who,
    text,
    at,
    ...more
  })
  const chat = (kind: Chat['kind'], with_: string, msgs: ChatMsg[], name?: string): Chat => ({
    id: 'specimen',
    kind,
    name: name ?? PEOPLE[with_]?.name ?? 'Someone',
    members: [ME.id, with_],
    links: [],
    msgs,
    at: msgs[msgs.length - 1]?.at ?? ago(0)
  })
  const rows: { name: string; note: string; chat: Chat; unread?: number; active?: boolean }[] = [
    {
      name: 'Read',
      note: 'Their message, then when',
      chat: chat('dm', teammate, [
        said(teammate, 'Sounds good, I’ll update the brief tonight.', ago(0, 1))
      ])
    },
    {
      name: 'Unread',
      note: 'Bold, with the count',
      unread: 2,
      chat: chat(
        'group',
        teammate,
        [said(teammate, 'Can we move the launch post to Thursday?', ago(0, 3))],
        'Marketing team'
      )
    },
    {
      name: 'Yours',
      note: 'Starts with You',
      chat: chat('dm', teammate, [said(ME.id, 'Pushed the new list, take a look.', ago(1))])
    },
    {
      name: 'A Bobbin’s',
      note: 'Starts with whose Bobbin',
      chat: chat('dm', teammate, [
        said(teammate, 'We went with the cream background.', ago(3), { duet: true })
      ])
    },
    {
      name: 'Only decisions',
      note: 'Says so',
      chat: chat(
        'group',
        teammate,
        [said(teammate, '', ago(9), { cards: ['a', 'b'] })],
        'Brand team'
      )
    },
    {
      name: 'Open',
      note: 'The chat that’s showing',
      active: true,
      chat: chat('dm', teammate, [said(teammate, 'Thanks!', ago(0, 2))])
    },
    ...(left
      ? [
          {
            name: 'Someone who left',
            note: 'Gray, there to read',
            chat: chat('dm', left, [said(left, 'See you Monday.', ago(12))])
          }
        ]
      : []),
    {
      name: 'No messages yet',
      note: 'Just the name',
      chat: chat('group', teammate, [], 'New group')
    }
  ]
  return (
    <Row>
      {rows.map((r) => (
        <Specimen key={r.name} name={r.name} note={r.note}>
          <ul className="flex w-(--list-column-w) flex-col">
            <ChatRow chat={r.chat} unread={r.unread} active={r.active} />
          </ul>
        </Specimen>
      ))}
    </Row>
  )
}

// Your Bobbin logs decisions from chats: what shows under a message. Asked with @Bobbin, it logs
// one for everyone in the project; otherwise it asks you first, only for you. Nothing here saves.
function LogSpecimens({ project, decision }: { project: Project; decision: Decision }) {
  const against = useGoesAgainst()
  const mine = DECISIONS.find(
    (d) => d.project === project.id && d.owner === ME.id && d.status === 'decided' && !against(d)
  ) ?? { ...decision, owner: ME.id, deciders: [] }
  const open = DECISIONS.find((d) => d.project === project.id && d.status === 'open')
  const clashing = DECISIONS.find((d) => d.project === project.id && against(d))
  const ask: Ask = {
    id: 'ask',
    mode: 'noticed',
    project: project.id,
    part: decision.part || undefined,
    title: 'Post the teaser on Friday',
    why: 'Friday mornings get the most views.',
    decided: true,
    deciders: []
  }
  const nothing = () => {}
  const notSaved = async () => false
  return (
    <Group
      title="Your Bobbin logs decisions"
      note="Under a message. @Bobbin logs it for everyone in the project; otherwise your Bobbin asks you first"
    >
      <div className="flex max-w-2xl flex-col gap-8">
        <Specimen name="Logging" note="Since you asked with @Bobbin" className="block w-full">
          <LogLine state="logging" onRetry={nothing} />
        </Specimen>
        <Specimen name="Logged" note="Edit and Archive for whoever asked" className="block w-full">
          <LoggedBy decision={mine} by={ME.id} onOpen={nothing} />
        </Specimen>
        <Specimen name="Logged, a teammate’s" className="block w-full">
          <LoggedBy decision={decision} by={decision.owner} onOpen={nothing} />
        </Specimen>
        {open && (
          <Specimen name="Nothing decided yet" note="Logged as open" className="block w-full">
            <LoggedBy decision={open} by={open.owner} onOpen={nothing} />
          </Specimen>
        )}
        {clashing && (
          <Specimen name="Goes against another" className="block w-full">
            <LoggedBy decision={clashing} by={clashing.owner} onOpen={nothing} />
          </Specimen>
        )}
        <Specimen name="Couldn’t log it" className="block w-full">
          <LogLine state="failed" onRetry={nothing} />
        </Specimen>
        <Specimen name="Nothing to log" className="block w-full">
          <LogLine state="nothing" onRetry={nothing} />
        </Specimen>
        <Specimen
          name="Which project?"
          note="It couldn’t tell, so it asks only you"
          className="block w-full"
        >
          <WhichProject
            ask={{ ...ask, id: 'ask-which', mode: 'asked', project: undefined, part: undefined }}
            at={decision.at}
            onPick={notSaved}
          />
        </Specimen>
        <Specimen
          name="Log this decision?"
          note="Only for you. Edit changes it first"
          className="block w-full"
        >
          <AskToLog ask={ask} onLog={notSaved} onDismiss={nothing} />
        </Specimen>
        <Specimen name="No why" note="Nothing asks for one" className="block w-full">
          <AskToLog
            ask={{ ...ask, id: 'ask-no-why', why: '' }}
            onLog={notSaved}
            onDismiss={nothing}
          />
        </Specimen>
        <Specimen name="No project yet" note="Log it waits for one" className="block w-full">
          <AskToLog
            ask={{ ...ask, id: 'ask-where', project: undefined, part: undefined }}
            onLog={notSaved}
            onDismiss={nothing}
          />
        </Specimen>
      </div>
    </Group>
  )
}

function Messages({ project }: { project: Project }) {
  const decision = DECISIONS.find(
    (d) => d.project === project.id && d.status === 'decided' && d.owner !== ME.id
  )
  const teammate = Object.values(PEOPLE).find((p) => p.id !== ME.id && p.id !== decision?.owner)
  // Questions a Duet answered in your chats.
  const answered = useChats()
    .flatMap((c) => {
      const { shown, replyOf } = foldReplies(c.msgs)
      return shown.flatMap((m) => {
        const reply = replyOf(m.id)
        return reply ? [{ m, reply }] : []
      })
    })
    .slice(0, 2)
  // A message of yours: its ⋯ edits it in place, here without saving.
  const [editing, setEditing] = useState(false)
  const [words, setWords] = useState('The posters go up on Thursday.')
  // What an answer of your Duet's cites: a few of the project's decisions, and a doc kept in Whyspace.
  const cited = DECISIONS.filter((d) => d.project === project.id && d.status === 'decided').slice(
    0,
    2
  )
  const doc = ARTIFACTS.find((a) => a.project === project.id && a.versions?.length)
  if (!decision || !teammate) return <NoData />
  const title = decision.title.replace(/\.$/, '')
  return (
    <>
      <Group
        title="Chat list"
        note="Each chat's latest message under its name, like Slack's DMs tab. Bold while something is new"
      >
        <ChatListSpecimen teammate={teammate.id} />
      </Group>
      <Group title="Chats" note="A Bobbin’s answer folds under the question">
        {answered.length ? (
          <div className="flex max-w-2xl flex-col">
            {answered.map(({ m, reply }) => (
              <Message
                key={m.id}
                m={m}
                reply={reply}
                grouped={false}
                waiting={false}
                onQuote={() => {}}
                onOpen={() => {}}
              />
            ))}
          </div>
        ) : (
          <NoData />
        )}
      </Group>
      <LogSpecimens project={project} decision={decision} />
      <Group
        title="Your Bobbin’s draft"
        note="At the bottom of the chat, only for you, when your Bobbin is set to Draft for me. Send quotes the question; here it only shows Sending…"
      >
        <div className="flex max-w-2xl flex-col">
          <Offer text={`I drafted your reply to ${first(teammate.id)}.`}>
            <DraftReply
              draft={`${sentence(title)}${decision.why ? ` ${sentence(decision.why)}` : ''}`}
              from={decision.id}
              to={first(teammate.id)}
              onOpen={() => {}}
              onSend={() => new Promise((done) => setTimeout(() => done(false), 1500))}
            />
          </Offer>
        </div>
      </Group>
      <Group title="Your message" note="Hover it for Quote and ⋯. Edit changes it in place">
        <div className="flex max-w-2xl flex-col">
          <Message
            m={{ id: 'mine', who: ME.id, text: words, at: decision.at, edited: true }}
            grouped={false}
            waiting={false}
            onQuote={() => {}}
            onOpen={() => {}}
            editing={editing}
            onEdit={() => setEditing(true)}
            onSave={(text) => {
              setWords(text)
              setEditing(false)
            }}
            onCancel={() => setEditing(false)}
            onDelete={() => {}}
          />
        </div>
      </Group>
      <Group title="Your Bobbin" note="The greeting, then the conversation">
        <div className="flex max-w-2xl flex-col gap-8">
          <Specimen name="Greeting">
            <Greeting />
          </Specimen>
          <Specimen
            name="Starting points"
            note="Under the greeting of a new chat. The app answers these two itself, so they work with AI off."
            className="block w-full"
          >
            <Jumpstarts jumpstarts={SUGGESTIONS} onSend={() => {}} className="w-full" />
          </Specimen>
          <div className="flex w-full flex-col gap-5">
            <DuetMessages
              msgs={[
                {
                  id: 'why',
                  who: 'me',
                  text: `Why ${title.charAt(0).toLowerCase()}${title.slice(1)}?`,
                  at: decision.at
                },
                {
                  id: 'reason',
                  who: 'ai',
                  text: decision.why ? sentence(decision.why) : 'Nobody said why.',
                  refs: [decision.id],
                  at: decision.at
                },
                { id: 'thinking', who: 'ai', text: '', thinking: true, at: decision.at }
              ]}
            />
          </div>
          <Specimen
            name="An answer"
            note="How sure it was, then the decisions and docs it cites. Several decisions of one project also open in Decisions."
            className="block w-full"
          >
            <div className="flex w-full flex-col gap-5">
              <DuetMessages
                msgs={[
                  {
                    id: 'q',
                    who: 'me',
                    text: `What did we decide in ${project.name}?`,
                    at: decision.at
                  },
                  {
                    id: 'a',
                    who: 'ai',
                    text: `${cited.map((d) => sentence(d.title)).join(' ')} That’s what the record says so far.`,
                    refs: cited.map((d) => d.id),
                    docs: doc ? [{ id: doc.id, version: 1 }] : undefined,
                    sure: 'fairly',
                    at: decision.at
                  }
                ]}
              />
            </div>
          </Specimen>
          <Specimen
            name="On its way"
            note="Reading a doc, then the words as they’re written"
            className="block w-full"
          >
            <div className="flex w-full flex-col gap-5">
              <DuetMessages
                msgs={[
                  {
                    id: 'reading',
                    who: 'ai',
                    text: '',
                    thinking: true,
                    reading: doc?.name ?? 'Cat research',
                    at: decision.at
                  },
                  {
                    id: 'writing',
                    who: 'ai',
                    text: `${sentence(decision.title)} ${first(decision.owner)} decided it`,
                    thinking: true,
                    at: decision.at
                  }
                ]}
              />
            </div>
          </Specimen>
          <Specimen
            name="Nothing covers it"
            note="No mark and no sources: there was nothing to be sure of"
            className="block w-full"
          >
            <div className="flex w-full flex-col gap-5">
              <DuetMessages
                msgs={[
                  { id: 'next', who: 'me', text: 'What should we decide next?', at: decision.at },
                  {
                    id: 'none',
                    who: 'ai',
                    text: 'No decision or doc covers that yet. It’s yours to decide.',
                    at: decision.at
                  },
                  {
                    id: 'unsure-q',
                    who: 'me',
                    text: 'Does that hold for the posters too?',
                    at: decision.at
                  },
                  {
                    id: 'unsure',
                    who: 'ai',
                    text: `Probably. ${sentence(decision.title)} Nothing says it covers the posters, so check with ${first(decision.owner)}.`,
                    refs: [decision.id],
                    sure: 'unsure',
                    at: decision.at
                  }
                ]}
              />
            </div>
          </Specimen>
          <Specimen
            name="The box"
            note="Empty, then with the line that says who writes the answers"
            className="block w-full"
          >
            <div className="flex w-full flex-col">
              <Composer placeholder="How can I help?" onSend={async () => true} max={2000} />
              <p className="pt-2 text-center text-xs text-muted-foreground">{WRITTEN_BY}</p>
            </div>
          </Specimen>
          <Specimen
            name="The box, near its limit"
            note="A count shows for the last 200 characters"
            className="block w-full"
          >
            <Composer
              className="w-full"
              placeholder="How can I help?"
              onSend={async () => true}
              max={2000}
              tooLong="A question holds up to 2,000 characters."
              given={'Why did we pick this? '.repeat(88).trim()}
            />
          </Specimen>
          <Specimen
            name="The box, past its limit"
            note="Send waits, and a line says why"
            className="block w-full"
          >
            <Composer
              className="w-full"
              placeholder="How can I help?"
              onSend={async () => true}
              max={2000}
              tooLong="A question holds up to 2,000 characters."
              given={'Why did we pick this? '.repeat(93).trim()}
            />
          </Specimen>
          <Specimen
            name="AI is off"
            note="The owner turned it off in Settings › General: the box gives way to this line"
            className="block w-full"
          >
            <div className="w-full">
              <AiOff />
            </div>
          </Specimen>
          <Specimen
            name="The box, 90% of the AI credits used"
            note="The team has used 90% or more of this month's AI credits"
            className="block w-full"
          >
            <Composer
              className="w-full"
              placeholder="How can I help?"
              onSend={async () => true}
              max={2000}
              note="Your team has used 92% of this month’s AI credits."
            />
          </Specimen>
          <Specimen
            name="Out of AI credits"
            note="All of this month's AI credits are used: the box gives way to this line, with See plan for the owner"
            className="block w-full"
          >
            <div className="w-full">
              <OutOfCredits />
            </div>
          </Specimen>
        </div>
      </Group>
      <Group title="Reply" note="Answering a teammate's question to your Bobbin">
        <div className="flex max-w-xl flex-col gap-3">
          <Bubble who={teammate.id} name={teammate.name} when="9:30">
            Is this still the plan: {title}?
          </Bubble>
          <DuetNote>
            {first(decision.owner)}’s decision answers this: “{decision.title}”.
          </DuetNote>
          <Bubble who={ME.id} mine when="9:31">
            Yes, that’s still the plan.
          </Bubble>
        </div>
      </Group>
    </>
  )
}
export const MessagesSection = () => <WithPilot body={Messages} />

/* ---------- Overlay ---------- */

// The open overlay, saving to one thread: the thread of the first thing that needs you, then a thread
// of yours with nothing waiting.
export function OverlaySection() {
  const rows = useNeedsRows()
  const where = firstWhere(rows)
  const waits = rows.filter(isOverlayRow)
  const quiet = wheresNow()
    .flatMap((p) => p.threads.map((t) => ({ project: p.project.id, part: t.part })))
    .find((w) => !waits.some((r) => isHere(r, w)))
  const [a, b, c] = PROJECTS.map((p) => p.id)
  if (!where) return <NoData />
  // The folded pill, as the overlay window draws it.
  const pill = (projects: string[], count: number, open?: boolean) => (
    <OverlayPill
      marks={pillMarks(projects)}
      count={count}
      data-open={open || undefined}
      aria-label={`Open Whyspace. ${foldLabel(count)}`}
      title={foldLabel(count)}
    />
  )
  return (
    <>
      <Group title="Open" note="One card at a time: a possible misalignment you haven’t seen yet">
        <OverlayPanel where={where} />
      </Group>
      {quiet && (
        <Group title="Nothing waiting">
          <OverlayPanel where={quiet} />
        </Group>
      )}
      <Group
        title="Over other apps"
        note="The desktop app's overlay floats over other apps in a window of its own (screens/overlay-window.tsx). Resting the pointer on the pill opens this card beside it, centered on it, and it goes once the pointer leaves both. A click on the pill or into the card keeps it until the X, Esc or a click elsewhere. The mark opens Whyspace. A clash nobody has shown you opens it by itself."
      >
        <OverlayPanel where={where} onOpenApp={() => {}} onClose={() => {}} />
      </Group>
      <Group title="Loading" note="Its first load, after you sign in">
        <OverlayPanel onOpenApp={() => {}} onClose={() => {}}>
          <OverlayLoading />
        </OverlayPanel>
      </Group>
      <Group title="Couldn’t load" note="It tries again every minute, or now with Try again">
        <OverlayPanel onOpenApp={() => {}} onClose={() => {}}>
          <OverlayFailed error={errorText(new Error('Failed to fetch'))} onRetry={() => {}} />
        </OverlayPanel>
      </Group>
      <Group
        title="Folded"
        note="Floating, it folds to a pill on the screen's edge, which you can drag along either side: the projects you're working in, freshest first, and how many things wait. Working in none, the projects where something waits. In the menu bar, the Whyspace mark shows the same number."
      >
        <div className="flex flex-wrap items-start gap-8">
          {a && (
            <Specimen name="OverlayPill" note="Working in one project">
              {pill([a], 3)}
            </Specimen>
          )}
          {a && b && (
            <Specimen name="OverlayPill" note="In two">
              {pill([a, b], 5)}
            </Specimen>
          )}
          {a && b && c && (
            <Specimen name="OverlayPill" note="In three or more">
              {pill([a, b, c], 12)}
            </Specimen>
          )}
          {a && (
            <Specimen name="OverlayPill" note="Nothing waits">
              {pill([a], 0)}
            </Specimen>
          )}
          <Specimen name="OverlayPill" note="No projects yet">
            {pill([], 0)}
          </Specimen>
          {a && (
            <Specimen name="OverlayPill" note="Its card is open">
              {pill([a], 3, true)}
            </Specimen>
          )}
        </div>
      </Group>
      <Group
        title="Where it lives"
        note="Settings › Overlay, in the desktop app: Floating, Menu bar or Off. Off, a clash still sends a notification."
      >
        <div className="grid w-full max-w-xl grid-cols-3 gap-3">
          {(['floating', 'menubar', 'off'] as const).map((mode) => (
            <Specimen key={mode} name={`ModePreview ${mode}`} className="w-full">
              <ModePreview mode={mode} className="w-full" />
            </Specimen>
          ))}
        </div>
      </Group>
    </>
  )
}

/* ---------- Table ---------- */

// As in a thread: the project's knots with its Thread filter on. Picking another thread here stays on this page.
function KnotTable({ project }: { project: Project }) {
  const threads = useThreads(project.id)
  const thread = threads.find((t) => t.name === 'Marketing') ?? threads[0]
  const knots = useTasks().filter((t) => t.project === project.id)
  const [part, setPart] = useState(thread?.part ?? 'all')
  return (
    <div className="flex flex-col gap-8">
      <div className="@container">
        <TaskList projectId={project.id} tasks={knots} part={part} onPart={setPart} />
      </div>
      {/* Too narrow for its columns: the labels and rows scroll sideways, the header bar's ends stay put. */}
      <div className="@container max-w-sm">
        <TaskList projectId={project.id} tasks={knots} part={part} onPart={setPart} />
      </div>
    </div>
  )
}
export const TableSection = () => <WithPilot body={KnotTable} />

/* ---------- Board ---------- */

function KnotBoard({ project }: { project: Project }) {
  const { patchTask } = useStore()
  const knots = useTasks().filter((t) => t.project === project.id)
  // The drawn states use knots that are where the picture puts them, when the project has some.
  const [held = knots[0], beside = held] = knots.filter((t) => t.status === 'todo')
  const under = knots.find((t) => t.status === 'prog') ?? held
  if (!held) return <NoData />
  // What a card says on a project's board: its thread, its title, when it's due and who has it.
  const lines = (t: Task) => (
    <>
      <span className="text-xs text-muted-foreground">
        <ThreadTag projectId={project.id} part={t.part} />
      </span>
      <span className="font-medium leading-snug">{t.title}</span>
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="ml-auto">{t.due}</span>
        <MiniStack ids={assigneesOf(t)} />
      </span>
    </>
  )
  return (
    <>
      <Group
        title="Board"
        note="A column for each status. Dragging a card to another column changes its task's status, here as in the app."
      >
        <TaskBoard
          tasks={knots}
          onOpen={() => {}}
          onMove={(t, status) => patchTask(t.id, { status })}
          card={lines}
        />
      </Group>
      <Group
        title="While a card is held"
        note="The card fades where it was picked up, and the wash of the column it is held over deepens. The column it came from stays as it is."
      >
        <div className="grid grid-cols-3 gap-3">
          <Specimen
            name="BoardCard dragging"
            note="Where it was picked up"
            className="block w-full"
          >
            <BoardColumn status="todo" count={2}>
              <BoardCard dragging onOpen={() => {}}>
                {lines(held)}
              </BoardCard>
              <BoardCard onOpen={() => {}}>{lines(beside)}</BoardCard>
            </BoardColumn>
          </Specimen>
          <Specimen name="BoardColumn over" note="A card is held over it" className="block w-full">
            <BoardColumn status="prog" count={1} over>
              <BoardCard onOpen={() => {}}>{lines(under)}</BoardCard>
            </BoardColumn>
          </Specimen>
          <Specimen name="BoardColumn" note="No tasks with this status" className="block w-full">
            <BoardColumn status="done" count={0} />
          </Specimen>
        </div>
      </Group>
    </>
  )
}
export const BoardSection = () => <WithPilot body={KnotBoard} />

/* ---------- Empty states ---------- */

// A joiner's own steps (Keller, Dec 8), with Connect done.
const JOINED_STEPS: Step[] = [
  { id: 'connect', label: 'Connect your AI tools', done: true },
  { id: 'catch-up', label: 'Catch up on Whiskr', done: false },
  { id: 'pin', label: 'Pin your projects', done: false }
]
const START_STEPS: Step[] = [
  { id: 'project', label: 'Create a project', done: true },
  { id: 'connect', label: 'Connect your AI tools', done: false },
  { id: 'thread', label: 'Add a thread', done: false },
  { id: 'invite', label: 'Invite your team', done: false }
]

function HintSpecimen() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  // Closed until pressed: an open tip dims the whole page.
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button ref={setAnchor} variant="outline" size="sm" onClick={() => setOpen(true)}>
        Artifacts and Decisions
      </Button>
      {open && (
        <Hint
          anchor={anchor}
          align="start"
          onDismiss={() => setOpen(false)}
          actions={
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
              Got it
            </Button>
          }
        >
          Your artifacts and decisions land here as you work in your AI tools.
        </Hint>
      )}
    </>
  )
}

// A card of your first project's walkthrough (Keller, Dec 9, app/project-tour.tsx): a loop above the words, a step,
// Skip, Back from the second card on, and Next (Keller, Dec 10).
function HintTourSpecimen({ tasks }: { tasks?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button ref={setAnchor} variant="outline" size="sm" onClick={() => setOpen(true)}>
        {tasks ? 'Tasks' : 'Artifacts and decisions'}
      </Button>
      {open && (
        <Hint
          anchor={anchor}
          align="start"
          className="w-72"
          step={tasks ? '1 of 3' : '2 of 3'}
          media={tasks ? <TasksLoop /> : <LibraryLoop />}
          onDismiss={() => setOpen(false)}
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Skip
              </Button>
              {!tasks && (
                <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                  Back
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
                Next
              </Button>
            </>
          }
        >
          {tasks
            ? 'Keep track of your team’s tasks here.'
            : 'Your team’s artifacts and decisions land here, straight from your AI tools.'}
        </Hint>
      )}
    </>
  )
}

// A tip that lights the whole of what it's about, edge to edge, like the swipe tips on the nav's pages (Keller, Dec 8).
function HintWholeSpecimen() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  return (
    <div className="flex items-center gap-4">
      <div
        ref={setAnchor}
        className="flex h-48 w-40 flex-col gap-1 rounded-sheet bg-nav-tray p-3 text-sm inset-ring inset-ring-foreground/12"
      >
        <span className="font-medium">Whiskr</span>
        <span className="text-muted-foreground">Home</span>
        <span className="text-muted-foreground">Tasks</span>
      </div>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Show the tip
      </Button>
      {open && (
        <Hint
          anchor={anchor}
          side="right"
          lit="whole"
          step="1 of 2"
          onDismiss={() => setOpen(false)}
          actions={
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
              Next
            </Button>
          }
        >
          Swipe here to switch projects.
        </Hint>
      )}
    </div>
  )
}

export function EmptySection() {
  return (
    <Group title="A new project">
      <Specimen name="EmptyStart" note="No tasks yet" className="block w-full max-w-xl">
        <EmptyStart
          icon={ListTodo}
          title="Create your first task"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm">
                <Plus />
                New task
              </Button>
              <Button size="sm" variant="secondary">
                <Spline />
                New thread
              </Button>
            </div>
          }
        />
      </Specimen>
      {/* At the bottom right of Home until the project's first decision. */}
      <Row>
        <Specimen name="StartCard" note="No AI tool connected yet: it only asks to connect one">
          <StartCard look={{ kind: 'connect' }} />
        </Specimen>
        <Specimen name="StartCard" note="Connected. The logos change every 3 seconds">
          <StartCard look={{ kind: 'copy' }} />
        </Specimen>
        <Specimen name="StartCard copied" note="For a moment after Copy">
          <StartCard look={{ kind: 'copy' }} copied />
        </Specimen>
        <Specimen name="StartCard whole" note="After clicking the line">
          <StartCard look={{ kind: 'copy' }} whole />
        </Specimen>
      </Row>
      {/* Start here (Keller, Dec 6): at the top of the side column (Keller, Dec 8) until every step is done or it's
          closed. */}
      <Row>
        <Specimen name="StartHereCard" note="Just made a project">
          <StartHereCard steps={START_STEPS} />
        </Specimen>
        <Specimen
          name="StartHereCard"
          note="Invite your team is next, and someone alone can skip it"
        >
          <StartHereCard
            steps={START_STEPS.map((step) => ({ ...step, done: step.id !== 'invite' }))}
          />
        </Specimen>
        <Specimen name="StartHereCard" note="Someone who joined the workspace">
          <StartHereCard steps={JOINED_STEPS} />
        </Specimen>
      </Row>
      <Row>
        <Specimen name="Hint" note="A one-time tip beside what it's about" className="pb-32">
          <HintSpecimen />
        </Specimen>
        <Specimen name="Hint" note="Lighting the whole of it, like the swipe tips">
          <HintWholeSpecimen />
        </Specimen>
      </Row>
      <Row>
        <Specimen name="LibraryLoop" note="The walkthrough's loop for Artifacts and decisions">
          <div className="w-68">
            <LibraryLoop />
          </div>
        </Specimen>
        <Specimen name="TasksLoop" note="Its loop for Tasks">
          <div className="w-68">
            <TasksLoop />
          </div>
        </Specimen>
        <Specimen name="Hint" note="The walkthrough's first card" className="pb-80">
          <HintTourSpecimen tasks />
        </Specimen>
        <Specimen
          name="Hint"
          note="A walkthrough card after the first, with Back"
          className="pb-80"
        >
          <HintTourSpecimen />
        </Specimen>
      </Row>
      <Specimen
        name="OverviewExamples"
        note="The Projects overview's first visit, in place of your projects"
        className="block w-full"
      >
        <div className="flex h-192 w-full overflow-x-auto rounded-sheet bg-layer pr-2 pb-2">
          <OverviewExamples />
        </div>
      </Specimen>
      <Specimen name="EmptyStart" note="A project's artifacts" className="block w-full max-w-xl">
        <EmptyStart
          icon={Shapes}
          title="Add your first artifact"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm">
                <Plus />
                Add artifact
              </Button>
              <Button size="sm" variant="secondary">
                <Spline />
                New thread
              </Button>
            </div>
          }
        />
      </Specimen>
    </Group>
  )
}

// The invite the design page shows, from the pilot workspace.
const DS_INVITE = (by: string) => ({
  id: 'ds-my-invite',
  workspace_id: '',
  workspace_name: 'Litterbox Labs',
  project_name: '',
  invited_by_name: by
})

function InvitedSpecimen({ by }: { by: string }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            Show You’re invited
          </Button>
        }
      />
      <InvitedContent
        invite={DS_INVITE(by)}
        busy={false}
        onNotNow={() => setOpen(false)}
        onJoin={() => {
          setOpen(false)
          toast('You’re in Litterbox Labs')
        }}
      />
    </Dialog>
  )
}
