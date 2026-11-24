import type { ReactNode } from 'react'
import {
  ArrowUpDown,
  BookOpen,
  CalendarDays,
  ChevronRight,
  FileText,
  FlaskConical,
  MessageCircleCheck,
  MessageSquare,
  Play,
  Route,
  Users,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Sheet,
  SheetColumn,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ArtifactTile } from '@/components/app/artifact-card'
import { DockedPanel } from '@/components/app/docked-panel'
import { CountBadge, NeedsDot } from '@/components/app/count-badge'
import { PanelExpandButton } from '@/components/app/panel-expand'
import { PanelTabsHeader } from '@/components/app/panel-tabs-header'
import { PanelToggle } from '@/components/app/panel-toggle'
import { PersonAvatar } from '@/components/app/person'
import { ProjectMark } from '@/components/app/project-mark'
import { DecisionCard } from '@/components/decisions/decision-card'
import { MarkIcon, StatusIcon } from '@/components/app/status-badge'
import { SourceLogo } from '@/components/app/source-logo'
import { ToolLogo } from '@/components/app/tool-logo'
import { Illo } from '@/components/brand/illo/pieces'
import { clockLabel, dayLabel } from '@/lib/format'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useStatusOf, useTasks } from '@/lib/work'
import { ME, PEOPLE, type Decision, type Evidence } from '@/lib/workspace'
import { decisionsOf } from './card-model'
import { chatFor, useChats } from './chats-model'
import { whenOf } from './caught-model'
import { ContentBar } from './content-bar'
import { setDone, useDone, type DoneSort, type DoneTab } from './decided-state'
import { SURE_LABEL } from './duet'
import { PIGMENT_HEX, useDuetFace } from './duet-face'
import { first } from './duet-state'
import {
  DONE_SORTS,
  TOUCHES,
  groupDone,
  talkedAbout,
  useDoneForYou,
  useRepliedForYou,
  type Done,
  type DoneGroup,
  type Touch
} from './done-model'
import { useMarkSeen, useNewCount } from './duet-seen'
import { pigmentOf } from './hifi-model'
import { Strand } from './duet-reply'
import { threadOf } from './threads'
import { useArtifacts } from './work'

// Done for you (Keller, Nov 23): everything your Duet did for you, docked at the right of your Duet chats like the
// Library, with a tab for each place it answers (chats, artifacts, decisions, AI tools). Each row is the question
// and, under it, your Duet's answer on the painted strand of its replies in a chat, with its face; a chat's row leads
// with the face of whoever asked. Only doubt is flagged, at the far right: nothing when sure, "Fairly sure", "Not sure".
// The row opens where it happened; the trail icon opens Because, everything behind the answer in one drawer. The
// expand button lets it fill the page, one roomy column by day. The sort icon beside it (Keller, Nov 24) regroups the
// list: by day, how sure your Duet was, who asked or the project.

const TABS: { value: DoneTab; label: string }[] = [{ value: 'all', label: 'All' }, ...TOUCHES]
const ofTab = (items: Done[], tab: DoneTab) =>
  tab === 'all' ? items : items.filter((x) => x.touch === tab)

const EMPTY: Record<DoneTab, string> = {
  all: 'Nothing done for you yet.',
  chats: 'Your Duet hasn’t answered anyone in a chat yet.',
  artifacts: 'When your Duet answers a comment in Figma or a doc for you, it shows here.',
  decisions: 'Your Duet hasn’t taken an earlier decision into your work yet.',
  ai: 'When your Duet answers Claude or ChatGPT for you, it shows here.'
}

// The button at the right of the Duet page's top bar.
export function DoneButton() {
  const { open } = useDone()
  const n = useNewCount('done', useDoneForYou())
  return (
    <PanelToggle
      open={open}
      onOpenChange={(open) => setDone({ open })}
      icon={<MessageCircleCheck />}
      label="Done for you"
      badge={n > 0 && <CountBadge n={n} suffix="new" className="-mr-1" />}
    />
  )
}

