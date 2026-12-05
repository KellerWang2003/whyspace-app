import type { DragEvent, ReactNode } from 'react'
import { ArrowUpRight, History, Link2, MoreHorizontal, RefreshCcw } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { DocPicture } from '@/components/app/artifact-doc'
import { ArtifactPicture } from '@/components/app/artifact-picture'
import { ArtifactPage } from '@/components/app/artifact-page'
import { PersonAvatar } from '@/components/app/person'
import { SourceLogo, SourceLogos } from '@/components/app/source-logo'
import { ToolLogo } from '@/components/app/tool-logo'
import { useTasks } from '@/lib/work'
import { cn } from '@/lib/utils'
import { hostingOf } from '@/lib/artifact-sources'
import type { ArtifactSource } from '@/lib/workspace'
import {
  accentOf,
  captionOf,
  copyArtifactLink,
  lastChangeOf,
  onItWords,
  openInTool,
  openLabel,
  statusOfArtifact,
  type ArtifactStatus
} from '@/app/artifact-model'
import { hasText, isDoc, logosOf, markOfTool } from '@/app/artifact-doc'
import { peekSinceOf } from '@/app/caught-model'
import type { Item } from '@/app/work'

// One artifact card, three sizes (Keller, Nov 23, "Whyspace artifacts: sources and look"). Every artifact is the same
// paper card whatever tool it lives in; the tool's logo is its only color besides the picture.
// - ArtifactTile, for Home, a thread and Library: the picture on the tray with the logo in its corner, the name,
//   where it lives, and one status line. On hover: copy its link, open it in its tool. Clicking opens its drawer.
// - ArtifactRow, the same facts in one line for lists; in a narrow column the status goes under the name.
// - ArtifactChip, the logo and the name, for a mention inside a sentence or under an answer of your Duet's.

// One logo per card (Keller, Nov 24): it shows once, on the picture or after the name. The caption under the name
// leaves out "From Claude" for a doc an AI tool saved, since the logo and the status line already say it, and the
// status line drops a tool's logo the card shows already.
const captionOnCard = (a: Item): string | undefined => {
  const caption = captionOf(a)
  return hostingOf(a) === 'hosted' && /^From /.test(caption) ? undefined : caption
}
// A card shows a tool's logo only for an artifact that lives in that tool, since it says where Open goes (Keller,
// Dec 4). One kept here, uploaded or saved by an AI tool, shows none; who saved it is on its change line.
const cardLogosOf = (a: Item): ArtifactSource[] => (hostingOf(a) === 'hosted' ? [] : [a.source])
function withoutShownTool(status: ArtifactStatus, a: Item): ArtifactStatus {
  if (status.kind === 'update' || !status.tool) return status
  return cardLogosOf(a).includes(markOfTool(status.tool) as ArtifactSource)
    ? { ...status, tool: undefined }
    : status
}

// The status line, worked out for this artifact unless a page passes one in (the Components page shows every state).
export function useArtifactStatus(a: Item, status?: ArtifactStatus): ArtifactStatus {
  const tasks = useTasks()
  return status ?? statusOfArtifact(a, tasks, peekSinceOf(a.project))
}

// A card's two parts (Keller, Nov 23, Who's on what): who is in it now, as faces on its picture, and the status line
// under its name, which then says what else is true (changed since you looked, needs an update, or when it changed).
function useTileStatus(a: Item, given?: ArtifactStatus) {
  const tasks = useTasks()
  const since = peekSinceOf(a.project)
  const status = given ?? statusOfArtifact(a, tasks, since)
  if (status.kind !== 'on') return { on: undefined, line: status }
  const line: ArtifactStatus = given
    ? { kind: 'quiet', text: lastChangeOf(a) }
    : statusOfArtifact(a, tasks, since, new Date(), false)
  return { on: status, line }
}

// Who is in an artifact now: their faces, each with the live ring, and the tool they're working in only when it isn't
// where the artifact lives (Claude Code on a GitHub repo, not Figma on a Figma file). `ring` is the color around
// them, so the faces stay apart on any surface.
export function ArtifactFaces({
  who,
  tool,
  source,
  max = 3,
  ring = 'ring-offset-paper',
  className
}: {
  who: string[]
  tool?: string
  source: ArtifactSource
  max?: number
  ring?: string
  className?: string
}) {
  const shown = who.slice(0, max)
  return (
    <span className={cn('flex shrink-0 items-center gap-1.5', className)}>
      <span className="flex items-center -space-x-1">
        {shown.map((id) => (
          <PersonAvatar
            key={id}
            id={id}
            className={cn('size-5 shrink-0 ring-[1.5px] ring-foreground ring-offset-[1.5px]', ring)}
          />
        ))}
      </span>
      {who.length > max && (
        <span className="text-xs text-muted-foreground tabular-nums">+{who.length - max}</span>
      )}
      {tool && tool !== source && (
        <span title={tool} className="flex">
          <ToolLogo tool={tool} className="size-3.5" />
        </span>
      )}
    </span>
  )
}

