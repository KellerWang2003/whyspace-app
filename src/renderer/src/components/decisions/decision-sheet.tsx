import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FileText,
  FlaskConical,
  Link2,
  MessageSquare,
  MoreHorizontal,
  Play,
  RotateCcw,
  Users
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Sheet,
  SheetColumn,
  SheetContent,
  SheetCornerButton,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { PersonAvatar } from '@/components/app/person'
import { ProjectMark } from '@/components/app/project-mark'
import { StatusIcon } from '@/components/app/status-badge'
import { DecisionMention } from '@/components/decisions/decision-card'
import { Rewording } from '@/components/app/rewording'
import { archivedLine } from '@/app/card-model'
import {
  DECISION_VERSIONS,
  EXCEPTION_ASKS,
  LINKS,
  ME,
  MY_PROJECTS,
  PEOPLE,
  UPDATE_ASKS,
  answeredBy,
  decisionById,
  stillHere,
  useDataVersion,
  type Clash,
  type Decision,
  type DecisionVersion,
  type Evidence
} from '@/lib/workspace'
import {
  archiveNow,
  bringBackVersion,
  decideOpenQuestion,
  restoreNow,
  saveDecisionEdit
} from '@/lib/decision-actions'
import { formatWhen, sentence } from '@/lib/format'
import { stateLabel } from '@/lib/marks'
import { linkTo, navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { useGoesAgainst, useReach } from '@/lib/work'
import { cn } from '@/lib/utils'
import { talkOver } from '@/app/chats-model'
import {
  EXCEPTION_TITLE,
  NOT_A_CLASH,
  NOT_A_CLASH_DONE,
  NOT_RELATED,
  answerTheException,
  answerTheUpdate,
  canTalkOver,
  clashOf,
  updateTitle
} from '@/app/needs-model'
import { pigmentOf } from '@/app/hifi-model'
import { ThreadIcon } from '@/app/thread-ui'
import { threadOf, useThreads } from '@/app/threads'
import { ArtifactRow } from '@/components/app/artifact-card'
import { itemOf, projectNameOf } from '@/app/work'
import { openArtifact } from '@/app/artifact-open'

// The one detailed view of a decision. Every touch point opens it: Today, Home, an artifact,
// the Decisions table and Duet's citations. Anyone in its project can edit it, see every version and
// bring one back, archive it and restore it (Nov 25).
// On the Decisions tab it follows the route (/p/<id>/decisions/<decisionId>) so it can be linked;
// everywhere else it opens over the current page.
export function DecisionSheetHost() {
  // The window shows the decision as it is now: a why you just added, a teammate's change.
  useDataVersion()
  const [first, second, third, fourth] = useRoute()
  const { sheet, openDecision } = useStore()
  // Older links (/decisions/<id>, /projects/decisions/<id>) open over All projects.
  const base =
    first === 'p' && third === 'decisions'
      ? `/p/${second}/decisions`
      : first === 'decisions' && second
        ? '/decisions'
        : first === 'projects' && second === 'decisions'
          ? '/projects/decisions'
          : null
  const routed = base
    ? first === 'p'
      ? fourth
      : first === 'decisions'
        ? second
        : third
    : undefined
  const decision = decisionById(
    routed ?? (sheet?.at === window.location.hash ? sheet.id : undefined)
  )
  // A link to a decision that was deleted: say so and show the list. A project you're not in
  // shows No access instead, so it says nothing about what's inside. An archived one still opens,
  // with Restore.
  const gone = !!routed && !decision && (first !== 'p' || MY_PROJECTS.some((p) => p.id === second))
  useEffect(() => {
    if (!gone || !base) return
    toast('This decision isn’t here anymore', { id: 'decision-gone' })
    navigate(base === '/decisions' || base === '/projects/decisions' ? '/projects' : base)
  }, [gone, base])

  const close = () =>
    routed ? navigate(base === `/p/${second}/decisions` ? base : '/projects') : openDecision(null)
  // Another decision opens in this window, over the same page. Opened from a link to a decision, it moves to the
  // other decision's link instead.
  const other = (d: Decision) =>
    routed ? navigate(`/p/${d.project}/decisions/${d.id}`) : openDecision(d.id)
  const body = decision && (
    <>
      {/* The crumbs are links, so a decision opened from its own link closes as the page changes. */}
      <Crumbs decision={decision} onLeave={() => openDecision(null)} />
      <DecisionBody
        key={decision.id}
        decision={decision}
        startEditing={sheet?.id === decision.id ? sheet.edit : undefined}
        onOther={other}
      />
    </>
  )

  // Opens like a knot: as an overlay until you switch it to a drawer, which it then remembers.
  return (
    <Sheet open={!!decision} onOpenChange={(open) => !open && close()}>
      <SheetContent
        remember="decision"
        defaultLook="overlay"
        initialFocus={false}
        corner={
          decision && !decision.archivedAt && <DecisionMenu decision={decision} onClose={close} />
        }
        className="w-[560px] gap-0 overflow-y-auto sm:max-w-[560px]"
      >
        {body}
      </SheetContent>
    </Sheet>
  )
}

// Copies the decision's link: it opens the web app on this window, for anyone in the project. Where the browser won't
// copy, the toast shows the link to copy by hand.
function copyDecisionLink(d: Decision) {
  const link = linkTo(`/p/${d.project}/decisions/${d.id}`)
  const copied = navigator.clipboard?.writeText(link) ?? Promise.reject(new Error('No clipboard'))
  copied.then(
    () => toast('Link copied'),
    () => toast.error('Copying didn’t work. Copy the link from here.', { description: link })
  )
}

// The window's ⋯, before its look switch and X. An archived decision has none: Restore is in the window.
function DecisionMenu({ decision: d, onClose }: { decision: Decision; onClose: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<SheetCornerButton aria-label="More" />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={() => copyDecisionLink(d)}>
          <Link2 />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            // It leaves every list at once, so the window closes with it. The toast can undo it.
            onClose()
            void archiveNow(d)
          }}
        >
          <Archive />
          Archive
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// Where it lives, like an artifact's top row (components/app/artifact-drawer.tsx): the project, then its thread. Each
// goes there and closes the window. The row ends before the corner's three buttons, and long names are cut short.
function Crumbs({ decision: d, onLeave }: { decision: Decision; onLeave: () => void }) {
  useThreads(d.project)
  const thread = d.part ? threadOf(d.project, d.part) : undefined
  const link =
    'flex min-w-0 items-center gap-1.5 rounded-md px-1 outline-none transition-colors focus-ring'
  return (
    <div className="flex h-(--drawer-bar-h) shrink-0 items-center pr-[calc(var(--drawer-corner-w)+2.25rem)] pl-5">
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
        <a
          href={`#/p/${d.project}/home`}
          onClick={onLeave}
          className={cn(
            link,
            'text-muted-foreground hover:text-foreground',
            thread && 'max-w-1/2 shrink-0'
          )}
        >
          <ProjectMark project={d.project} look="tile" className="size-5 shrink-0" />
          <span className="truncate">{projectNameOf(d.project)}</span>
        </a>
        {thread && (
          <>
            <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <a
              href={`#/p/${d.project}/t/${thread.id}`}
              onClick={onLeave}
              className={cn(link, 'hover:text-muted-foreground')}
            >
              <ThreadIcon thread={thread} style={{ color: pigmentOf(thread) }} />
              <span className="truncate">{thread.name}</span>
            </a>
          </>
        )}
      </nav>
    </div>
  )
}

const EVIDENCE_ICON: Record<Evidence['kind'], typeof Play> = {
  clip: Play,
  research: BookOpen,
  test: FlaskConical,
  chat: MessageSquare,
  feedback: Users,
  meeting: CalendarDays,
  doc: FileText
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5">
      <h3 className="type-label text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

// A small card in a horizontal row: a source behind the why, or an artifact the decision affects.
function Tile({
  icon: Icon,
  label,
  sub,
  strong,
  onClick
}: {
  icon: typeof Play
  label: string
  sub?: string
  strong?: boolean
  onClick?: () => void
}) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      title={label}
      className="flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors enabled:hover:bg-accent/50"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{label}</span>
        {sub && (
          <span
            className={cn(
              'block truncate text-xs',
              strong ? 'font-medium text-foreground' : 'text-muted-foreground'
            )}
          >
            {sub}
          </span>
        )}
      </span>
    </button>
  )
}

