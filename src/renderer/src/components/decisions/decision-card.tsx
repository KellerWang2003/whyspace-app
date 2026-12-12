import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { PersonAvatar } from '@/components/app/person'
import { ProjectMark } from '@/components/app/project-mark'
import { StatusIcon } from '@/components/app/status-badge'
import { stateLabel } from '@/lib/marks'
import { useGoesAgainst } from '@/lib/work'
import { ME, PEOPLE, answeredBy, projectName, type Decision, type Status } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import { ThreadIcon } from '@/app/thread-ui'
import { threadOf } from '@/app/threads'

// One look for every decision, wherever it shows (picked Nov 19): a slip of paper with its top right
// corner folded down, so it reads as a decision at a glance. It says where it lives (project › thread)
// and when, the decision and its why, then its mark and word and who decided it.
// - DecisionCard: the slip, in Needs you, in a chat, in a reply and under the Duet's answer.
// - DecisionMention: a small slip in a sentence, like "Clashes with".
// - DecisionRow: a plain row in a list, with no fold (lists don't need it).
// - SlipPaper: the paper itself, for a decision that isn’t logged yet, like one your Bobbin asks to log.

// Who decided it: whoever logged it and decided it with them, or whoever answered it as an open question.
const decidersOf = (d: Decision): string[] => {
  const answerer = answeredBy(d)
  return answerer ? [answerer] : [...new Set([d.owner, ...(d.deciders ?? [])])]
}
// "You", "Trevor", or "You and Trevor" when they decided it together.
function decidedBy(d: Decision) {
  const names = decidersOf(d).map((id) =>
    id === ME.id ? 'You' : (PEOPLE[id]?.name.split(' ')[0] ?? 'Someone who left')
  )
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    : (names[0] ?? '')
}
const mine = (d: Decision) => decidersOf(d).includes(ME.id)

// The line under a decision that goes against another, until it's settled: "Goes against Keller’s
// “Open on the app screen”". A clash doesn't change its mark.
export function GoesAgainst({ d, className }: { d: Decision; className?: string }) {
  const other = useGoesAgainst()(d)
  if (!other) return null
  return (
    <span className={cn('min-w-0 truncate text-foreground', className)}>
      Goes against {againstWords(other, true)}
    </span>
  )
}

// Whose decision it goes against, and what it says: "Trevor’s “Change the brand color from red to blue”", or "Your
// “…”" for one of yours. `mid`: after "Goes against" in the same sentence, so "your" and "someone’s" start small.
export function againstWords(other: Decision, mid = false): string {
  const first = PEOPLE[other.owner]?.name.split(' ')[0]
  const whose =
    other.owner === ME.id
      ? mid
        ? 'your'
        : 'Your'
      : first
        ? `${first}’s`
        : mid
          ? 'someone’s'
          : 'Someone’s'
  return `${whose} “${other.title}”`
}

// "V2" beside a decision someone changed since it was logged.
export function VersionTag({ d, className }: { d: Decision; className?: string }) {
  if (d.version < 2) return null
  return (
    <span
      className={cn(
        'shrink-0 rounded-md border px-1.5 text-xs leading-5 text-muted-foreground tabular-nums',
        className
      )}
    >
      V{d.version}
    </span>
  )
}
const shortProject = (id: string) => projectName(id).replace(/\s*\(.*\)$/, '')
// "Whiskr › Brand", in words, for a line too small for the icons.
const whereText = (d: Pick<Decision, 'project' | 'part'>) =>
  [shortProject(d.project), d.part ? threadOf(d.project, d.part).name : '']
    .filter(Boolean)
    .join(' › ')

// The project and thread a decision lives in, with their icons.
export function DecisionWhere({
  d,
  className
}: {
  d: Pick<Decision, 'project' | 'part'>
  className?: string
}) {
  const t = d.part ? threadOf(d.project, d.part) : undefined
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <ProjectMark project={d.project} className="size-4 shrink-0" />
      <span className="truncate">{shortProject(d.project)}</span>
      {t && (
        <>
          <ChevronRight className="size-3 shrink-0 opacity-60" aria-hidden />
          <ThreadIcon thread={t} />
          <span className="truncate">{t.name}</span>
        </>
      )}
    </span>
  )
}

