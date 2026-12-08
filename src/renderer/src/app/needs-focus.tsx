import { useState, type ComponentType, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  MoreHorizontal,
  Sparkles,
  Copy,
  ExternalLink,
  ListTodo,
  MessageCircle,
  PanelRightOpen,
  PenLine,
  RotateCcw,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PersonAvatar } from '@/components/app/person'
import { useStore } from '@/lib/store'
import { ProjectMark } from '@/components/app/project-mark'
import { AI_TOOLS, ToolLogo } from '@/components/app/tool-logo'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import {
  CARD_KIND_LABEL,
  kindOfRow,
  NEEDS_VERB,
  useSeeClash,
  type Answer,
  type AnswerIcon,
  type CardKind,
  type NeedsItem,
  type NeedsQueue,
  type Source
} from './needs-model'
import { Where } from './hifi-kit'
import { threadOfRow } from './hifi-model'
import { ToolsPreview } from './needs-tools'
import { MeetingPreview } from './needs-meetings'
import { meetingPeople } from './granola-model'

const ICONS: Record<AnswerIcon, ComponentType<{ className?: string }>> = {
  done: Check,
  talk: MessageCircle,
  write: PenLine,
  no: X,
  copy: Copy,
  open: ExternalLink,
  task: ListTodo,
  panel: PanelRightOpen
}

// Where the item comes from: "Your Duet caught this in Claude", "Jordan shared their test".
// Small (the wireframe and beside a thread) wraps instead of cutting the words off. The desktop overlay's card uses it too.
// The label on top of a card that names its kind: rose for a possible misalignment, gray for the rest.
// High-fi: a band across the card's top edge (the parent passes the negative margins that match its padding).
export function CardBand({ kind, className }: { kind: CardKind; className?: string }) {
  const hifi = true
  const alert = kind === 'misalign'
  return (
    <p
      data-card-kind={kind}
      className={cn(
        'text-[11px] leading-4 font-semibold',
        alert ? 'text-rose-ink' : 'text-muted-foreground',
        hifi ? cn('block', alert ? 'bg-rose-ink/9' : 'bg-muted', className) : 'mb-1.5'
      )}
    >
      {CARD_KIND_LABEL[kind]}
    </p>
  )
}

// `oneLine` keeps the small one to a line, cut short, as on Today's cards, which are all one height.
export function SourceLine({
  source,
  small,
  oneLine
}: {
  source: Source
  small?: boolean
  oneLine?: boolean
}) {
  const logo = source.tool && AI_TOOLS.includes(source.tool)
  return (
    <span
      className={cn(
        'flex min-w-0',
        small
          ? cn('gap-1.5 text-xs leading-5', oneLine ? 'items-center' : 'items-start')
          : 'items-center gap-2 text-sm'
      )}
    >
      <PersonAvatar
        id={source.face}
        agent={source.agent}
        className={cn('shrink-0', small ? 'size-5' : 'size-6')}
      />
      <span className={cn('min-w-0', (!small || oneLine) && 'truncate')}>
        <span className="text-foreground">{source.who}</span>
        <span className="text-muted-foreground">
          {' '}
          {source.what}
          {source.tool && (
            <>
              {' '}
              <span className="inline-flex h-lh items-center gap-[3px] whitespace-nowrap align-top">
                {logo && <ToolLogo tool={source.tool} className="size-3" />}
                {source.tool}
              </span>
            </>
          )}
        </span>
      </span>
    </span>
  )
}