// Cards sit side by side and wrap, so nothing hides off to the side.
const Row = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">{children}</div>
)
// Decisions it names (what it goes against, builds on or replaced): each its own folded slip, one a line.
const Mentions = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col items-start gap-2">{children}</div>
)

const nameOf = (id: string): string => PEOPLE[id]?.name.split(' ')[0] ?? 'Someone'
// A reason as the end of a sentence: "Teal reads better." -> "Teal reads better".
const tidy = (why: string): string => why.trim().replace(/[.\s]+$/, '')

// What a decision goes against: the earlier decision, the one sentence of why they clash, and how
// it stands. It's settled here. The person whose decision goes against it takes theirs, keeps their
// own with a reason, or asks them why. The person it goes against can talk it over. Either of the
// two can say it isn't a clash, and everyone else just reads how it stands. Taking theirs archives
// yours, so it can be restored.
// `clash` is the decision's own open clash, unless the Components page hands it a made-up one.
export function ClashBlock({
  decision: d,
  other,
  clash = clashOf(d),
  onOther
}: {
  decision: Decision
  other: Decision
  clash?: Clash
  onOther: (d: Decision) => void
}) {
  const { clashes, settleClash, dismissClash } = useStore()
  const [reason, setReason] = useState('')
  // How you just settled it, while that saves. After that the clash itself says.
  const settled = clashes[d.id]
  const name = nameOf(other.owner)
  const mine = d.owner === ME.id
  const theirs = other.owner === ME.id
  // Both decisions are yours: this one replaces the earlier one, or you keep the earlier one.
  const same = mine && theirs
  const talk = canTalkOver(d, other)
  const kept = settled ? settled.choice === 'mine' : clash?.answer === 'kept_mine'
  const keptWhy = settled ? settled.reason : clash?.answerNote

  const notAClash = clash && (mine || theirs) && (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="text-muted-foreground"
      onClick={() => {
        dismissClash(clash.id)
        toast(NOT_A_CLASH_DONE)
      }}
    >
      {NOT_A_CLASH}
    </Button>
  )
  const takeTheirs = (
    <Button
      type="button"
      size="sm"
      variant={kept ? 'outline' : 'default'}
      onClick={() => {
        settleClash(d.id, 'theirs')
        toast(`Took ${name}’s decision`)
      }}
    >
      Take {name}’s
    </Button>
  )
  const talkIt = (label: string) =>
    talk && (
      <Button
        type="button"
        size="sm"
        variant={mine ? 'ghost' : 'outline'}
        className={cn(mine && 'text-muted-foreground')}
        onClick={() => void talkOver(d, other)}
      >
        {label}
      </Button>
    )

  return (
    <Block title="Goes against">
      <Mentions>
        <DecisionMention decision={other} onOpen={() => onOther(other)} />
      </Mentions>
      {clash?.note && <p className="text-sm leading-relaxed select-text">{clash.note}</p>}
      {other.why && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {theirs ? 'You' : name}: {other.why}
        </p>
      )}
      {settled?.choice === 'theirs' ? (
        <p className="text-sm text-muted-foreground">
          {same
            ? 'You kept the earlier one. This one is archived.'
            : `You took ${name}’s decision. Yours is archived.`}
        </p>
      ) : settled && same ? (
        <p className="text-sm text-muted-foreground">This one replaces the earlier one.</p>
      ) : (
        <>
          {kept && (
            <p className="text-sm text-muted-foreground">
              {mine ? 'You kept yours' : `${nameOf(d.owner)} kept theirs`}
              {keptWhy ? `: ${tidy(keptWhy)}.` : '.'}
              {/* Someone who left the workspace doesn't see it anymore. */}
              {mine && stillHere(other.owner) && ` ${name} sees it until one of you changes it.`}
            </p>
          )}
          {same ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  settleClash(d.id, 'mine')
                  toast('This one replaces the earlier one')
                }}
              >
                Use this one
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  settleClash(d.id, 'theirs')
                  toast('Kept the earlier one')
                }}
              >
                Keep the earlier one
              </Button>
              {notAClash}
            </div>
          ) : mine && kept ? (
            <div className="flex flex-wrap items-center gap-2">
              {takeTheirs}
              {talkIt(`Talk with ${name}`)}
              {notAClash}
            </div>
          ) : mine ? (
            <div className="flex flex-col gap-1">
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  settleClash(d.id, 'mine', reason.trim() ? sentence(reason) : undefined)
                  toast('Kept yours')
                }}
              >
                {takeTheirs}
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Why keep yours?"
                  aria-label="Why keep yours"
                  maxLength={500}
                  className="h-8 w-56 text-sm"
                />
                <Button type="submit" size="sm" variant="outline">
                  Keep mine
                </Button>
              </form>
              {/* The quieter ways out sit under the two answers, in line with them. */}
              <div className="-ml-3 flex flex-wrap items-center">
                {talkIt(clash?.asked ? `Talk with ${name}` : `Ask ${name} why`)}
                {notAClash}
              </div>
            </div>
          ) : (
            theirs &&
            (talk || notAClash) && (
              <div className="flex flex-wrap items-center gap-2">
                {talkIt(
                  clash?.asked ? `Reply to ${nameOf(d.owner)}` : `Talk with ${nameOf(d.owner)}`
                )}
                {notAClash}
              </div>
            )
          )}
        </>
      )}
    </Block>
  )
}

