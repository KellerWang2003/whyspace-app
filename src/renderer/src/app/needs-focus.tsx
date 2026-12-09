import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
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
import { DecisionCard } from '@/components/decisions/decision-card'
import { useStore } from '@/lib/store'
import { ProjectMark } from '@/components/app/project-mark'
import { AI_TOOLS, ToolLogo } from '@/components/app/tool-logo'
import { PaintSurface } from '@/components/brand/paint'
import { cn } from '@/lib/utils'
import {
  CARD_KIND_LABEL,
  kindOfRow,
  useSeeClash,
  type Answer,
  type AnswerIcon,
  type CardKind,
  type NeedsItem,
  type NeedsQueue,
  type Source
} from './needs-model'
import { Where } from './hifi-kit'
import { pigmentOf, threadOfRow } from './hifi-model'
import { ToolsPreview } from './needs-tools'
import { MeetingPreview } from './needs-meetings'
import { meetingPeople } from './granola-model'
import { Illo } from '@/components/brand/illo/pieces'

// Needs you, one at a time: the faces of what's left with the current one ringed, the item's sentence,
// its two sides, and the answers. Skip takes it out of the stack, into the skipped list (Skipped). Clicking the sentence opens the detail.
// Compact is the thread page's side panel: smaller, the sides stacked, the reasons left to the detail.
// How the painted pieces behind sit: their rough edges stay under the card, only a little shows on the right and below.
// They sit on the bottom and follow the card's height only once it has settled, so the motion never waits on a repaint.
// The number is how much shorter than the card each piece is.
const TUCK: Record<'two' | 'one' | 'tilt', [string, number][]> = {
  two: [
    ['left-4 -right-2.5 -bottom-2 rotate-[0.6deg]', 8],
    ['left-8 -right-1 -bottom-4 -rotate-[0.6deg]', 8]
  ],
  one: [['left-4 -right-2.5 -bottom-2.5 rotate-[0.8deg]', 6]],
  tilt: [
    ['left-8 -right-2 -bottom-1.5 rotate-[1.4deg]', 18],
    ['left-8 -right-0.5 -bottom-3 rotate-[0.4deg]', 8]
  ]
}
const LEAVE_MS = { rise: 160, fade: 120, none: 0 } as const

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

// The painted pieces are heavy to draw, so they take their new colors only once the next card has arrived.
function useSettled<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}