// The answers as suggestions, not buttons: what Whyspace thinks you'll want, each one finishing the item.
// Soft chips under a "Suggested" label, the first one tinted; `note` (Skip) sits at the far right of their row.
// The desktop overlay's card uses it too.
export function Suggestions({
  answers,
  compact,
  pick,
  note
}: {
  answers: Answer[]
  compact?: boolean
  pick: (a: Answer, i: number) => void
  note?: ReactNode
}) {
  return (
    <div className={cn('flex flex-col gap-2', compact ? 'mt-4' : 'mt-6')}>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Sparkles className="size-3.5" />
        Suggested
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {answers.map((a, i) => {
          const Icon = ICONS[a.icon ?? 'done']
          return (
            <button
              key={a.label}
              type="button"
              onClick={() => pick(a, i)}
              // A long answer, like a reason saved as it was said, wraps instead of being cut off.
              className={cn(
                'inline-flex max-w-full items-center rounded-[var(--hifi-button-radius,0.5rem)] border text-left transition-colors',
                compact
                  ? 'min-h-7 gap-1.5 px-2.5 py-1 text-xs'
                  : 'min-h-9 gap-2 px-3.5 py-1.5 text-sm',
                a.primary
                  ? 'border-primary/25 bg-primary/[0.07] text-primary hover:bg-primary/[0.12]'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              )}
            >
              <Icon className={cn('shrink-0', compact ? 'size-3.5' : 'size-4')} />
              <span className="min-w-0">{a.label}</span>
            </button>
          )
        })}
        {note && <span className="ml-auto min-w-0 pl-2">{note}</span>}
      </div>
    </div>
  )
}

// Needs you, a short list (Keller, Dec 8, picked B): every item is a row with one verb, like the Projects overview,
// and one is open, answered in place. The top one is open until you open another; answering or skipping it opens the
// next. Skip takes it out of the list, into the skipped list (Skipped). Clicking the sentence opens the detail.
const LEAVE_MS = 120
const SHOWN_ROWS = 4

// Who or what an item comes from, at the start of its row: the tools' logos, Granola, or the person's face.
function Lead({ it, open }: { it: NeedsItem; open?: boolean }) {
  const label = [it.source.who, it.source.what, it.source.tool].filter(Boolean).join(' ')
  if (it.sessions) {
    const tools = [...new Set(it.sessions.map((s) => s.tool))].slice(0, 3)
    return (
      <span title={label} className="flex items-center -space-x-1">
        {tools.map((t) => (
          <ToolLogo key={t} tool={t} className="size-4 rounded-full bg-card ring-2 ring-card" />
        ))}
      </span>
    )
  }
  if (it.meeting)
    return (
      <span title={label}>
        <ToolLogo tool="Granola" className="size-5" />
      </span>
    )
  return (
    <span title={label}>
      <PersonAvatar
        id={it.source.face}
        agent={it.source.agent}
        className={open ? 'size-7' : 'size-5'}
      />
    </span>
  )
}

// Where an item lives: the project, and the thread when it's open. What your tools logged spans projects.
function Place({ it, open }: { it: NeedsItem; open?: boolean }) {
  if (it.sessions) {
    const n = new Set(it.sessions.flatMap((s) => s.decisions.map((d) => d.project))).size
    if (n > 1) return <span className="text-muted-foreground">{n} projects</span>
    const one = it.sessions[0]?.decisions[0]?.project
    return one ? <Where project={one} /> : null
  }
  if (it.meeting)
    return (
      <span className="truncate text-muted-foreground">
        {open && it.meeting.people.length > 0 ? meetingPeople(it.meeting.people) : it.source.what}
      </span>
    )
  return <Where project={it.row.project} part={open ? threadOfRow(it.row)?.part : undefined} />
}