// The title reads as words you can change: a quiet gray behind them, and the text cursor.
const EDITABLE =
  '-mx-2 -my-1 cursor-text rounded-md px-2 py-1 outline-none transition-colors hover:bg-muted/50 focus-ring'

// What makes the title open its form on a click, or on Enter from the keyboard. Dragging over it to copy some still only
// selects it.
const opensForm = (onEdit: () => void) => ({
  tabIndex: 0,
  'aria-description': 'Press Enter to edit',
  onClick: () => {
    if (window.getSelection()?.isCollapsed ?? true) onEdit()
  },
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    onEdit()
  }
})

function DecisionBody({
  decision: d,
  startEditing,
  onOther
}: {
  decision: Decision
  // Opens with what it says ready to change, in the title or the reason.
  startEditing?: 'title' | 'why'
  onOther: (d: Decision) => void
}) {
  const { replies: added, addReply } = useStore()
  const goesAgainst = useGoesAgainst()
  const clashWith = goesAgainst(d)
  // "Update Ana's decision?" waits on you, the one who made this decision.
  const updateOf = d.updateId && d.owner === ME.id ? decisionById(d.updates) : undefined
  // "Add this exception to your rule?" waits on you too, when this is yours and makes an exception to
  // a rule of yours.
  const ruleOf = d.exceptionId && d.owner === ME.id ? decisionById(d.exceptionTo) : undefined
  const reach = useReach(d.id)
  const archived = !!d.archivedAt
  const open = d.status === 'open'
  // Reading it, or changing its title (from a click on it). The reason is always a field.
  const [mode, setMode] = useState<'read' | 'edit'>(
    startEditing && !archived && (startEditing === 'title' || open) ? 'edit' : 'read'
  )
  const [reply, setReply] = useState('')
  const replies = [...(d.replies ?? []), ...(added[d.id] ?? [])]
  const versions = DECISION_VERSIONS[d.id] ?? []
  // What it builds on, and what it replaced.
  const replaced = decisionById(d.replaces)
  const buildsOn = LINKS.flatMap(([a, b]) => (b === d.id ? [decisionById(a)] : [])).filter(
    (x): x is Decision => !!x
  )
  const editable = mode === 'read' && !archived
  // Leaving a form puts focus back on the title, so it stays in this window.
  const title = useRef<HTMLHeadingElement>(null)
  const formWasOpen = useRef(mode !== 'read')
  useEffect(() => {
    if (mode !== 'read') formWasOpen.current = true
    else if (formWasOpen.current) {
      formWasOpen.current = false
      title.current?.focus()
    }
  }, [mode])

  return (
    <SheetColumn className="relative flex min-w-0 flex-col gap-8 px-8 pt-4 pb-8">
      <header className="flex flex-col gap-4">
        {mode === 'edit' ? (
          <>
            <SheetTitle className="sr-only">{d.title}</SheetTitle>
            <TitleForm decision={d} onDone={() => setMode('read')} />
          </>
        ) : (
          <SheetTitle
            ref={title}
            className={cn('type-title select-text', editable && EDITABLE)}
            {...(editable && opensForm(() => setMode('edit')))}
          >
            {d.title}
          </SheetTitle>
        )}
        <Properties decision={d} />
        {mode === 'read' && archived && (
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="outline" onClick={() => void restoreNow(d)}>
              <ArchiveRestore />
              Restore
            </Button>
            <span className="text-xs text-muted-foreground">{archivedLine(d)}</span>
          </div>
        )}
      </header>

      {/* An open question is answered right here. It stays while the question's words are changed, so a typed answer does. */}
      {open && !archived && (
        <Block title="Answer">
          <AnswerField decision={d} onDone={() => title.current?.focus()} />
        </Block>
      )}

      {/* The reason is optional. An archived decision, or an open question, only reads it, and has no section without one. */}
      {open || archived ? (
        d.why && (
          <Block title="Reason">
            <p className="leading-relaxed select-text">{d.why}</p>
          </Block>
        )
      ) : (
        <Block title="Reason">
          <ReasonField decision={d} autoFocus={startEditing === 'why'} />
        </Block>
      )}

      {updateOf && d.updateId && !archived && (
        <UpdateBlock askId={d.updateId} other={updateOf} onOther={onOther} />
      )}

      {ruleOf && d.exceptionId && !archived && (
        <ExceptionBlock askId={d.exceptionId} decision={d} rule={ruleOf} onOther={onOther} />
      )}

      {clashWith && <ClashBlock decision={d} other={clashWith} onOther={onOther} />}

      {(versions.length > 1 || versions[0]?.wasGuess) && (
        <History decision={d} versions={versions} canBringBack={mode === 'read' && !archived} />
      )}

      {!!d.evidence?.length && (
        <Block title="Behind it">
          <Row>
            {d.evidence.map((e) => (
              <Tile
                key={e.label}
                icon={EVIDENCE_ICON[e.kind]}
                label={e.label}
                sub={e.detail}
                onClick={e.artifact ? () => openArtifact(e.artifact!) : undefined}
              />
            ))}
          </Row>
        </Block>
      )}

      {buildsOn.length > 0 && (
        <Block title="Builds on">
          <Mentions>
            {buildsOn.map((p) => (
              <DecisionMention key={p.id} decision={p} onOpen={() => onOther(p)} />
            ))}
          </Mentions>
        </Block>
      )}

      {replaced && (
        <Block title="Replaced">
          <Mentions>
            <DecisionMention decision={replaced} onOpen={() => onOther(replaced)} />
          </Mentions>
        </Block>
      )}

      {reach.length > 0 && (
        <Block title="Artifacts">
          <ul className="flex flex-col gap-2">
            {[...reach]
              .sort((a, b) => Number(b.needsUpdate) - Number(a.needsUpdate))
              .map(({ artifact: a }) => (
                <li key={a.id}>
                  <ArtifactRow artifact={itemOf(a)} onOpen={() => openArtifact(a.id)} />
                </li>
              ))}
          </ul>
        </Block>
      )}

      <Block title={`Replies${replies.length ? ` · ${replies.length}` : ''}`}>
        {replies.map((r, i) => (
          <div key={i} className="flex gap-2.5 text-sm">
            <PersonAvatar id={r.who} className="mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs">
                <span className="font-medium">{PEOPLE[r.who]?.name}</span>{' '}
                <span className="text-muted-foreground">{r.when}</span>
              </div>
              <p className="leading-relaxed select-text">{r.text}</p>
            </div>
          </div>
        ))}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!reply.trim()) return
            addReply(d.id, { who: ME.id, text: reply.trim(), when: 'Just now' })
            setReply('')
            toast('Reply sent')
          }}
        >
          <Input
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Reply…"
            className="h-8"
          />
          <Button type="submit" size="sm" variant="outline" disabled={!reply.trim()}>
            Reply
          </Button>
        </form>
      </Block>
    </SheetColumn>
  )
}