// How the list is sorted, beside the expand button (Keller, Nov 24: picked the icon of three ways). A dot on the icon
// says it isn't newest first; each sort brings its own headings.
export function DoneSortButton({
  sort,
  onSort
}: {
  sort: DoneSort
  onSort: (sort: DoneSort) => void
}) {
  const label = DONE_SORTS.find((s) => s.value === sort)?.label
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="relative text-muted-foreground"
                  aria-label={`Sort: ${label}`}
                />
              }
            />
          }
        >
          <ArrowUpDown />
          {sort !== 'newest' && (
            <span className="absolute top-1 right-1 size-1.5 rounded-full bg-foreground" />
          )}
        </TooltipTrigger>
        <TooltipContent side="bottom">Sort</TooltipContent>
      </Tooltip>
      {/* Back to the icon only from the keyboard: after a click, focus would ring it and open its tooltip. */}
      <DropdownMenuContent align="end" className="w-44" finalFocus={(type) => type === 'keyboard'}>
        <DropdownMenuLabel className="text-xs text-muted-foreground">Sort by</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort} onValueChange={(v) => onSort(v as DoneSort)}>
          {DONE_SORTS.map((s) => (
            <DropdownMenuRadioItem key={s.value} value={s.value}>
              {s.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// A group's heading: the day, the doubt, the person, or the project with its mark.
function GroupTitle({ g, sort }: { g: DoneGroup; sort: DoneSort }) {
  if (sort !== 'project') return g.title
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <ProjectMark project={g.key} className="size-3.5" />
      <span className="truncate">{g.title}</span>
    </span>
  )
}

// A group: its heading and count over a tray of paper rows, like While you were away on Home (Keller picked the trays
// over Chats' day dividers and the knot table's one tray, Nov 24).
function GroupTray({ g, sort, children }: { g: DoneGroup; sort: DoneSort; children: ReactNode }) {
  return (
    <section aria-label={g.title} className="flex flex-col gap-1.5">
      <h3 className="flex items-center gap-1.5 type-label text-muted-foreground">
        <GroupTitle g={g} sort={sort} />
        <span className="tabular-nums">{g.list.length}</span>
      </h3>
      <ul data-rows className="flex flex-col">
        {children}
      </ul>
    </section>
  )
}

// A row's button fills its paper row in the tray, so the focus ring follows the row's corners. Pointing at it
// underlines the question, as on Home.
const ROW_BUTTON =
  'group/row -mx-4.5 -my-4 flex items-start rounded-[inherit] px-4.5 py-4 text-left outline-none focus-ring'

// What opens when you click a row: the chat, with the decision beside it; the decision, for one taken into your
// work; and Because, for an answer somewhere Whyspace can't open (Slack, Figma).
function useOpenDone() {
  const { openDecision } = useStore()
  return (x: Done) => {
    if (x.chat) void chatFor(x.chat.id, x.who, x.decision?.id)
    else if (x.kind === 'precedent' && x.decision) openDecision(x.decision.id)
    else setDone({ because: x.id })
  }
}

// ---- The panel ---------------------------------------------------------------------------------------------------

export function DonePanel() {
  const { tab, sort } = useDone()
  const items = useDoneForYou()
  const fresh = useMarkSeen('done', items)
  const groups = groupDone(ofTab(items, tab), sort)
  return (
    <DockedPanel id="done" label="Done for you" className="w-(--panel-w)">
      <PanelTabsHeader
        tabs={TABS}
        value={tab}
        onValue={(t) => setDone({ tab: t })}
        onClose={() => setDone({ open: false })}
        closeLabel="Close Done for you"
        actions={
          <>
            <DoneSortButton sort={sort} onSort={(sort) => setDone({ sort })} />
            <PanelExpandButton label="Done for you" onClick={() => setDone({ full: true })} />
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-4 pb-6">
        {groups.length ? (
          <div className="flex flex-col gap-6">
            {groups.map((g) => (
              <GroupTray key={g.key} g={g} sort={sort}>
                {g.list.map((x) => (
                  <DoneRow key={x.id} x={x} fresh={fresh(x)} doubt={sort !== 'doubt'} />
                ))}
              </GroupTray>
            ))}
          </div>
        ) : (
          <DoneEmpty tab={tab} />
        )}
      </div>
      <BecauseSheet items={items} />
    </DockedPanel>
  )
}

function DoneEmpty({ tab }: { tab: DoneTab }) {
  const face = useDuetFace(ME.id)
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <Illo name="meet-duet" duet={PIGMENT_HEX[face.pigment]} className="h-24" />
      <p className="max-w-64 text-sm text-muted-foreground">{EMPTY[tab]}</p>
    </div>
  )
}

// Who asked: their face in a chat (a person asked), otherwise where it happened.
export function DoneLead({ x, className }: { x: Done; className?: string }) {
  if (x.touch === 'chats') return <PersonAvatar id={x.who} className={cn('size-6', className)} />
  return (
    <span
      className={cn(
        'flex size-6 shrink-0 items-center justify-center text-muted-foreground',
        className
      )}
    >
      {x.place === 'work' ? (
        <MarkIcon mark="ringed" className="size-3.5" />
      ) : x.place === 'doc' ? (
        <FileText className="size-4" />
      ) : (
        <ToolLogo tool={x.place} className="size-4" />
      )}
    </span>
  )
}

// Your Duet's answer on the painted strand of its replies in Chats (app/duet-reply.tsx), in the color of the thread
// its decision lives in, with its face (Keller, Nov 23: match the chat's Duet reply).
export function DuetSaid({
  text,
  decision,
  wrap = false
}: {
  text: string
  decision?: Decision
  wrap?: boolean
}) {
  const thread = decision?.part ? threadOf(decision.project, decision.part) : undefined
  return (
    <Strand color={thread ? pigmentOf(thread) : 'var(--border)'} className="w-auto min-w-0">
      <span className="flex min-w-0 items-start gap-2 py-0.5 text-sm">
        <PersonAvatar id={ME.id} agent className="mt-0.5 size-4" />
        <span className={cn('min-w-0', wrap ? 'line-clamp-3' : 'truncate')}>{text}</span>
      </span>
    </Strand>
  )
}

// New since you last looked (app/duet-seen.ts): the painted dot of the app's counts, until you leave.
function NewDot() {
  return <NeedsDot className="size-2.5 shrink-0 self-center" label="New" />
}

// Only doubt shows: nothing when sure.
// `onTray`: on a gray tray, where the tag turns white to stand out.
export function DoubtFlag({ x, onTray = false }: { x: Pick<Done, 'sure'>; onTray?: boolean }) {
  if (x.sure === 'sure') return null
  return x.sure === 'unsure' ? (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        onTray ? 'bg-background' : 'bg-muted'
      )}
    >
      {SURE_LABEL.unsure}
    </span>
  ) : (
    <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">
      {SURE_LABEL.fairly}
    </span>
  )
}
function TrailButton({ x }: { x: Done }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground"
            aria-label="Because: why your Duet said this"
            onClick={(e) => {
              e.stopPropagation()
              setDone({ because: x.id })
            }}
          />
        }
      >
        <Route />
      </TooltipTrigger>
      <TooltipContent side="bottom">Because</TooltipContent>
    </Tooltip>
  )
}