// The source's logo on its paper badge, as in a picture's corner.
export function ArtifactBadge({
  source,
  className
}: {
  source: ArtifactSource
  className?: string
}) {
  return (
    <span
      className={cn(
        'flex size-(--artifact-badge) shrink-0 items-center justify-center rounded-picture bg-paper',
        className
      )}
    >
      <SourceLogo source={source} className="size-3.5" />
    </span>
  )
}

// The logos on their paper badges, overlapping, for a doc more than one tool wrote in (Claude and ChatGPT).
export function ArtifactBadges({
  sources,
  className
}: {
  sources: ArtifactSource[]
  className?: string
}) {
  if (sources.length === 1) return <ArtifactBadge source={sources[0]} className={className} />
  return (
    <span className={cn('flex items-center', className)}>
      {sources.map((s, i) => (
        <ArtifactBadge key={s} source={s} className={cn(i > 0 && '-ml-1.5 ring-2 ring-tray')} />
      ))}
    </span>
  )
}

// The picture on the tray with the logo in its top left corner. Pasted text starts under the badge.
export function ArtifactPreview({
  artifact: a,
  interactive = false,
  locked,
  size = 'lg',
  className,
  children
}: {
  artifact: Item
  // In the drawer you can scroll pasted text.
  interactive?: boolean
  // A small tile's page draws at the middle size.
  size?: 'lg' | 'md'
  // What the page says about where it stands (a tile passes it from its status).
  locked?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn('relative overflow-hidden rounded-artifact-preview bg-tray', className)}>
      {interactive ? (
        <div data-artifact-tray className="absolute inset-(--artifact-inset)">
          {hasText(a) ? (
            <DocPicture artifact={a} interactive />
          ) : (
            <ArtifactPicture artifact={a} accent={accentOf(a)} />
          )}
        </div>
      ) : (
        <ArtifactPage artifact={a} size={size} locked={locked} />
      )}
      {/* The overlay's picture keeps the logo in its corner; a tile shows it after the name instead. */}
      {interactive && (
        <ArtifactBadges
          sources={logosOf(a)}
          className="absolute top-(--artifact-inset) left-(--artifact-inset)"
        />
      )}
      {children}
    </div>
  )
}

// One status line: who is on it, what changed since you looked, that it needs an update, or when it last changed.
// `reason` adds what it needs updating for (rows in a list); `spread` puts the tool's logo at the far right (tiles).
export function ArtifactStatusLine({
  status,
  reason = false,
  spread = false,
  className
}: {
  status: ArtifactStatus
  reason?: boolean
  spread?: boolean
  className?: string
}) {
  const line = cn('flex min-w-0 items-center gap-1.5 text-xs', className)
  if (status.kind === 'on') {
    const { names, rest } = onItWords(status.who)
    return (
      <span className={line}>
        <PersonAvatar
          id={status.who[0]}
          className="size-5 shrink-0 ring-2 ring-foreground ring-offset-1 ring-offset-paper"
        />
        <span className="min-w-0 truncate">
          <span className="font-medium">{names}</span>
          {rest}
        </span>
        {status.tool && (
          <span title={status.tool} className={cn('flex shrink-0', spread && 'ml-auto')}>
            <ToolLogo tool={status.tool} className="size-3.5" />
          </span>
        )}
      </span>
    )
  }
  // A doc an AI tool saved shows that tool's logo where the line's icon goes.
  if (status.kind === 'changed')
    return (
      <span className={line}>
        {status.tool ? (
          <ToolLogo tool={status.tool} className="size-3.5" />
        ) : (
          <History className="size-3.5 shrink-0" />
        )}
        <span className="min-w-0 truncate">{status.text}</span>
      </span>
    )
  if (status.kind === 'update')
    return (
      <span className={line}>
        <RefreshCcw className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">
          Needs an update
          {reason && status.reason && (
            <span className="text-muted-foreground"> · {status.reason}</span>
          )}
        </span>
      </span>
    )
  return (
    <span className={cn(line, 'text-muted-foreground')}>
      {status.tool && <ToolLogo tool={status.tool} className="size-3.5" />}
      <span className="min-w-0 truncate">{status.text}</span>
    </span>
  )
}