// "Maya", "Maya and Keller" or "Maya, Jordan and Keller".
const namesOf = (ids: string[]): string => {
  const names = ids.map(nameOf)
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    : (names[0] ?? '')
}

// What's true of it, under its title: its mark and word, then who decided it and when, with their faces. An open
// question says who asked it, and an answered one who answered it and who asked. Where it lives is in the crumbs.
function Properties({ decision: d }: { decision: Decision }) {
  const open = d.status === 'open'
  const answerer = answeredBy(d)
  const faces = open
    ? [d.owner]
    : answerer
      ? [answerer]
      : [...new Set([d.owner, ...(d.deciders ?? [])])]
  const label = open ? 'Asked by' : 'Decided by'
  // Spelled out here, where its Answer is the next thing to fill in. Lists say "Open".
  const state = open ? 'Open question' : stateLabel(d.status)
  const said = [
    namesOf(faces),
    open ? (d.due ? `due ${d.due}` : '') : d.when,
    answerer ? `asked by ${nameOf(d.owner)}` : ''
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <>
      <SheetDescription className="sr-only">
        {state}. {label} {said}
      </SheetDescription>
      <dl className="grid grid-cols-[112px_minmax(0,1fr)] items-start text-sm">
        <Property label="Status">
          <StatusIcon status={d.status} className="size-3.5 shrink-0" />
          {state}
        </Property>
        <Property label={label}>
          <span className="flex shrink-0 items-center gap-1">
            {faces.map((id) => (
              <PersonAvatar key={id} id={id} className="size-5" />
            ))}
          </span>
          <span className="min-w-0">{said}</span>
        </Property>
      </dl>
    </>
  )
}

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="flex min-h-8 items-center type-caption text-muted-foreground">{label}</dt>
      <dd className="flex min-h-8 min-w-0 items-center gap-2">{children}</dd>
    </>
  )
}