// One row: the question and when on top, the answer under it with the doubt flag at the far right; the trail icon
// sits at the top right, over the row's own button. `doubt`: false when the heading already says how sure.
function DoneRow({ x, fresh, doubt = true }: { x: Done; fresh: boolean; doubt?: boolean }) {
  const open = useOpenDone()
  return (
    <li className="relative flex flex-col">
      <button type="button" onClick={() => open(x)} data-press className={cn(ROW_BUTTON, 'gap-3')}>
        <DoneLead x={x} />
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex items-baseline gap-3 pr-7">
            <span className="min-w-0 flex-1 truncate text-sm group-hover/row:underline">
              {x.question}
            </span>
            {fresh && <NewDot />}
            <span className="shrink-0 type-caption text-muted-foreground">{whenOf(x)}</span>
          </span>
          <span className="flex min-w-0 items-center gap-3">
            <DuetSaid text={x.answer} decision={x.decision} />
            {doubt && (
              <span className="ml-auto flex shrink-0 items-center">
                <DoubtFlag x={x} />
              </span>
            )}
          </span>
        </span>
      </button>
      <span className="absolute top-3.5 right-3">
        <TrailButton x={x} />
      </span>
    </li>
  )
}

// ---- Expanded: fills the page ------------------------------------------------------------------------------------