export function NeedsList({
  queue,
  onOpen
}: {
  queue: NeedsQueue
  onOpen: (item: NeedsItem) => void
}) {
  const { queue: list, skip } = queue
  const { openDecision } = useStore()
  const [openId, setOpenId] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const it = list.find((x) => x.id === openId) ?? list[0]
  // A clash that's open has been seen, so the overlay doesn't show it again.
  useSeeClash(it?.row)
  const [typing, setTyping] = useState<{ id: string; answer: number } | null>(null)
  const [text, setText] = useState('')
  const [leaving, setLeaving] = useState<string | null>(null)

  if (!it)
    return (
      <div className="flex h-14 items-center gap-3 rounded-card bg-card px-5 text-sm text-muted-foreground shadow-[0_0_0_1px_oklch(0_0_0/0.05)]">
        <Check className="size-4" />
        You’re all caught up.
      </div>
    )

  const rest = list.filter((x) => x.id !== it.id)
  const shown = all ? rest : rest.slice(0, SHOWN_ROWS)
  const more = rest.length - shown.length
  const writing = typing?.id === it.id ? it.answers[typing.answer]?.input : undefined
  const stop = () => {
    setTyping(null)
    setText('')
  }
  // Answering or skipping: the open item fades, then the next one opens.
  const finish = (done: () => void) => {
    const next = () => {
      done()
      stop()
      setOpenId(null)
      setLeaving(null)
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return next()
    setLeaving(it.id)
    setTimeout(next, LEAVE_MS)
  }
  // Up to three answers show; making a task, what doesn't fit and "Not a clash" wait under ⋯.
  const answers = it.answers.map((a, i) => ({ a, i }))
  const shownAnswers = answers.filter(({ a }) => a.icon !== 'task').slice(0, 3)
  const menu = answers.filter((x) => !shownAnswers.includes(x))
  const pick = (a: Answer, i: number) =>
    a.input ? (setTyping({ id: it.id, answer: i }), setText('')) : finish(() => a.run?.())
  const kind = kindOfRow(it.row)

  return (
    <div className="flex flex-col overflow-hidden rounded-card bg-card shadow-[0_0_0_1px_oklch(0_0_0/0.05)]">
      <article
        key={it.id}
        aria-label={it.title}
        className={cn(
          'flex gap-3 px-5 pt-5 pb-6',
          rest.length > 0 && 'border-b',
          leaving === it.id ? 'hifi-fade-out' : 'hifi-fade'
        )}
      >
        <span className="flex w-7 shrink-0 items-start justify-center pt-0.5">
          <Lead it={it} open />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-h-6 items-center gap-3 text-sm">
            <span
              data-card-kind={kind}
              className={cn(
                'shrink-0 font-semibold',
                kind === 'misalign' ? 'text-rose-ink' : 'text-muted-foreground'
              )}
            >
              {CARD_KIND_LABEL[kind]}
            </span>
            <span className="ml-auto flex min-w-0 justify-end">
              <Place it={it} open />
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpen(it)}
            className="mt-1 block text-left type-heading text-balance hover:underline"
          >
            {it.title}
          </button>

          {it.sessions ? (
            <ToolsPreview sessions={it.sessions} />
          ) : it.meeting ? (
            <MeetingPreview card={it.meeting} />
          ) : (
            it.sides.length > 0 && (
              <div
                className={cn(
                  'mt-5 grid border-t',
                  it.sides.length > 1 && 'sm:grid-cols-2 sm:divide-x'
                )}
              >
                {it.sides.map((s, i) => {
                  const inner = (
                    <>
                      <span className="block truncate text-xs text-muted-foreground">
                        {s.label}
                      </span>
                      <span className="mt-1 line-clamp-2 block text-sm font-medium">{s.text}</span>
                    </>
                  )
                  const place = cn('min-w-0 pt-3.5 text-left', i === 0 ? 'sm:pr-5' : 'sm:pl-5')
                  return s.decision ? (
                    <button
                      key={i}
                      type="button"
                      onClick={() => openDecision(s.decision!.id)}
                      className={cn(place, 'hover:[&>span:last-child]:underline')}
                    >
                      {inner}
                    </button>
                  ) : (
                    <div key={i} className={place}>
                      {inner}
                    </div>
                  )
                })}
              </div>
            )
          )}

          {writing ? (
            <form
              className="mt-5 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!text.trim() && !writing.optional) return
                const value = text
                finish(() => writing.run(value))
              }}
            >
              <Input
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={writing.placeholder}
                aria-label={writing.placeholder}
                className="h-8 min-w-0 flex-1 basis-56 text-sm"
              />
              <Button type="submit" size="sm" disabled={!text.trim() && !writing.optional}>
                {writing.save}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-muted-foreground"
                onClick={stop}
              >
                Cancel
              </Button>
            </form>
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {shownAnswers.map(({ a, i }) => (
                <Button
                  key={a.label}
                  size="sm"
                  variant={a.primary ? 'default' : 'outline'}
                  className="h-auto min-h-8 max-w-full py-1 text-left whitespace-normal"
                  onClick={() => pick(a, i)}
                >
                  {a.label}
                </Button>
              ))}
              {(menu.length > 0 || it.quiet) && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="More answers"
                        className="text-muted-foreground"
                      />
                    }
                  >
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56">
                    {menu.map(({ a, i }) => (
                      <DropdownMenuItem key={a.label} onClick={() => pick(a, i)}>
                        {a.label}
                      </DropdownMenuItem>
                    ))}
                    {it.quiet && (
                      <DropdownMenuItem
                        onClick={() => {
                          const quiet = it.quiet
                          finish(() => quiet?.run())
                        }}
                      >
                        {it.quiet.label}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto text-muted-foreground"
                onClick={() => finish(() => skip(it))}
              >
                Skip
              </Button>
            </div>
          )}
        </div>
      </article>

      {shown.map((x, n) => (
        <button
          key={x.id}
          type="button"
          onClick={() => {
            stop()
            setOpenId(x.id)
          }}
          className={cn(
            'group flex h-13 items-center gap-3 px-5 text-left outline-none hover:bg-muted/50 focus-ring',
            (n < shown.length - 1 || more > 0) && 'border-b'
          )}
        >
          <span className="flex w-7 shrink-0 justify-center">
            <Lead it={x} />
          </span>
          <span className="min-w-0 flex-1 truncate">{x.title}</span>
          <span className="hidden max-w-48 shrink-0 text-sm @2xl/page:flex">
            <Place it={x} />
          </span>
          <span className="flex w-24 shrink-0 justify-end">
            <span className="inline-flex h-8 items-center rounded-[var(--hifi-button-radius,0.5rem)] border bg-card px-3 text-sm group-hover:bg-muted">
              {NEEDS_VERB[kindOfRow(x.row)]}
            </span>
          </span>
        </button>
      ))}
      {more > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="flex h-11 items-center gap-1 pl-15 text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-ring"
        >
          {more} more
          <ChevronDown className="size-3.5" />
        </button>
      )}
    </div>
  )
}