// Says someone saved other words while you wrote yours, so saving is a choice and not a surprise.
function ChangedNote({ decision: d, now }: { decision: Decision; now: string }) {
  const newest = DECISION_VERSIONS[d.id]?.[0]
  return (
    <p className="rounded-lg bg-muted px-3 py-2 text-sm">
      {newest?.by && newest.by !== ME.id ? nameOf(newest.by) : 'Someone'} just{' '}
      {now ? `changed it to “${now}”` : 'removed it'}. Save to use yours instead, or cancel to keep
      theirs.
    </p>
  )
}

// The title and the reason save on their own, but a decision's version counts both. So when a save is turned away because
// someone changed only the other one, it goes again from their version. Words of yours they changed too are left for
// ChangedNote to say.
async function saveWords(d: Decision, words: { title: string } | { why: string }) {
  const from = (now: Decision) =>
    saveDecisionEdit(
      now,
      'title' in words ? words.title : now.title,
      'why' in words ? words.why : (now.why ?? '')
    )
  const saved = await from(d)
  const now = saved === 'stale' ? decisionById(d.id) : undefined
  if (!now || now.version === d.version || now.archivedAt) return saved
  const untouched = 'title' in words ? now.title === d.title : (now.why ?? '') === (d.why ?? '')
  return untouched ? from(now) : saved
}