// The panel's expand button: Done for you takes the Duet page, with the same tabs. Its shrink button puts
// it back at the side, and the X closes it.
export function DoneFull() {
  const { tab, sort } = useDone()
  const items = useDoneForYou()
  const fresh = useMarkSeen('done', items)
  const shown = ofTab(items, tab)
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ContentBar
        crumbs={[]}
        actions={
          <>
            <DoneSortButton sort={sort} onSort={(sort) => setDone({ sort })} />
            <PanelExpandButton
              expanded
              label="Done for you"
              onClick={() => setDone({ full: false })}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label="Close Done for you"
              onClick={() => setDone({ open: false })}
            >
              <X />
            </Button>
          </>
        }
      >
        <button
          type="button"
          className="shrink-0 rounded-md px-1 text-muted-foreground hover:text-foreground"
          onClick={() => setDone({ full: false })}
        >
          Duet
        </button>
        <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate px-1">Done for you</span>
      </ContentBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6 sm:p-10">
          <h1 className="type-title">Done for you</h1>
          <Tabs value={tab} onValueChange={(t) => setDone({ tab: t as DoneTab })}>
            <TabsList variant="line" className="-ml-2">
              {TABS.map((t) => {
                const n = ofTab(items, t.value).length
                return (
                  <TabsTrigger key={t.value} value={t.value}>
                    {t.label}
                    {t.value !== 'all' && n > 0 && (
                      <span className="text-muted-foreground tabular-nums">{n}</span>
                    )}
                  </TabsTrigger>
                )
              })}
            </TabsList>
          </Tabs>
          {shown.length ? (
            <DoneFeed items={shown} fresh={fresh} sort={sort} />
          ) : (
            <DoneEmpty tab={tab} />
          )}
        </div>
      </div>
      <BecauseSheet items={items} />
    </div>
  )
}

// The full view (Keller, Nov 23: not a table, the answers get the room): one roomy column by day, like reading the
// conversations back, or under the headings of the panel's sort, in the same trays. Who asked and when sit small
// above the question; doubt stays flush right.
function DoneFeed({
  items,
  fresh,
  sort = 'newest'
}: {
  items: Done[]
  fresh: (x: Done) => boolean
  sort?: DoneSort
}) {
  const open = useOpenDone()
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {groupDone(items, sort).map((g) => (
        <GroupTray key={g.key} g={g} sort={sort}>
          {g.list.map((x) => (
            <li key={x.id} className="relative flex flex-col">
              <button
                type="button"
                onClick={() => open(x)}
                data-press
                className={cn(ROW_BUTTON, 'gap-3.5')}
              >
                <DoneLead x={x} className="size-8" />
                <span className="flex min-w-0 flex-1 flex-col gap-2.5">
                  <span className="flex flex-col gap-0.5 pr-8">
                    <span className="flex items-center gap-2 type-caption text-muted-foreground">
                      {askerOf(x)} · {whenOf(x)}
                      {fresh(x) && <NewDot />}
                    </span>
                    <span className="text-base group-hover/row:underline">{x.question}</span>
                  </span>
                  <span className="flex items-start gap-3">
                    <DuetSaid text={x.answer} decision={x.decision} wrap />
                    {sort !== 'doubt' && (
                      <span className="ml-auto flex shrink-0 items-center pt-1.5">
                        <DoubtFlag x={x} />
                      </span>
                    )}
                  </span>
                </span>
              </button>
              <span className="absolute top-3 right-3">
                <TrailButton x={x} />
              </span>
            </li>
          ))}
        </GroupTray>
      ))}
    </div>
  )
}

const askerOf = (x: Done) =>
  x.touch === 'chats'
    ? (PEOPLE[x.who]?.name ?? 'Someone')
    : x.place === 'work'
      ? 'Your work'
      : x.place === 'doc'
        ? 'A doc'
        : x.place

// ---- Replied for you: your Duet's answers in your chats here ----------------------------------------------------

// Chats' Replied for you (Keller, Nov 23): every answer your Duet gave for you in a chat in Whyspace, laid out like
// Done for you's full view, one roomy column by day. A row opens the chat at that answer; the trail icon opens
// Because. Only chats here: answers in Slack stay in Done for you.

export function RepliedForYou() {
  const items = useRepliedForYou()
  const fresh = useMarkSeen('replied', items)
  const all = useDoneForYou()
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header
        data-title-bar
        className="flex h-(--content-bar-h) shrink-0 items-center gap-2 border-b pr-1 pl-4 text-sm sm:pl-6"
      >
        <MessageCircleCheck className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate">Replied for you</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6 sm:p-10">
          <h1 className="type-title">Replied for you</h1>
          {items.length ? <DoneFeed items={items} fresh={fresh} /> : <DoneEmpty tab="chats" />}
        </div>
      </div>
      <BecauseSheet items={all} />
    </div>
  )
}