// Its mark and word, and who decided it, with their face. Yours says "You", a little darker.
function Who({ d, face = true }: { d: Decision; face?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {face && <PersonAvatar id={decidersOf(d)[0] ?? d.owner} className="size-5 shrink-0" />}
      <span className={cn('truncate', mine(d) && 'font-medium text-foreground')}>
        {decidedBy(d)}
      </span>
    </span>
  )
}

// The folded flap over the cut corner: the corner's underside, with a hairline on all three sides
// so it reads as paper, not a hole. Drawn in a 30 box and scaled to the flap's size.
function Flap({ small }: { small?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 30 30"
      className={cn(
        'pointer-events-none absolute top-0 right-0',
        small ? 'size-(--decision-fold-small)' : 'size-(--decision-fold)'
      )}
    >
      <path
        d="M0.5 0.5 V25 Q0.5 29.5 5 29.5 H29.5 Z"
        className="fill-muted stroke-border"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

// The slip of paper with its top right corner folded down. DecisionCard fills it with a decision.
export function SlipPaper({
  size = 'md',
  className,
  children,
  ...props
}: {
  size?: 'md' | 'sm'
  className?: string
  children: ReactNode
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  const sm = size === 'sm'
  return (
    <div {...props} className={cn('relative min-w-0', className)}>
      <div
        className={cn(
          // The cut and the flap are always the same size, or the edge stops short of the fold.
          'flex flex-col rounded-2xl border bg-paper',
          sm ? 'decision-fold-small p-3.5 pr-8' : 'decision-fold p-4 pr-10'
        )}
      >
        {children}
      </div>
      <Flap small={sm} />
    </div>
  )
}

export function DecisionCard({
  decision: d,
  status,
  top,
  action,
  note,
  onOpen,
  size = 'md',
  clamp,
  className,
  children
}: {
  decision: Decision
  // What it shows as, when that isn't its own status, like a decision about to be decided.
  status?: Status
  // The line on top. By default where it lives and when; a card that already says where passes its own.
  top?: ReactNode
  // A button at the foot's right, like Edit.
  action?: ReactNode
  // A line under the foot, like who is waiting for it.
  note?: ReactNode
  // Clicking the decision opens it.
  onOpen?: () => void
  // Small sits inside another card, like Needs you.
  size?: 'md' | 'sm'
  // Cuts long words short, for cards that are all one height.
  clamp?: boolean
  className?: string
  // Under the why, like a field to add one.
  children?: ReactNode
}) {
  const shown = status ?? d.status
  const sm = size === 'sm'
  const title = <span className={cn('block', clamp && 'line-clamp-2')}>{d.title}</span>
  return (
    <SlipPaper data-decision={d.id} size={size} className={className}>
      <div className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
        {top ?? (
          <>
            <DecisionWhere d={d} />
            {d.when && <span className="ml-auto shrink-0">{d.when}</span>}
          </>
        )}
      </div>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className={cn(
            'mt-2 text-left leading-snug font-medium hover:underline',
            sm ? 'text-sm' : 'text-base'
          )}
        >
          {title}
        </button>
      ) : (
        <p className={cn('mt-2 leading-snug font-medium', sm ? 'text-sm' : 'text-base')}>{title}</p>
      )}
      {d.why && (
        <p
          className={cn(
            'mt-1 text-muted-foreground',
            sm ? 'text-xs leading-relaxed' : 'text-sm',
            clamp && 'line-clamp-2'
          )}
        >
          {d.why}
        </p>
      )}
      {children}
      <div
        className={cn(
          'flex min-h-6 flex-wrap items-center gap-x-2 gap-y-2 text-xs text-muted-foreground',
          sm ? 'mt-2.5' : 'mt-3'
        )}
      >
        <StatusIcon status={shown} className="size-3.5 shrink-0" />
        <span className="font-medium text-foreground">{stateLabel(shown)}</span>
        <span aria-hidden>·</span>
        <Who d={d} face={!sm} />
        <VersionTag d={d} />
        {action && <span className="ml-auto flex shrink-0 items-center gap-2">{action}</span>}
      </div>
      <GoesAgainst d={d} className={cn('block text-xs', sm ? 'mt-1.5' : 'mt-2')} />
      {note && <div className="mt-3 text-xs text-muted-foreground">{note}</div>}
    </SlipPaper>
  )
}

// A decision named in a sentence: its mark and title, and under them where, who and when. `words` show in
// place of the title, in full, like a change to it written in (components/app/rewording.tsx).
export function DecisionMention({
  decision: d,
  status,
  onOpen,
  words,
  className
}: {
  decision: Decision
  status?: Status
  onOpen?: () => void
  words?: ReactNode
  className?: string
}) {
  const shown = status ?? d.status
  const body = (
    <span className="flex min-w-0 flex-col">
      <span
        className={cn(
          'flex min-w-0 gap-1.5 text-sm leading-tight font-medium',
          words ? 'items-start' : 'items-center'
        )}
      >
        {/* Beside the first line when the words run onto more. */}
        <StatusIcon status={shown} className={cn('size-3.5 shrink-0', words && 'mt-0.5')} />
        {words ? (
          <span className="min-w-0">{words}</span>
        ) : (
          <span className="truncate">{d.title}</span>
        )}
      </span>
      <span className="mt-0.5 truncate text-xs text-muted-foreground">
        {[stateLabel(shown), whereText(d), decidedBy(d), d.when].filter(Boolean).join(' · ')}
      </span>
    </span>
  )
  const look =
    'decision-fold-small flex max-w-full rounded-xl border bg-paper py-1.5 pr-7 pl-3 text-left'
  return (
    <span data-decision={d.id} className={cn('relative inline-flex max-w-full min-w-0', className)}>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className={cn(look, 'transition-colors hover:bg-muted/50')}
        >
          {body}
        </button>
      ) : (
        <span className={look}>{body}</span>
      )}
      <Flap small />
    </span>
  )
}