// Changing the title, in its place. If someone saves another one while you write, it says what they changed it to, and
// saving uses yours instead.
function TitleForm({ decision: d, onDone }: { decision: Decision; onDone: () => void }) {
  const open = d.status === 'open'
  const [title, setTitle] = useState(d.title)
  const [saving, setSaving] = useState(false)
  // The title you started from. Another one means someone changed it while you wrote.
  const [from] = useState(d.title)
  const changedSince = !saving && d.title !== from
  const same = title.trim() === d.title

  const save = async () => {
    if (!title.trim() || saving) return
    if (same) return onDone()
    setSaving(true)
    const saved = await saveWords(d, { title })
    setSaving(false)
    if (saved === 'saved') onDone()
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      onKeyDown={(e) => {
        // Escape leaves the edit, not the window.
        if (e.key === 'Escape') {
          e.stopPropagation()
          onDone()
        }
      }}
    >
      {changedSince && <ChangedNote decision={d} now={d.title} />}
      <Textarea
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void save()
          }
        }}
        rows={1}
        maxLength={200}
        aria-label={open ? 'Question' : 'Decision'}
        placeholder={open ? 'What needs deciding?' : 'What was decided?'}
        className="-mx-3 min-h-0 resize-none type-title md:type-title"
      />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={!title.trim() || saving}>
          Save
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          onClick={onDone}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}

// The answer and the reason are written in the same box: two lines tall, and taller as you write.
const WORDS_BOX = 'min-h-18 resize-none text-base leading-relaxed md:text-base'

// Answering an open question, in place: your answer becomes the decision. Its reason, Save and Cancel show once you
// start, and the reason is optional.
function AnswerField({ decision: d, onDone }: { decision: Decision; onDone: () => void }) {
  const [answer, setAnswer] = useState('')
  const [why, setWhy] = useState('')
  const [saving, setSaving] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const started = !!answer.trim() || !!why.trim()
  const clear = () => {
    setAnswer('')
    setWhy('')
  }
  const save = async () => {
    if (!answer.trim() || saving) return
    setSaving(true)
    const saved = await decideOpenQuestion(d, answer, why)
    setSaving(false)
    if (saved) onDone()
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      onKeyDown={(e) => {
        // Escape leaves the answer, not the window.
        if (e.key === 'Escape') {
          e.stopPropagation()
          clear()
          if (e.target instanceof HTMLElement) e.target.blur()
        }
      }}
    >
      <Textarea
        ref={field}
        value={answer}
        onChange={(e) => setAnswer(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => {
          // The answer becomes the decision's title, which is one line: Enter saves it.
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void save()
          }
        }}
        placeholder="What did you decide?"
        aria-label="What did you decide"
        maxLength={200}
        className={WORDS_BOX}
      />
      {started && (
        <>
          <Textarea
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                void save()
              }
            }}
            maxLength={2000}
            aria-label="Reason (optional)"
            placeholder="Add a reason (optional)"
            className={WORDS_BOX}
          />
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={!answer.trim() || saving}>
              Save decision
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => {
                clear()
                field.current?.focus()
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
    </form>
  )
}

