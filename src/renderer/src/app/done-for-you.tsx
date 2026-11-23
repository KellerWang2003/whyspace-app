import type { ReactNode } from 'react'
import {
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
import { ArtifactPicture } from '@/components/app/artifact-picture'
import { DockedPanel } from '@/components/app/docked-panel'
import { PanelExpandButton } from '@/components/app/panel-expand'
import { PanelTabsHeader } from '@/components/app/panel-tabs-header'
import { PanelToggle } from '@/components/app/panel-toggle'
import { PersonAvatar } from '@/components/app/person'
import { MarkIcon, StatusIcon } from '@/components/app/status-badge'
import { ToolLogo } from '@/components/app/tool-logo'
import { Illo } from '@/components/brand/illo/pieces'
import { clockLabel, dayLabel } from '@/lib/format'
import { stateLabel } from '@/lib/marks'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useStatusOf, useTasks } from '@/lib/work'
import { ME, PEOPLE, projectName, type Decision, type Evidence } from '@/lib/workspace'
import { decisionsOf } from './card-model'
import { accentOf, SOURCE_ICON } from './artifact-parts'
import { chatFor, useChats } from './chats-model'
import { whenOf } from './caught-model'
import { ContentBar } from './content-bar'
import { setDone, useDone, type DoneTab } from './decided-state'
import { SURE_LABEL } from './duet'
import { PIGMENT_HEX, useDuetFace } from './duet-face'
import { first } from './duet-state'
import {
  TOUCHES,
  talkedAbout,
  useDoneForYou,
  useRepliedForYou,
  type Done,
  type Touch
} from './done-model'
import { pigmentOf } from './hifi-model'
import { ThreadIcon } from './thread-ui'
import { threadOf } from './threads'
import { useArtifacts } from './work'

// Done for you (Keller, Nov 23): everything your Duet did for you, docked at the right of your Duet chats like the
// Library, with a tab for each place it answers (chats, artifacts, decisions, AI tools). Each row is the question
// and, under it, your Duet's answer on a soft slip with its face, like its reply in a chat; a chat's row leads with
// the face of whoever asked. Only doubt is flagged, at the far right: nothing when sure, "Fairly sure", "Not sure".
// The row opens where it happened; the trail icon opens Because, everything behind the answer in one drawer. The
// expand button lets it fill the page as a table.