// ---- Because: everything behind an answer ------------------------------------------------------------------------

const EVIDENCE_ICON: Record<Evidence['kind'], typeof Play> = {
  clip: Play,
  research: BookOpen,
  test: FlaskConical,
  chat: MessageSquare,
  feedback: Users,
  meeting: CalendarDays,
  doc: FileText
}
const EVIDENCE_LABEL: Record<Evidence['kind'], string> = {
  clip: 'A clip',
  research: 'Research',
  test: 'A test',
  chat: 'A chat',
  feedback: 'Feedback',
  meeting: 'A meeting',
  doc: 'A doc'
}

// Your Duet's short version, in its own words.
function shortVersion(x: Done, d?: Decision): string {
  if (!d) return 'No decision covers this yet, so I passed it to you.'
  const whose = d.owner === ME.id ? 'your' : `${first(d.owner)}’s`
  const title = `“${d.title.replace(/[.!?]$/, '')}”`
  if (x.kind === 'passed')
    return `You confirmed ${title}, so I passed it on to ${first(x.who)} word for word.`
  if (x.kind === 'precedent')
    return `Your work needed the same call as ${whose} decision ${title}, so I took it in.`
  if (x.sure === 'sure') return `It’s straight from ${whose} decision ${title}.`
  if (x.sure === 'fairly')
    return `${whose === 'your' ? 'Your' : whose} decision ${title} covers a similar case, so I applied it.`
  return `${whose === 'your' ? 'Your' : whose} decision ${title} covers something close, not this exactly. Worth a check.`
}

// One step on the trail: an icon on the thread line, what it was and when, then the thing itself.
function Step({
  icon,
  label,
  last,
  children
}: {
  icon: ReactNode
  label: string
  last?: boolean
  children: ReactNode
}) {
  return (
    <li className="relative flex gap-3 pb-6 last:pb-0">
      {!last && <span aria-hidden className="absolute top-8 bottom-0 left-3.5 w-px bg-border" />}
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-3.5">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
        <span className="type-caption text-muted-foreground">{label}</span>
        {children}
      </span>
    </li>
  )
}

function BecauseSheet({ items }: { items: Done[] }) {
  const { because } = useDone()
  const x = items.find((i) => i.id === because)
  return (
    <Sheet open={!!x} onOpenChange={(o) => !o && setDone({ because: undefined })}>
      <SheetContent remember="because" className="w-full gap-0 overflow-y-auto sm:max-w-md">
        {x && (
          <SheetColumn>
            <Because x={x} />
          </SheetColumn>
        )}
      </SheetContent>
    </Sheet>
  )
}

