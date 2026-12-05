import type { CSSProperties, ReactNode } from 'react'
import { PersonAvatar } from '@/components/app/person'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import { ME, firstName, type Activity } from '@/lib/workspace'
import { cn } from '@/lib/utils'

// Who's working, drawn the same everywhere (Keller, Dec 5, one card system): a face, a pile of faces on the work,
// and three dots while someone works. No live ring and no tool badge: if someone shows, they're working, and the tool
// they're in is said in words ("In Claude Code").

export const personName = (id: string) => (id === ME.id ? 'You' : firstName(id) || 'Someone')

// One face: their photo or initials. 28 in a row or a card's header, 20 in a pile.
export function Face({
  id,
  size = 'md',
  cut = false,
  className
}: {
  id: string
  size?: 'sm' | 'md'
  // A ring in the surface's color (`--face-cut`, paper unless set), so faces in a pile stay apart.
  cut?: boolean
  className?: string
}) {
  return (
    <PersonAvatar
      id={id}
      className={cn(
        'shrink-0',
        size === 'sm' ? 'size-5' : 'size-7',
        cut && 'ring-2 ring-(--face-cut,var(--color-paper))',
        className
      )}
    />
  )
}

// The faces of whoever is on something now: up to three, or two and +N past three. On hover, who and in which tool.
export function Faces({
  people,
  max = 3,
  style,
  className
}: {
  // One activity per person, newest first.
  people: Activity[]
  max?: number
  style?: CSSProperties
  className?: string
}) {
  const who = [...new Map(people.map((p) => [p.who, p])).values()]
  if (!who.length) return null
  const shown = who.slice(0, who.length > max ? max - 1 : max)
  const rest = who.length - shown.length
  return (
    <HoverCard>
      <HoverCardTrigger
        render={<span />}
        style={style}
        className={cn('pointer-events-auto flex w-fit shrink-0 items-center -space-x-1', className)}
        aria-label={who.map((p) => personName(p.who)).join(', ')}
      >
        {shown.map((p) => (
          <Face key={p.who} id={p.who} size="sm" cut />
        ))}
        {rest > 0 && (
          <span className="relative flex size-5 items-center justify-center rounded-full bg-muted text-[10px] text-muted-foreground tabular-nums ring-2 ring-(--face-cut,var(--color-paper))">
            +{rest}
          </span>
        )}
      </HoverCardTrigger>
      <HoverCardContent>
        {who.map((p) => (
          <PersonLine
            key={p.who}
            id={p.who}
            meta={p.tool ? `In ${p.tool}` : p.doing}
            time={p.since}
          />
        ))}
      </HoverCardContent>
    </HoverCard>
  )
}

// A person as a row: face, name, what they're in, and for how long.
export function PersonLine({
  id,
  meta,
  time,
  trail
}: {
  id: string
  meta?: string
  time?: string
  trail?: ReactNode
}) {
  return (
    <div className="flex min-h-12 min-w-0 items-center gap-3 rounded-menu-item px-2 py-1.5">
      <Face id={id} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{personName(id)}</span>
        {(meta || time) && (
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="min-w-0 truncate">{meta}</span>
            {time && <span className="ml-auto shrink-0 pl-2 tabular-nums">{time}</span>}
          </span>
        )}
      </span>
      {trail}
    </div>
  )
}

// Three dots after the tool someone is in, rising in turn while they work. Still when motion is reduced (globals.css).
export function TypingDots({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center gap-0.5 pl-0.5', className)}>
      <span className="typing-dot size-1 rounded-full bg-muted-foreground" />
      <span className="typing-dot size-1 rounded-full bg-muted-foreground" />
      <span className="typing-dot size-1 rounded-full bg-muted-foreground" />
    </span>
  )
}
