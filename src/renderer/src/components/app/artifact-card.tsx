import type { DragEvent, ReactNode } from 'react'
import { ArrowUpRight, History, Link2, RefreshCcw } from 'lucide-react'
import { DocPicture } from '@/components/app/artifact-doc'
import { ArtifactPicture } from '@/components/app/artifact-picture'
import { PersonAvatar } from '@/components/app/person'
import { SourceLogo, SourceLogos } from '@/components/app/source-logo'
import { ToolLogo } from '@/components/app/tool-logo'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
function withoutShownTool(status: ArtifactStatus, a: Item): ArtifactStatus {
  if (status.kind === 'update' || !status.tool) return status
  return logosOf(a).includes(markOfTool(status.tool) as ArtifactSource)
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
  className,
  children
}: {
  artifact: Item
  // In the drawer you can scroll pasted text.
  interactive?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn('relative overflow-hidden rounded-artifact-preview bg-tray', className)}>
      <div
        data-artifact-tray
        className={cn('absolute inset-(--artifact-inset)', !interactive && 'pointer-events-none')}
      >
        {hasText(a) ? (
          <DocPicture artifact={a} interactive={interactive} />
        ) : (
          <ArtifactPicture artifact={a} accent={accentOf(a)} />
        )}
      </div>
      <ArtifactBadges
        sources={logosOf(a)}
        className="absolute top-(--artifact-inset) left-(--artifact-inset)"
      />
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

// The paper buttons in a picture's top right corner, shown on hover.
function CornerButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            onClick={(e) => {
              e.stopPropagation()
              onClick()
            }}
            className="pointer-events-auto flex size-(--artifact-badge) items-center justify-center rounded-picture bg-paper text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_svg]:size-3.5"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export function ArtifactTile({
  artifact: a,
  onOpen,
  status: given,
  draggable = false,
  className
}: {
  artifact: Item
  onOpen: () => void
  status?: ArtifactStatus
  // Drag it onto another thread's shelf to move it there.
  draggable?: boolean
  className?: string
}) {
  const { on, line } = useTileStatus(a, given)
  const open = openLabel(a)
  return (
    <div
      draggable={draggable}
      onDragStart={
        draggable ? (e: DragEvent) => e.dataTransfer.setData('whyspace/artifact', a.id) : undefined
      }
      className={cn(
        'group/tile relative flex w-56 shrink-0 flex-col rounded-card border bg-paper p-(--artifact-card-pad) transition-colors hover:border-foreground/15',
        className
      )}
    >
      {/* The whole card opens the drawer; its corner buttons sit over it. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={a.name}
        className="absolute inset-0 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      />
      <ArtifactPreview artifact={a} className="pointer-events-none h-(--artifact-preview-h)">
        {/* Who's in it now sits in the corner opposite the logo, and gives way to the buttons on hover. */}
        {on && (
          <span
            title={`${onItWords(on.who).names}${onItWords(on.who).rest}`}
            className={cn(
              'absolute top-(--artifact-inset) right-(--artifact-inset) flex h-(--artifact-badge) items-center rounded-full bg-paper px-[3px] transition-opacity group-hover/tile:opacity-0 group-focus-within/tile:opacity-0',
              on.tool && on.tool !== a.source && 'pr-2'
            )}
          >
            <ArtifactFaces who={on.who} tool={on.tool} source={a.source} />
          </span>
        )}
        <div className="absolute top-(--artifact-inset) right-(--artifact-inset) flex gap-1 opacity-0 transition-opacity group-hover/tile:opacity-100 group-focus-within/tile:opacity-100">
          <CornerButton label="Copy link" onClick={() => copyArtifactLink(a)}>
            <Link2 />
          </CornerButton>
          {open && (
            <CornerButton label={open} onClick={() => (isDoc(a) ? onOpen() : openInTool(a))}>
              <ArrowUpRight />
            </CornerButton>
          )}
        </div>
      </ArtifactPreview>
      <div className="pointer-events-none flex min-w-0 flex-col px-2 pt-2.5 pb-1.5">
        <span className="truncate text-sm font-medium">{a.name}</span>
        {captionOnCard(a) && (
          <span className="truncate text-xs text-muted-foreground">{captionOnCard(a)}</span>
        )}
        <ArtifactStatusLine status={withoutShownTool(line, a)} spread className="mt-2 h-5" />
      </div>
    </div>
  )
}

// A doc's page, too small to read in a row: a paper page with a title and a few lines (Keller, Nov 24).
function DocThumbPage() {
  return (
    <span
      aria-hidden
      className="absolute inset-x-2.5 top-(--thumb-page-inset) -bottom-1 flex flex-col gap-1 rounded-t-thumb-page border bg-paper px-1.5 pt-1.5"
    >
      <span className="h-0.5 w-2/3 rounded-full bg-muted-foreground/60" />
      <span className="h-px w-full bg-muted-foreground/30" />
      <span className="h-px w-4/5 bg-muted-foreground/30" />
      <span className="h-px w-full bg-muted-foreground/30" />
    </span>
  )
}

// A small picture for a row: the drawing itself, or a page for text, which is too small to read there.
export function ArtifactThumb({ artifact: a, className }: { artifact: Item; className?: string }) {
  return (
    <span
      data-artifact-tray
      className={cn(
        'relative flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-picture border bg-tray',
        className
      )}
    >
      {hasText(a) ? (
        <DocThumbPage />
      ) : (
        <ArtifactPicture artifact={a} accent={accentOf(a)} className="rounded-none" />
      )}
    </span>
  )
}

export function ArtifactRow({
  artifact: a,
  onOpen,
  status: given,
  reason = false,
  framed = false,
  className
}: {
  artifact: Item
  onOpen: () => void
  status?: ArtifactStatus
  // Say what it needs updating for.
  reason?: boolean
  // A paper card of its own with a border, where it stands alone; otherwise a row in a list.
  framed?: boolean
  className?: string
}) {
  const status = useArtifactStatus(a, given)
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        '@container/row flex w-full min-w-0 items-center gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        framed
          ? 'rounded-artifact-row border bg-paper p-(--artifact-card-pad) pr-3 transition-colors hover:border-foreground/15'
          : 'rounded-card-inner px-2 py-1.5 hover:bg-muted',
        className
      )}
    >
      <ArtifactThumb artifact={a} />
      <span className="flex min-w-0 flex-1 flex-col gap-1 @md/row:flex-row @md/row:items-center @md/row:gap-4">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-medium">{a.name}</span>
            <SourceLogos sources={logosOf(a)} className="size-3.5" />
          </span>
          {captionOnCard(a) && (
            <span className="truncate text-xs text-muted-foreground">{captionOnCard(a)}</span>
          )}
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
        'inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border bg-paper px-2.5 align-middle text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        className
      )}
    >
      <SourceLogos sources={logosOf(a)} className="size-3.5" />
      <span className="truncate">{a.name}</span>
      {note && <span className="shrink-0 text-xs text-muted-foreground">{note}</span>}
    </button>
  )
}