// `inline`: shown in the page beside the list (the full view) instead of in its drawer.
function Because({ x, inline = false }: { x: Done; inline?: boolean }) {
  const { openDecision } = useStore()
  const statusOf = useStatusOf()
  const chats = useChats()
  const tasks = useTasks()
  const artifacts = useArtifacts(x.project)
  const d = x.decision
  const evidence = d?.evidence ?? []
  const cited = new Set(evidence.map((e) => e.artifact).filter(Boolean))
  const byId = (id?: string) => artifacts.find((a) => a.id === id)
  const carried = d
    ? artifacts
        .filter((a) => !cited.has(a.id) && decisionsOf(a, tasks).some((y) => y.id === d.id))
        .slice(0, 2)
    : []
  const talks = d ? talkedAbout(d, chats) : []
  const close = () => setDone({ because: undefined })
  const status = d ? statusOf(d) : undefined
  const asker = x.touch === 'chats' ? (PEOPLE[x.who]?.name ?? 'Someone') : undefined
  return (
    <>
      {inline ? (
        <h2 className="type-caption text-muted-foreground">Because</h2>
      ) : (
        <SheetHeader className="pr-24">
          <SheetTitle>Because</SheetTitle>
        </SheetHeader>
      )}
      <div className={cn('flex flex-col gap-6', inline ? 'pt-3' : 'px-4 pb-6')}>
        {/* What happened: who asked what, where, and what your Duet said. */}
        <div className="flex flex-col gap-3 rounded-card bg-muted p-4">
          <span className="flex items-start gap-2.5">
            <DoneLead x={x} className="ring-2 ring-background" />
            <span className="flex min-w-0 flex-col">
              <span className="type-caption text-muted-foreground">
                {[asker, x.chat?.kind === 'dm' ? 'Direct message' : x.where, whenOf(x)]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <span className="text-sm">{x.question}</span>
            </span>
          </span>
          <span className="flex items-start gap-2.5">
            <PersonAvatar id={ME.id} agent className="size-6" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="type-caption text-muted-foreground">Your Duet</span>
              <span className="text-sm">{x.answer}</span>
            </span>
            <DoubtFlag x={x} onTray />
          </span>
        </div>

        {/* The short version. */}
        <p className="type-heading">{shortVersion(x, d)}</p>

        {/* How it got here: where the decision came from, the decision, and the work it went into. */}
        {d && (
          <section aria-labelledby="trail" className="flex flex-col gap-3">
            <h3 id="trail" className="type-caption text-muted-foreground">
              How it got here
            </h3>
            <ol className="flex flex-col">
              {evidence.map((e) => {
                const a = byId(e.artifact)
                const Icon = EVIDENCE_ICON[e.kind]
                return (
                  <Step key={e.label} icon={<Icon />} label={EVIDENCE_LABEL[e.kind]}>
                    {a ? (
                      <ArtifactPeek a={a} onOpen={close} />
                    ) : (
                      <span className="flex flex-col gap-0.5 rounded-card-inner bg-muted px-3 py-2.5">
                        <span className="text-sm">{e.label}</span>
                        {e.detail && (
                          <span className="type-caption text-muted-foreground">{e.detail}</span>
                        )}
                      </span>
                    )}
                  </Step>
                )
              })}
              {talks.map(({ chat, msgs }) => (
                <Step
                  key={chat.id}
                  icon={chat.kind === 'group' ? <Users /> : <MessageSquare />}
                  label={`Talked about in ${chat.kind === 'dm' ? `your chat with ${chat.name}` : chat.name} · ${dayLabel(msgs[0].at)}`}
                >
                  <span className="flex flex-col gap-2.5 border-l-2 pl-3">
                    {msgs.map((m) => (
                      <span key={m.id} className="flex items-start gap-2">
                        <PersonAvatar id={m.who} className="size-5" />
                        <span className="flex min-w-0 flex-col">
                          <span className="type-caption text-muted-foreground">
                            {m.who === ME.id ? 'You' : (PEOPLE[m.who]?.name ?? 'Someone')} ·{' '}
                            {clockLabel(m.at)}
                          </span>
                          <span className="line-clamp-3 text-sm">{m.text}</span>
                        </span>
                      </span>
                    ))}
                  </span>
                </Step>
              ))}
              <Step
                icon={status ? <StatusIcon status={status} className="size-3.5" /> : null}
                label={`Decided${d.when ? ` · ${d.when}` : ''}`}
                last={!carried.length}
              >
                <DecisionCard
                  decision={d}
                  status={status}
                  onOpen={() => {
                    close()
                    openDecision(d.id)
                  }}
                />
              </Step>
              {carried.map((a, i) => (
                <Step
                  key={a.id}
                  icon={<SourceLogo source={a.source} />}
                  label="Went into"
                  last={i === carried.length - 1}
                >
                  <ArtifactPeek a={a} onOpen={close} />
                </Step>
              ))}
            </ol>
          </section>
        )}
      </div>
      <Footer inline={inline}>
        {d && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              close()
              openDecision(d.id)
            }}
          >
            Open decision
          </Button>
        )}
        {x.chat && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              close()
              void chatFor(x.chat!.id, x.who, d?.id)
            }}
          >
            Go to the chat
          </Button>
        )}
      </Footer>
    </>
  )
}

function Footer({ inline, children }: { inline: boolean; children: ReactNode }) {
  if (inline) return <div className="flex justify-end gap-2 pt-6">{children}</div>
  return <SheetFooter className="flex-row justify-end gap-2 border-t">{children}</SheetFooter>
}

// An artifact as it looks: its card, which opens its drawer.
function ArtifactPeek({
  a,
  onOpen
}: {
  a: ReturnType<typeof useArtifacts>[number]
  onOpen: () => void
}) {
  return (
    <ArtifactTile
      artifact={a}
      className="w-full max-w-64"
      onOpen={() => {
        onOpen()
        navigate(`/p/${a.project}/artifacts/${a.id}`)
      }}
    />
  )
}

export type { Touch }