// A tile's ⋯ in the picture's top right corner, shown on hover (Keller, Dec 4): open it in its tool, copy its link, and
// where it lives, which the card itself leaves out.
function ArtifactMenu({ artifact: a, onOpen }: { artifact: Item; onOpen: () => void }) {
  const open = openLabel(a)
  const where = captionOnCard(a)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`${a.name} options`}
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute top-(--artifact-inset) right-(--artifact-inset) flex size-(--artifact-badge) items-center justify-center rounded-picture bg-paper text-muted-foreground opacity-0 outline-none transition-[opacity,color] group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 hover:text-foreground focus-ring data-popup-open:opacity-100 [&_svg]:size-3.5"
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {open && (
          <DropdownMenuItem onClick={() => (isDoc(a) ? onOpen() : openInTool(a))}>
            <ArrowUpRight />
            {open}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => copyArtifactLink(a)}>
          <Link2 />
          Copy link
        </DropdownMenuItem>
        {where && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
              {where}
            </DropdownMenuLabel>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ArtifactTile({
  artifact: a,
  onOpen,
  status: given,
  draggable = false,
  small = false,
  className
}: {
  artifact: Item
  onOpen: () => void
  status?: ArtifactStatus
  // Drag it onto another thread's shelf to move it there.
  draggable?: boolean
  // The same tile, smaller, where it sits inside something else, like Latest updates (Keller, Dec 4).
  small?: boolean
  className?: string
}) {
  const { on, line } = useTileStatus(a, given)
  return (
    <div
      draggable={draggable}
      onDragStart={
        draggable ? (e: DragEvent) => e.dataTransfer.setData('whyspace/artifact', a.id) : undefined
      }
      className={cn(
        'group/tile relative flex shrink-0 flex-col rounded-card border bg-paper p-(--artifact-card-pad) transition-colors hover:border-foreground/15',
        small ? 'w-54' : 'w-56',
        className
      )}
    >
      {/* The whole card opens the drawer; its corner buttons sit over it. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={a.name}
        data-press
        className="absolute inset-0 rounded-card outline-none focus-ring"
      />
      <ArtifactPreview
        artifact={a}
        size={small ? 'md' : 'lg'}
        className={cn(
          'pointer-events-none',
          small ? 'h-(--artifact-preview-h-small)' : 'h-(--artifact-preview-h)'
        )}
      >
        {/* Who's in it now sits in the bottom right corner, under the logo, on the page. */}
        {on && (
          <span
            title={`${onItWords(on.who).names}${onItWords(on.who).rest}`}
            className={cn(
              'absolute right-(--artifact-inset) bottom-(--artifact-inset) flex h-(--artifact-badge) items-center rounded-full bg-paper px-[3px] ring-1 ring-border',
              on.tool && on.tool !== a.source && 'pr-2'
            )}
          >
            <ArtifactFaces who={on.who} tool={on.tool} source={a.source} />
          </span>
        )}
        <ArtifactMenu artifact={a} onOpen={onOpen} />
      </ArtifactPreview>
      <div
        className={cn(
          'pointer-events-none flex min-w-0 flex-col',
          small ? 'px-1.5 pt-2 pb-1' : 'px-2 pt-2.5 pb-1.5'
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn('flex-1 truncate font-medium', small ? 'text-xs' : 'text-sm')}>
            {a.name}
          </span>
          <SourceLogos sources={cardLogosOf(a)} className={small ? 'size-3' : 'size-3.5'} />
        </span>
        <ArtifactStatusLine
          status={withoutShownTool(line, a)}
          spread
          className={small ? 'mt-0.5 h-4' : 'mt-1 h-5'}
        />
      </div>
    </div>
  )
}

// A small picture for a row: the same page as a tile's, at the smallest size.
export function ArtifactThumb({
  artifact: a,
  locked,
  className
}: {
  artifact: Item
  locked?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'relative flex h-10 w-14 shrink-0 overflow-hidden rounded-picture border bg-tray',
        className
      )}
    >
      <ArtifactPage artifact={a} size="sm" locked={locked} />
    </span>
  )
}

export function ArtifactRow({
  artifact: a,
  onOpen,
  status: given,
  reason = false,
  className
}: {
  artifact: Item
  onOpen: () => void
  status?: ArtifactStatus
  // Say what it needs updating for.
  reason?: boolean
  className?: string
}) {
  const status = useArtifactStatus(a, given)
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        '@container/row flex w-full min-w-0 items-center gap-3 text-left outline-none focus-ring',
        'rounded-card-inner px-2 py-1.5 hover:bg-muted',
        className
      )}
    >
      <ArtifactThumb artifact={a} />
      <span className="flex min-w-0 flex-1 flex-col gap-1 @md/row:flex-row @md/row:items-center @md/row:gap-4">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-medium">{a.name}</span>
            <SourceLogos sources={cardLogosOf(a)} className="size-3.5" />
          </span>
        </span>
        <ArtifactStatusLine
          status={withoutShownTool(status, a)}
          reason={reason}
          className="@md/row:max-w-1/2 @md/row:shrink-0 @md/row:justify-end"
        />
      </span>
    </button>
  )
}

export function ArtifactChip({
  artifact: a,
  onOpen,
  note,
  className
}: {
  artifact: Item
  onOpen: () => void
  // A few quiet words after the name, like the version an answer read ("v2").
  note?: string
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      title={a.name}
      className={cn(
        'inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border bg-paper px-2.5 align-middle text-sm outline-none transition-colors hover:bg-muted focus-ring',
        className
      )}
    >
      <SourceLogos sources={cardLogosOf(a)} className="size-3.5" />
      <span className="truncate">{a.name}</span>
      {note && <span className="shrink-0 text-xs text-muted-foreground">{note}</span>}
    </button>
  )
}