export function NeedsFocus({
  queue,
  onOpen,
  compact
}: {
  queue: NeedsQueue
  onOpen: (item: NeedsItem) => void
  compact?: boolean
}) {
  const { queue: list, current: it, skip } = queue
  const { openDecision } = useStore()
  // A clash on top of the stack has been seen, so the overlay doesn't show it again.
  useSeeClash(it?.row)
  const [typing, setTyping] = useState<{ id: string; answer: number } | null>(null)
  const [text, setText] = useState('')
  const hifiLook = true
  // Picked Nov 11: two painted pieces peek out below and on the right, and the next card rises from behind.
  const look = { behind: 'two', motion: 'rise' } as const
  const [leaving, setLeaving] = useState<string | null>(null)
  const [cardH, setCardH] = useState(0)
  const pieceH = useSettled(cardH, 340) || cardH
  const measure = (el: HTMLElement | null) => {
    if (!el) return
    const ro = new ResizeObserver(() => setCardH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }
  const pieceColors = useSettled(
    list
      .slice(1, 3)
      .map((x) => {
        const t = threadOfRow(x.row)
        return t ? pigmentOf(t) : '#d9d9d6'
      })
      .join(' '),
    340
  ).split(' ')
  // All caught up: the person leaning back (High-fi only, Illo draws nothing in the wireframe), in a dashed card. On
  // Today it's one row (Keller, Dec 8), so what's under it, like My tasks, moves up into the space.
  if (!it)
    return hifiLook && !compact ? (
      <div className="flex w-full items-center gap-4 rounded-card border border-dashed border-foreground/15 px-5 py-3">
        <Illo name="caught-up" className="h-11 w-auto shrink-0" />
        <p className="text-sm text-muted-foreground">You’re all caught up.</p>
      </div>
    ) : (
      <div
        className={cn(
          'flex w-full flex-col items-center justify-center gap-3 border border-dashed text-center',
          hifiLook ? 'rounded-card border-foreground/15' : 'rounded-xl',
          compact ? 'min-h-36 p-4' : 'min-h-56 p-6'
        )}
      >
        <Illo name="caught-up" className={compact ? 'h-16' : 'h-28'} />
        <p className={cn('text-foreground', compact ? 'text-sm' : 'type-heading')}>
          You’re all caught up.
        </p>
      </div>
    )

  const writing = typing?.id === it.id ? it.answers[typing.answer]?.input : undefined
  const stop = () => {
    setTyping(null)
    setText('')
  }
  const size = compact ? 'xs' : 'sm'
  // High-fi: the queue is a stack of cards, the next ones painted pieces tucked behind, each in its thread's pigment.
  const hifi = hifiLook && !compact
  const thread = threadOfRow(it.row)
  const behind = list.slice(1, 3)
  // Finishing or skipping a card: it lifts away first, then the next one comes up from behind.
  const finish = (done: () => void) => {
    const ms = hifi ? LEAVE_MS[look.motion] : 0
    if (!ms || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return done()
    setLeaving(it.id)
    setTimeout(() => {
      done()
      setLeaving(null)
    }, ms)
  }

  return (
    <div className={cn('flex flex-col', hifi ? 'gap-5' : 'gap-3')}>
      <div
        className={cn(
          'relative isolate',
          hifi && behind.length > 0 && (behind.length > 1 ? 'mb-4' : 'mb-2')
        )}
      >
        {hifi &&
          pieceH > 0 &&
          behind.map((_, i) => {
            const [place, shorter] = TUCK[look.behind][i] ?? TUCK.two[i]
            return (
              <PaintSurface
                key={i}
                color={pieceColors[i] ?? '#d9d9d6'}
                seed={7 + i * 5}
                level="soft"
                radius={26}
                opacity={i === 0 ? 0.6 : 0.38}
                style={{ height: pieceH - shorter }}
                className={cn(
                  'absolute! will-change-transform',
                  i === 0 ? 'z-[-1]' : 'z-[-2]',
                  place
                )}
              />
            )
          })}
        <article
          ref={hifi ? measure : undefined}
          key={hifi ? it.id : undefined}
          aria-label={it.title}
          className={cn(
            'bg-card',
            // Every card on Today is one height (--needs-card-h), so nothing below the stack moves when the
            // next one comes up; long words are cut short to fit, and the answers sit at the bottom.
            hifi
              ? cn(
                  'flex min-h-(--needs-card-h) flex-col rounded-card px-8 pt-6 pb-8 shadow-[0_0_0_1px_oklch(0_0_0/0.05)]',
                  leaving === it.id ? `hifi-${look.motion}-out` : `hifi-${look.motion}`
                )
              : 'rounded-xl border',
            !hifi && (compact ? 'p-4' : 'px-6 pt-5 pb-6')
          )}
        >
          <CardBand
            kind={kindOfRow(it.row)}
            className={
              compact
                ? '-mx-4 -mt-4 mb-3 rounded-t-[calc(var(--radius-xl)-1px)] px-4 py-1.5'
                : '-mx-8 -mt-6 mb-5 rounded-t-card px-8 py-2.5'
            }
          />
          {/* The project and thread on the left, who raised it on the right; Skip sits at the bottom right, beside the suggestions.
              From your AI tools has neither: each of its decisions shows the tool it came from. */}
          {/* From your meetings: Granola and the meeting on the left, who was there on the right. */}
          {it.meeting && (
            <div
              className={cn(
                'flex items-center gap-x-3 text-muted-foreground',
                hifi ? 'mb-3 min-h-8 text-sm' : 'mb-2 min-h-7 text-xs'
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <ToolLogo tool="Granola" className="size-4 shrink-0" />
                <span className="shrink-0">Granola</span>
                <span aria-hidden>·</span>
                <span className="truncate">{it.source.what}</span>
              </span>
              {!compact && it.meeting.people.length > 0 && (
                <span className="ml-auto shrink-0 truncate">
                  {meetingPeople(it.meeting.people)}
                </span>
              )}
            </div>
          )}
          {!it.sessions && !it.meeting && (
            <div
              className={cn(
                'flex items-center gap-x-3 gap-y-1',
                compact ? 'mb-2' : !hifi && 'flex-wrap',
                hifi ? 'mb-3 min-h-8 text-sm' : 'mb-2 min-h-7 text-xs',
                'text-muted-foreground'
              )}
            >
              {!compact && <Where project={it.row.project} part={thread?.part} />}
              <span className={cn('min-w-0', !compact && 'ml-auto')}>
                <SourceLine source={it.source} small oneLine={hifi} />
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => onOpen(it)}
            className={cn(
              'block text-left hover:underline',
              compact ? 'font-serif text-lg leading-6' : 'type-heading text-balance'
            )}
          >
            <span className={cn(hifi && 'line-clamp-2')}>{it.title}</span>
          </button>

          {it.sessions ? (
            <ToolsPreview sessions={it.sessions} />
          ) : it.meeting ? (
            <MeetingPreview card={it.meeting} />
          ) : (
            <div
              className={cn(
                'grid gap-2.5',
                hifi ? 'mt-5' : 'mt-4',
                !compact && it.sides.length > 1 && 'sm:grid-cols-2'
              )}
            >
              {it.sides.map((s, i) =>
                s.decision ? (
                  <DecisionCard
                    key={i}
                    decision={s.decision}
                    status={s.status}
                    size="sm"
                    clamp={hifi}
                    note={
                      s.under && !compact ? (
                        <span className={cn(hifi && 'line-clamp-2')}>{s.under}</span>
                      ) : undefined
                    }
                    onOpen={() => openDecision(s.decision!.id)}
                  />
                ) : (
                  <div
                    key={i}
                    className={cn(
                      'min-w-0 bg-muted',
                      hifi ? 'rounded-2xl px-4 py-3.5' : 'rounded-lg px-3.5 py-3'
                    )}
                  >
                    <p className={cn('text-xs text-muted-foreground', hifi && 'truncate')}>
                      {s.label}
                    </p>
                    <p className={cn('mt-1 text-sm font-medium', hifi && 'line-clamp-2')}>
                      {s.text}
                    </p>
                    {s.note && !compact && (
                      <p
                        className={cn(
                          'mt-1 text-xs leading-relaxed text-muted-foreground',
                          hifi && 'line-clamp-2'
                        )}
                      >
                        {s.note}
                      </p>
                    )}
                  </div>
                )
              )}
            </div>
          )}

          {/* On Today the answers sit at the card's foot, in the same place on every card. */}
          {hifi && <div className="flex-1" />}
          {writing ? (
            <form
              className="mt-5 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!text.trim() && !writing.optional) return
                const value = text
                finish(() => {
                  writing.run(value)
                  stop()
                })
              }}
            >
              <Input
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={writing.placeholder}
                aria-label={writing.placeholder}
                className={cn('min-w-0 flex-1 basis-56 text-sm', compact ? 'h-7' : 'h-8')}
              />
              <Button type="submit" size={size} disabled={!text.trim() && !writing.optional}>
                {writing.save}
              </Button>
              <Button
                type="button"
                size={size}
                variant="ghost"
                className="text-muted-foreground"
                onClick={stop}
              >
                Cancel
              </Button>
            </form>
          ) : (
            <Suggestions
              answers={it.answers}
              compact={compact}
              note={
                <span className="flex items-center gap-1">
                  {it.quiet && (
                    <Button
                      variant="ghost"
                      size={size}
                      className="text-muted-foreground"
                      onClick={() => {
                        const quiet = it.quiet
                        finish(() => {
                          quiet?.run()
                          stop()
                        })
                      }}
                    >
                      {it.quiet.label}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size={size}
                    className="text-muted-foreground"
                    onClick={() =>
                      finish(() => {
                        skip(it)
                        stop()
                      })
                    }
                  >
                    Skip
                  </Button>
                </span>
              }
              pick={(a, i) =>
                a.input
                  ? (setTyping({ id: it.id, answer: i }), setText(''))
                  : finish(() => a.run?.())
              }
            />
          )}
        </article>
      </div>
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