// A decision in a list: plain, no fold. Wide lists show the state, who, where and when in columns;
// narrow ones (stacked) put them on a second line.
export function DecisionRow({
  decision: d,
  status,
  onOpen,
  stacked,
  where = true,
  selected,
  className
}: {
  decision: Decision
  status?: Status
  onOpen?: () => void
  stacked?: boolean
  // A list already grouped by project and thread leaves the where out.
  where?: boolean
  selected?: boolean
  className?: string
}) {
  const shown = status ?? d.status
  const look = cn(
    'flex w-full min-w-0 text-left',
    stacked ? 'items-start gap-2.5 px-2 py-1.5' : 'items-center gap-3 px-3 py-2',
    onOpen && 'rounded-md transition-colors hover:bg-muted/60',
    selected && 'bg-muted',
    className
  )
  const body = stacked ? (
    <>
      <StatusIcon status={shown} className="mt-0.5 size-3.5 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn('text-sm', !selected && 'truncate', selected && 'font-medium')}>
          {d.title}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {[stateLabel(shown), decidedBy(d), where ? whereText(d) : '', d.when]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
    </>
  ) : (
    <>
      <StatusIcon status={shown} className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-sm">{d.title}</span>
      <span className="w-28 shrink-0 text-xs text-muted-foreground">{stateLabel(shown)}</span>
      <span className="w-24 shrink-0 truncate text-xs text-muted-foreground">
        <Who d={d} face={false} />
      </span>
      {where && <DecisionWhere d={d} className="w-44 shrink-0 text-xs text-muted-foreground" />}
      <span className="w-16 shrink-0 text-right text-xs text-muted-foreground">{d.when}</span>
    </>
  )
  return onOpen ? (
    <button type="button" onClick={onOpen} data-decision={d.id} className={look}>
      {body}
    </button>
  ) : (
    <div data-decision={d.id} className={look}>
      {body}
    </div>
  )
}
