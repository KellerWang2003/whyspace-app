import { Fragment, useState, type ComponentType, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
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
import { Illo } from '@/components/brand/illo/pieces'
import { ArtifactPreview } from '@/components/app/artifact-card'
import { reachOf } from '@/lib/workspace'
import { itemOf, type Item } from './work'
import { openArtifact } from './artifact-open'
import { Where } from './hifi-kit'
import { SIDE_CARD } from './project-side'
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

// Needs you (Keller, Dec 9): one gray sheet under the Needs you title, the items in it in their order. One is open,
// as a white card in its place in the list (an accordion: opening another closes it); the rest are rows with an
// arrow, three of them and then See all. The open one has three parts: its kind and where, the sentence, what it's
// about in an outlined box, and what you decide under it. A possible misalignment is settled by pressing the
// decision you want, in the box. Answering or skipping opens the first one again. Clicking the sentence opens the detail.
const LEAVE_MS = 120
const SHOWN_ROWS = 3
// A decision's linked artifacts show two pictures, then how many more (the decision window lists them all).
const RELATED_SHOWN = 2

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

// What an item is about, in the outlined box: its sides side by side, a decision you can press when pressing it
// settles the item, the meeting's decisions, or what your tools logged.
function Box({ it, pick }: { it: NeedsItem; pick: (i: number) => void }) {
  const { openDecision } = useStore()
  if (it.sessions)
    return (
      <div className="mt-4 rounded-xl border px-4 pb-3">
        <ToolsPreview sessions={it.sessions} />
      </div>
    )
  if (it.meeting)
    return (
      <div className="mt-4 rounded-xl border px-4 pb-3">
        <MeetingPreview card={it.meeting} />
      </div>
    )
  if (!it.sides.length) return null
  return (
    <div className={cn('mt-4 grid gap-3', it.sides.length > 1 && 'sm:grid-cols-2')}>
      {it.sides.map((s, i) => {
        const presses = s.pick !== undefined
        const press = presses
          ? () => pick(s.pick!)
          : s.decision
            ? () => openDecision(s.decision!.id)
            : undefined
        const related = s.decision ? reachOf(s.decision.id) : []
        return (
          <div
            key={i}
            className={cn(
              'relative flex min-w-0 flex-col rounded-2xl bg-needs-side px-4 pt-4 pb-4.5 text-left transition-colors',
              press && 'hover:bg-needs-side-hover has-focus-visible:bg-needs-side-hover'
            )}
          >
            {/* The whole card is the button (Keller, Dec 9: no ring, no button words); what it links sits above it. */}
            {press && (
              <button
                type="button"
                onClick={press}
                aria-label={s.pickLabel ? `${s.pickLabel}: ${s.text}` : s.text}
                className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none focus-ring"
              />
            )}
            <span className="pointer-events-none relative flex min-h-5 items-center gap-2">
              <span className="min-w-0 truncate text-xs text-muted-foreground">{s.label}</span>
              {s.isNew && (
                <span className="shrink-0 rounded-full bg-rose-ink/10 px-2 text-xs leading-5 font-semibold text-rose-ink">
                  New
                </span>
              )}
            </span>
            <span className="pointer-events-none relative mt-1.5 block text-sm font-medium">
              {s.text}
            </span>
            {s.under && (
              <span className="pointer-events-none relative mt-1.5 block text-sm text-muted-foreground">
                {s.under}
              </span>
            )}
            {related.length > 0 && (
              <span className="pointer-events-none relative mt-auto flex flex-wrap gap-2 pt-3.5">
                {related.slice(0, RELATED_SHOWN).map(({ artifact }) => (
                  <Related key={artifact.id} artifact={itemOf(artifact)} />
                ))}
                {related.length > RELATED_SHOWN && s.decision && (
                  <button
                    type="button"
                    onClick={() => openDecision(s.decision!.id)}
                    className="pointer-events-auto flex h-(--needs-related-h) items-center rounded-picture px-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-ring"
                  >
                    +{related.length - RELATED_SHOWN}
                  </button>
                )}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

// An artifact the decision is linked to (decision_artifacts, Keller, Dec 9): its picture, and its name only on hover,
// inside the picture. It opens over the page like every artifact.
function Related({ artifact: a }: { artifact: Item }) {
  return (
    <button
      type="button"
      onClick={() => openArtifact(a.id)}
      aria-label={a.name}
      title={a.name}
      className="group/related pointer-events-auto relative shrink-0 rounded-picture outline-none focus-ring"
    >
      <ArtifactPreview
        artifact={a}
        size="md"
        className="h-(--needs-related-h) w-(--needs-related-w) rounded-picture border"
      />
      <span className="absolute inset-x-px bottom-px translate-y-1 truncate rounded-b-picture border-t bg-card/90 px-2 py-1 text-left text-xs font-medium opacity-0 transition group-hover/related:translate-y-0 group-hover/related:opacity-100 group-focus-visible/related:translate-y-0 group-focus-visible/related:opacity-100">
        {a.name}
      </span>
    </button>
  )
}

const QUIET =
  'h-8 px-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-ring rounded-md'

export function NeedsList({
  queue,
  onOpen
}: {
  queue: NeedsQueue
  onOpen: (item: NeedsItem) => void
}) {
  const { queue: list, skip } = queue
  const [openId, setOpenId] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const it = list.find((x) => x.id === openId) ?? list[0]
  // A clash that's open has been seen, so the overlay doesn't show it again.
  useSeeClash(it?.row)
  const [typing, setTyping] = useState<{ id: string; answer: number } | null>(null)
  const [text, setText] = useState('')
  const [leaving, setLeaving] = useState<string | null>(null)
  // All caught up: the person leaning back, in a dashed row (Keller, Dec 8), so what's under it moves up.
  if (!it)
    return (
      <div className="flex w-full items-center gap-4 rounded-card border border-dashed border-foreground/15 px-5 py-3">
        <Illo name="caught-up" className="h-11 w-auto shrink-0" />
        <p className="text-sm text-muted-foreground">You’re all caught up.</p>
      </div>
    )

  // Three rows show besides the open one, unless See all; the open one always shows.
  const at = list.indexOf(it)
  const shown = all
    ? list
    : list.filter((x, n) => x === it || n < SHOWN_ROWS + (at <= SHOWN_ROWS ? 1 : 0))
  const folds = list.length > SHOWN_ROWS + 1
  const stop = () => {
    setTyping(null)
    setText('')
  }
  // Answering or skipping: the open item fades, then the first one opens.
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
  const pick = (i: number) => {
    const a = it.answers[i]
    if (!a) return
    if (a.input) {
      setTyping({ id: it.id, answer: i })
      setText('')
    } else finish(() => a.run?.())
  }
  // An answer a side carries is answered by pressing that side. Of the rest, the main ones are buttons, and on an
  // item you settle in the box they're quiet words beside Skip. Making a task doesn't wait here.
  const picked = new Set(it.sides.flatMap((s) => (s.pick === undefined ? [] : [s.pick])))
  const rest = it.answers
    .map((a, i) => ({ a, i }))
    .filter(({ a, i }) => !picked.has(i) && a.icon !== 'task')
  // An item whose one answer is written, like an open question, shows its box straight away.
  const inline = !picked.size && rest.length === 1 ? rest[0].a.input : undefined
  const typed = typing?.id === it.id ? it.answers[typing.answer]?.input : undefined
  const writing = typed ?? inline
  const buttons = picked.size ? [] : rest.slice(0, 3)
  const words = picked.size ? rest : []
  const kind = kindOfRow(it.row)
  const alert = kind === 'misalign'

  return (
    <div className={cn(SIDE_CARD, 'flex flex-col p-2')}>
      {shown.map((x, n) => {
        const prev = shown[n - 1]
        if (x === it)
          return (
            <article
              key={x.id}
              aria-label={it.title}
              className={cn(
                'rounded-(--needs-open-radius) bg-card px-6 pt-5 pb-5 shadow-[0_0_0_1px_oklch(0_0_0/0.06)]',
                n > 0 && 'my-1',
                leaving === it.id ? 'hifi-fade-out' : 'hifi-fade'
              )}
            >
              <div className="flex min-h-6 items-center gap-2.5 text-sm">
                {alert ? (
                  // A possible misalignment's label is a rose pill, like New (Keller, Dec 9).
                  <span
                    data-card-kind={kind}
                    className="shrink-0 rounded-full bg-rose-ink/10 px-2.5 text-xs leading-6 font-semibold text-rose-ink"
                  >
                    {CARD_KIND_LABEL[kind]}
                  </span>
                ) : (
                  <>
                    <Lead it={it} />
                    <span
                      data-card-kind={kind}
                      className="shrink-0 font-semibold text-muted-foreground"
                    >
                      {CARD_KIND_LABEL[kind]}
                    </span>
                  </>
                )}
                <span className="ml-auto flex min-w-0 justify-end">
                  <Place it={it} open />
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpen(it)}
                className={cn(
                  'block max-w-2xl text-left type-heading text-balance hover:underline',
                  alert ? 'mt-4' : 'mt-2'
                )}
              >
                {it.title}
              </button>

              <Box it={it} pick={pick} />

              {writing ? (
                <form
                  className="mt-4 flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!text.trim() && !writing.optional) return
                    const value = text
                    finish(() => writing.run(value))
                  }}
                >
                  <Input
                    autoFocus={!!typed}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={writing.placeholder}
                    aria-label={writing.placeholder}
                    className="h-10 min-w-0 flex-1 basis-56"
                  />
                  <Button type="submit" disabled={!text.trim() && !writing.optional}>
                    {writing.save}
                  </Button>
                  {typed ? (
                    <button type="button" className={QUIET} onClick={stop}>
                      Cancel
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={cn(QUIET, 'ml-2')}
                      onClick={() => finish(() => skip(it))}
                    >
                      Skip
                    </button>
                  )}
                </form>
              ) : (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {buttons.map(({ a, i }) => (
                    <Button
                      key={a.label}
                      variant={a.primary ? 'default' : 'outline'}
                      className="h-auto min-h-10 max-w-full py-1.5 text-left whitespace-normal"
                      onClick={() => pick(i)}
                    >
                      {a.label}
                    </Button>
                  ))}
                  <span className="ml-auto flex flex-wrap items-center gap-4">
                    {words.map(({ a, i }) => (
                      <button key={a.label} type="button" className={QUIET} onClick={() => pick(i)}>
                        {a.label}
                      </button>
                    ))}
                    {it.quiet && (
                      <button
                        type="button"
                        className={QUIET}
                        onClick={() => {
                          const quiet = it.quiet
                          finish(() => quiet?.run())
                        }}
                      >
                        {it.quiet.label}
                      </button>
                    )}
                    <button type="button" className={QUIET} onClick={() => finish(() => skip(it))}>
                      Skip
                    </button>
                  </span>
                </div>
              )}
            </article>
          )
        return (
          <Fragment key={x.id}>
            {prev && prev !== it && <div aria-hidden className="mx-5 border-t" />}
            <button
              type="button"
              onClick={() => {
                stop()
                setOpenId(x.id)
              }}
              className={cn(
                'group flex h-14 items-center gap-3 rounded-(--needs-open-radius) px-5 text-left outline-none hover:bg-foreground/[0.03] focus-ring'
              )}
            >
              <span className="flex w-7 shrink-0 justify-center">
                {kindOfRow(x.row) === 'misalign' ? (
                  <span className="size-2 rounded-full bg-rose-ink" />
                ) : (
                  <Lead it={x} />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate">{x.title}</span>
              <span className="hidden max-w-48 shrink-0 text-sm @2xl/page:flex">
                <Place it={x} />
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
            </button>
          </Fragment>
        )
      })}
      {folds && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mx-5 flex h-11 items-center gap-1 border-t pl-10 text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-ring"
        >
          {all ? 'Show less' : `See all ${list.length}`}
          <ChevronDown className={cn('size-3.5 transition-transform', all && 'rotate-180')} />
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