// This decision may take the place of a teammate's: theirs is the version it would follow. Update it
// makes this their next version and tells them; Keep both leaves two decisions that go against each
// other; Not related says the two aren't about the same thing.
export function UpdateBlock({
  askId,
  other,
  onOther,
  note = UPDATE_ASKS.find((a) => a.id === askId)?.note
}: {
  askId: string
  other: Decision
  onOther: (d: Decision) => void
  // What changes, in one sentence. The Components screen sends its own.
  note?: string
}) {
  return (
    <Block title={updateTitle(other)}>
      <Mentions>
        <DecisionMention decision={other} onOpen={() => onOther(other)} />
      </Mentions>
      {note && <p className="text-sm leading-relaxed select-text">{note}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => answerTheUpdate(askId, 'update_it', other)}>
          Update it
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => answerTheUpdate(askId, 'keep_both', other)}
        >
          Keep both
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          onClick={() => answerTheUpdate(askId, 'not_related', other)}
        >
          {NOT_RELATED}
        </Button>
      </div>
    </Block>
  )
}

// This decision makes an exception to a rule of yours. Add it writes the exception into the rule, as
// the rule's next version, so the rest of the rule still stands; Keep both leaves the two as they are.
export function ExceptionBlock({
  askId,
  decision,
  rule,
  onOther,
  together = EXCEPTION_ASKS.find((a) => a.id === askId)?.together
}: {
  askId: string
  decision: Decision
  rule: Decision
  onOther: (d: Decision) => void
  // The rule with the exception written in. The Components screen sends its own.
  together?: string
}) {
  return (
    <Block title={EXCEPTION_TITLE}>
      {/* Your rule with the exception highlighted in it (Keller, Dec 12), as Add it saves it. */}
      <Mentions>
        <DecisionMention
          decision={rule}
          onOpen={() => onOther(rule)}
          words={together ? <Rewording was={rule.title} now={together} highlight /> : undefined}
        />
      </Mentions>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => answerTheException(askId, 'add_it', decision)}
        >
          Add it
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => answerTheException(askId, 'keep_both')}
        >
          Keep both
        </Button>
      </div>
    </Block>
  )
}

// Who saved a version and how, for its line in History: "Maya, through Claude", "Decided by Maya",
// "Maya brought back V1", or "Maya changed the reason" when the words on top stayed the same.
function versionLine(v: DecisionVersion, before?: DecisionVersion): string {
  const who = (start: boolean) =>
    v.by === ME.id ? (start ? 'You' : 'you') : v.by ? nameOf(v.by) : start ? 'Someone' : 'someone'
  const through = v.tool ? `, through ${v.tool}` : ''
  const whyOnly =
    v.kind === 'edited' &&
    !!before &&
    before.title === v.title &&
    (before.why ?? '') !== (v.why ?? '')
  const what =
    v.kind === 'decided'
      ? `Decided by ${who(false)}${through}`
      : v.kind === 'restored'
        ? `${who(true)}${through} brought back V${v.restoredFrom}`
        : v.open && v.kind === 'logged'
          ? `Asked by ${who(false)}${through}`
          : whyOnly
            ? `${who(true)}${through} changed the reason`
            : `${who(true)}${through}`
  return [what, formatWhen(v.at), v.wasGuess ? 'logged as a guess' : ''].filter(Boolean).join(' · ')
}