// The cards you skipped: how many, at the top right of Needs you. Clicking opens them as a short list; picking one
// puts it back on top of the stack. They stay skipped until you do (picked Nov 13 over a pile and coming back on their own).
export function Skipped({ queue, compact }: { queue: NeedsQueue; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!queue.skipped.length) return null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(
              'inline-flex items-center gap-1 text-muted-foreground tabular-nums transition-colors hover:text-foreground data-popup-open:text-foreground',
              compact ? 'text-xs' : 'text-sm'
            )}
          >
            {queue.skipped.length} skipped
            <ChevronDown className={compact ? 'size-3' : 'size-3.5'} />
          </button>
        }
      />
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-1.5">
        <ul className="flex flex-col">
          {queue.skipped.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => {
                  queue.putBack(it)
                  setOpen(false)
                }}
                className="group flex w-full items-start gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-sm transition-colors hover:bg-[var(--hifi-fill,var(--muted))] focus-ring"
              >
                {/* From your AI tools spans projects, so it shows the tool it came from first. */}
                {it.sessions ? (
                  <ToolLogo tool={it.sessions[0].tool} className="mt-0.5 size-4 shrink-0" />
                ) : it.meeting ? (
                  <ToolLogo tool="Granola" className="mt-0.5 size-4 shrink-0" />
                ) : (
                  <ProjectMark project={it.row.project} className="mt-0.5 size-4 shrink-0" />
                )}
                <span className="line-clamp-2 min-w-0 flex-1">{it.title}</span>
                <span className="mt-px inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <RotateCcw className="size-3" />
                  Put back
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