const TABS: { value: DoneTab; label: string }[] = [{ value: 'all', label: 'All' }, ...TOUCHES]
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const shortName = (project: string) => projectName(project).replace(/\s*\(.*\)$/, '')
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
  return (
    <PanelToggle
      open={open}
      onOpenChange={(open) => setDone({ open })}
      icon={<MessageCircleCheck />}
      label="Done for you"
    />
  )
}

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
  const { tab } = useDone()
  const items = useDoneForYou()
  const shown = ofTab(items, tab)
  const days = [
    { title: 'Today', list: shown.filter((x) => x.day === 'today') },
    { title: 'Yesterday', list: shown.filter((x) => x.day === 'yesterday') },
    { title: 'Earlier', list: shown.filter((x) => x.day === 'earlier') }
  ].filter((d) => d.list.length)
  return (
    <DockedPanel id="done" label="Done for you" className="w-(--panel-w)">
      <PanelTabsHeader
        tabs={TABS}
        value={tab}
        onValue={(t) => setDone({ tab: t })}
        onClose={() => setDone({ open: false })}
        closeLabel="Close Done for you"
        actions={<PanelExpandButton label="Done for you" onClick={() => setDone({ full: true })} />}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        {days.length ? (
          days.map((d) => (
            <section key={d.title} aria-label={d.title} className="flex flex-col">
              <h3 className="pt-6 pb-2 type-caption text-muted-foreground">{d.title}</h3>
              <ul className="flex flex-col gap-1">
                {d.list.map((x) => (
                  <DoneRow key={x.id} x={x} />
                ))}
              </ul>
            </section>
          ))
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

// Your Duet's answer, on the soft slip with its face (Keller, Nov 23, option F).
export function DuetSaid({ text, wrap = false }: { text: string; wrap?: boolean }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-start gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-sm">
      <PersonAvatar id={ME.id} agent className="mt-0.5 size-4" />
      <span className={cn('min-w-0', wrap ? 'line-clamp-2' : 'truncate')}>{text}</span>
    </span>
  )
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
// sits at the top right, over the row's own button.
function DoneRow({ x }: { x: Done }) {
  const open = useOpenDone()
  return (
    <li className="relative flex flex-col">
      <button
        type="button"
        onClick={() => open(x)}
        className="-mx-2 flex items-start gap-3 rounded-card-inner px-2 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <DoneLead x={x} />
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex items-baseline gap-3 pr-7">
            <span className="min-w-0 flex-1 truncate text-sm">{x.question}</span>
            <span className="shrink-0 type-caption text-muted-foreground">{whenOf(x)}</span>
          </span>
          <span className="flex min-w-0 items-center gap-3">
            <DuetSaid text={x.answer} />
            <span className="ml-auto flex shrink-0 items-center">
              <DoubtFlag x={x} />
            </span>
          </span>
        </span>
      </button>
      <span className="absolute top-2.5 -right-1">
        <TrailButton x={x} />
      </span>
    </li>
  )
}

// ---- Expanded: fills the page ------------------------------------------------------------------------------------

// The panel's expand button: Done for you takes the Duet page, with the same tabs. Its shrink button puts
// it back at the side, and the X closes it.
export function DoneFull() {
  const { tab } = useDone()
  const items = useDoneForYou()
  const shown = ofTab(items, tab)
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ContentBar
        crumbs={[]}
        actions={
          <>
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
          {shown.length ? <DoneFeed items={shown} /> : <DoneEmpty tab={tab} />}
        </div>
      </div>
      <BecauseSheet items={items} />
    </div>
  )
}

const byDay = (items: Done[]) =>
  [
    { title: 'Today', list: items.filter((x) => x.day === 'today') },
    { title: 'Yesterday', list: items.filter((x) => x.day === 'yesterday') },
    { title: 'Earlier', list: items.filter((x) => x.day === 'earlier') }
  ].filter((d) => d.list.length)
// The full view (Keller, Nov 23: not a table, the answers get the room): one roomy column by day, like reading the
// conversations back. Who asked and when sit small above the question; doubt stays flush right.
function DoneFeed({ items }: { items: Done[] }) {
  const open = useOpenDone()
  return (
    <div className="flex max-w-3xl flex-col">
      {byDay(items).map((d) => (
        <section key={d.title} className="flex flex-col">
          <h3 className="pt-6 pb-2 type-caption text-muted-foreground">{d.title}</h3>
          <ul className="flex flex-col gap-2">
            {d.list.map((x) => (
              <li key={x.id} className="relative flex flex-col">
                <button
                  type="button"
                  onClick={() => open(x)}
                  className="-mx-3 flex items-start gap-3.5 rounded-card-inner px-3 py-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <DoneLead x={x} className="size-8" />
                  <span className="flex min-w-0 flex-1 flex-col gap-2.5">
                    <span className="flex flex-col gap-0.5 pr-8">
                      <span className="type-caption text-muted-foreground">
                        {askerOf(x)} · {whenOf(x)}
                      </span>
                      <span className="text-base">{x.question}</span>
                    </span>
                    <span className="flex items-start gap-3">
                      <DuetSaid text={x.answer} wrap />
                      <span className="ml-auto flex shrink-0 items-center pt-1.5">
                        <DoubtFlag x={x} />
                      </span>
                    </span>
                  </span>
                </button>
                <span className="absolute top-3 right-0">
                  <TrailButton x={x} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

// The table in the full views (Done for you expanded, and Chats' Replied for you): who asked what, what your Duet
// said, where, when, and any doubt at the far right.
function DoneTable({ items, label = 'Done for you' }: { items: Done[]; label?: string }) {
  const open = useOpenDone()
  return (
    <div role="table" aria-label={label} className="flex flex-col text-sm">
      <div
        role="row"
        className="flex items-center gap-6 border-b pr-8 pb-2 type-caption text-muted-foreground"
      >
        <span role="columnheader" className="min-w-0 flex-1">
          Asked
        </span>
        <span role="columnheader" className="min-w-0 flex-1">
          Your Duet said
        </span>
        <span role="columnheader" className="w-44 shrink-0">
          Where
        </span>
        <span role="columnheader" className="w-24 shrink-0">
          When
        </span>
        <span role="columnheader" className="w-24 shrink-0" aria-label="How sure" />
      </div>
      {items.map((x) => (
        <div key={x.id} role="row" className="relative border-b">
          <button
            type="button"
            onClick={() => open(x)}
            className="flex w-full items-start gap-6 py-3 pr-8 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span role="cell" className="flex min-w-0 flex-1 items-start gap-2.5">
              <DoneLead x={x} />
              <span className="min-w-0">
                <span className="block type-caption text-muted-foreground">{askerOf(x)}</span>
                <span className="block">{x.question}</span>
              </span>
            </span>
            <span role="cell" className="min-w-0 flex-1 pt-4">
              <DuetSaid text={x.answer} wrap />
            </span>
            <span role="cell" className="w-44 shrink-0 truncate pt-5 text-muted-foreground">
              {cap(x.where.replace(/^In /, ''))}
            </span>
            <span role="cell" className="w-24 shrink-0 pt-5 text-muted-foreground">
              {whenOf(x)}
            </span>
            <span role="cell" className="flex w-24 shrink-0 justify-end pt-5">
              <DoubtFlag x={x} />
            </span>
          </button>
          <span className="absolute top-7 right-0">
            <TrailButton x={x} />
          </span>
        </div>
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

// Chats' Replied for you (Keller, Nov 23): every answer your Duet gave for you in a chat in Whyspace, as a table like
// Done for you's full view. A row opens the chat at that answer; the trail icon opens Because. Only chats here:
// answers in Slack stay in Done for you.

export function RepliedForYou() {
  const items = useRepliedForYou()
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
          {items.length ? (
            <DoneTable items={items} label="Replied for you" />
          ) : (
            <DoneEmpty tab="chats" />
          )}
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
  const thread = d?.part ? threadOf(d.project, d.part) : undefined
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
                <button
                  type="button"
                  onClick={() => {
                    close()
                    openDecision(d.id)
                  }}
                  className="flex flex-col gap-1.5 rounded-card-inner bg-background p-3.5 text-left ring-1 ring-foreground/5 outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 items-center gap-1.5 type-caption text-muted-foreground">
                    <span className="shrink-0">{shortName(d.project)}</span>
                    {thread && (
                      <>
                        <span aria-hidden>›</span>
                        <ThreadIcon
                          thread={thread}
                          className="size-3"
                          style={{ color: pigmentOf(thread) }}
                        />
                        <span className="truncate">{thread.name}</span>
                      </>
                    )}
                  </span>
                  <span className="type-heading">{d.title}</span>
                  {d.why && <span className="text-sm text-muted-foreground">{d.why}</span>}
                  {status && (
                    <span className="flex items-center gap-1.5 type-caption text-muted-foreground">
                      <StatusIcon status={status} className="size-3" />
                      {stateLabel(status)} · {d.by ?? PEOPLE[d.owner]?.name ?? 'Someone'}
                    </span>
                  )}
                </button>
              </Step>
              {carried.map((a, i) => (
                <Step
                  key={a.id}
                  icon={(() => {
                    const Icon = SOURCE_ICON[a.source]
                    return <Icon />
                  })()}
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

// An artifact as it looks, with its name and where it lives.
function ArtifactPeek({
  a,
  onOpen
}: {
  a: ReturnType<typeof useArtifacts>[number]
  onOpen: () => void
}) {
  const Icon = SOURCE_ICON[a.source]
  return (
    <button
      type="button"
      onClick={() => {
        onOpen()
        navigate(`/p/${a.project}/artifacts/${a.id}`)
      }}
      className="flex flex-col overflow-hidden rounded-card-inner bg-muted text-left outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="pointer-events-none block h-28 overflow-hidden p-3">
        <ArtifactPicture artifact={a} accent={accentOf(a)} />
      </span>
      <span className="flex flex-col gap-0.5 px-3 py-2.5">
        <span className="truncate text-sm">{a.name}</span>
        <span className="flex items-center gap-1.5 type-caption text-muted-foreground">
          <Icon className="size-3 shrink-0" />
          <span className="truncate">{a.source === 'Whyspace' ? 'Stored here' : a.source}</span>
        </span>
      </span>
    </button>
  )
}

export type { Touch }