// Every version of what it says, newest first. An older one opens to show its why, and can come back
// as the newest version. Its own words now have nothing to bring back, and neither does the open
// question a decided decision started as.
function History({
  decision: d,
  versions,
  canBringBack
}: {
  decision: Decision
  versions: DecisionVersion[]
  canBringBack: boolean
}) {
  const [shown, setShown] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  return (
    <Block title="History">
      <ol className="-mt-1 flex flex-col">
        {versions.map((v, i) => {
          const current = i === 0
          const same = v.title === d.title && (v.why ?? '') === (d.why ?? '')
          const expanded = !current && shown === v.number
          const head = (
            <>
              <span className="w-6 shrink-0 pt-px text-xs text-muted-foreground tabular-nums">
                V{v.number}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn('text-sm', !current && 'text-muted-foreground')}>
                  {v.title}
                </span>
                <span className="text-xs text-muted-foreground">
                  {versionLine(v, versions[i + 1])}
                </span>
              </span>
            </>
          )
          return (
            <li key={v.number} className="flex flex-col border-b last:border-b-0">
              {current ? (
                <div className="flex gap-3 py-2.5">{head}</div>
              ) : (
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setShown(expanded ? null : v.number)}
                  className="-mx-2 flex gap-3 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-muted/50"
                >
                  {head}
                  <ChevronDown
                    className={cn(
                      'mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform',
                      expanded && 'rotate-180'
                    )}
                  />
                </button>
              )}
              {expanded && (
                <div className="flex flex-col items-start gap-2.5 pb-3 pl-9">
                  {v.why && <p className="text-sm leading-relaxed select-text">{v.why}</p>}
                  {same ? (
                    <p className="text-xs text-muted-foreground">It says this now.</p>
                  ) : v.open && d.status !== 'open' ? (
                    <p className="text-xs text-muted-foreground">
                      The question before it was decided.
                    </p>
                  ) : (
                    canBringBack && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={saving}
                        onClick={() => {
                          setSaving(true)
                          void bringBackVersion(d, v).then((r) => {
                            setSaving(false)
                            if (r === 'saved') setShown(null)
                          })
                        }}
                      >
                        <RotateCcw />
                        Bring back V{v.number}
                      </Button>
                    )
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </Block>
  )
}

// The reason, always a field so it reads as something you can change: what it says now, or "Add a reason" when there's
// none. It saves by itself when you leave it or close the window (Keller, Dec 12), and Escape puts the words back.
// Emptying it removes the reason, and History can bring it back. The one time it waits for you is when someone saved
// another reason while you wrote: it says so, with Save and Cancel.
function ReasonField({ decision: d, autoFocus }: { decision: Decision; autoFocus?: boolean }) {
  const now = d.why ?? ''
  // What you typed, and the reason it started from. Nothing typed: the field follows the decision.
  const [draft, setDraft] = useState<{ text: string; from: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const here = useRef(true)
  const text = draft?.text ?? now
  const changed = text.trim() !== now.trim()
  const conflict = !!draft && changed && !saving && now !== draft.from
  const save = async () => {
    if (!changed || saving) return
    setSaving(true)
    const saved = await saveWords(d, { why: text })
    setSaving(false)
    if (saved === 'saved') setDraft(null)
    // The window closed before it could say so here.
    else if (saved === 'stale' && !here.current)
      toast.error('Someone else changed the reason, so yours didn’t save.', { description: text })
  }
  // Closing the window while you're still in the field saves it too.
  const leave = useRef(() => {})
  useEffect(() => {
    leave.current = () => {
      if (!conflict) void save()
    }
  })
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      leave.current()
    }
  }, [])
  return (
    <div className="flex flex-col gap-2">
      {conflict && <ChangedNote decision={d} now={now} />}
      <Textarea
        autoFocus={autoFocus}
        value={text}
        readOnly={saving}
        onChange={(e) => setDraft({ text: e.target.value, from: draft?.from ?? now })}
        onBlur={(e) => {
          // Going to another app and back isn't leaving the field.
          if (document.activeElement === e.currentTarget || conflict || saving) return
          if (changed) void save()
          else setDraft(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            void save()
          }
          // Escape leaves the field as it was, not the window. The words are back before it's left, so nothing saves.
          if (e.key === 'Escape') {
            e.stopPropagation()
            const field = e.currentTarget
            if (!saving) flushSync(() => setDraft(null))
            field.blur()
          }
        }}
        maxLength={2000}
        aria-label="Reason"
        placeholder="Add a reason"
        className={WORDS_BOX}
      />
      {conflict && (
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => void save()}>
            Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => setDraft(null)}
          >
            Cancel
          </Button>
        </div>
      )}
    </div>
  )
}
