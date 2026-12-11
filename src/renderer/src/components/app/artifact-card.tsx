import type { CSSProperties, DragEvent, ReactNode } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Link2,
  MoreHorizontal,
  RefreshCcw,
  Star
} from 'lucide-react'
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
import { Faces } from '@/components/app/presence'
import { SourceLogo, SourceLogos } from '@/components/app/source-logo'
import { useTasks } from '@/lib/work'
import { cn } from '@/lib/utils'
import { hostingOf } from '@/lib/artifact-sources'
import type { Activity, ArtifactSource } from '@/lib/workspace'
import {
  accentOf,
  captionOf,
  changeWordsOf,
  changedAtOf,
  copyArtifactLink,
  isNewArtifact,
  lastChangeOf,
  onItOf,
  openInTool,
  openLabel,
  savedWhen,
  statusOfArtifact,
  type ArtifactStatus
} from '@/app/artifact-model'
import { hasText, isDoc, logosOf } from '@/app/artifact-doc'
import { drivePillOf, driveStateOf } from '@/app/drive-files'
import { peekSinceOf } from '@/app/caught-model'
import { archiveArtifact, restoreArtifact, type Item } from '@/app/work'
import { archivedLine } from '@/app/card-model'
import { washOf } from '@/app/hifi-model'
import { threadOf } from '@/app/threads'

// One card system (Keller, Dec 5, "Unify artifact cards and who's on what"): a tile, a row and a chip, the same
// wherever an artifact shows.
// - ArtifactTile: the picture with its status in the top left corner and ⋯ in the top right on hover, then one line,
//   the name on the left and when it changed on the right, or the faces of whoever is on it now in the time's place.
//   Who changed it lives in ⋯. One size, 216 × 96 (the Artifacts pages, Done for you, and the Decisions and
//   artifacts panel, on a shelf per thread).
// - ArtifactRow: a bordered card (every item in a list gets the same frame, Keller picked A), the small picture, the
//   name with its tool's logo in front, faces at the end of that line, and a line under it with what happened and when.
// - ArtifactChip: the logo and the name, for a mention inside a sentence, under an answer of your Bobbin's, and in
//   Latest updates.

// A card shows a tool's logo only for an artifact that lives in that tool, since it says where Open goes (Keller,
// Dec 4). One kept here, uploaded or saved by an AI tool, shows none; who saved it is on its change line.
const cardLogosOf = (a: Item): ArtifactSource[] => (hostingOf(a) === 'hosted' ? [] : [a.source])
// Where it lives, said in ⋯. A doc an AI tool saved leaves out "From Claude", which its change line says.
const whereOf = (a: Item): string | undefined => {
  const caption = captionOf(a)
  return hostingOf(a) === 'hosted' && /^From /.test(caption) ? undefined : caption
}

// The status line, worked out for this artifact unless a page passes one in (the Components page shows every state).
export function useArtifactStatus(a: Item, status?: ArtifactStatus): ArtifactStatus {
  const tasks = useTasks()
  return status ?? statusOfArtifact(a, tasks, peekSinceOf(a.project))
}

// A card's two parts: who is on it now, as faces, and what else is true (new or changed since you looked, needs an
// update, or when it last changed). A page that passes a status in draws that state instead (the Components page).
function useCardState(a: Item, given?: ArtifactStatus): { on: Activity[]; status: ArtifactStatus } {
  const tasks = useTasks()
  if (given?.kind === 'on')
    return {
      on: given.who.map((who) => ({
        who,
        tool: given.tool,
        since: given.for ?? '',
        project: a.project,
        part: a.part,
        doing: a.name,
        state: 'active'
      })),
      status: { kind: 'quiet', text: changeWordsOf(a) }
    }
  if (given) return { on: [], status: given }
  return {
    on: onItOf(a),
    status: statusOfArtifact(a, tasks, peekSinceOf(a.project), new Date(), false)
  }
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

// A picture's background takes its thread's color (Keller, Dec 5), so you can tell at a glance which thread an
// artifact is from. One on the project itself, in no thread, keeps the plain tray. The overlay's big picture stays
// plain: it names its thread.
export function threadTintOf(projectId: string, part: string): CSSProperties | undefined {
  if (!part) return undefined
  return {
    '--thread-wash': washOf(threadOf(projectId, part)),
    '--thread-wash-share': 'var(--artifact-tray-tint)'
  } as CSSProperties
}
const threadTint = (a: Item): CSSProperties | undefined => threadTintOf(a.project, a.part)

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
    <div
      className={cn(
        'relative overflow-hidden rounded-artifact-preview',
        interactive ? 'bg-tray' : 'bg-thread-tray',
        className
      )}
      style={interactive ? undefined : threadTint(a)}
    >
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

// A tile's status, on its picture's top left corner (Keller, Dec 5): New, Changed, or Needs an update. A Google Drive
// file can also be deleted in Drive, or one you have no access to or can only view there (Keller, Dec 11).
export type Badge = 'new' | 'changed' | 'update' | 'gone' | 'none' | 'view'
const BADGE: Record<Badge, string> = {
  new: 'New',
  changed: 'Changed',
  update: 'Needs an update',
  gone: 'Deleted in Drive',
  none: 'No access',
  view: 'View only'
}
function badgeOf(a: Item, status: ArtifactStatus): Badge | undefined {
  const pill = a.drive && drivePillOf(a.drive)
  if (pill === 'gone' || pill === 'none') return pill
  if (status.kind === 'changed') return isNewArtifact(a) ? 'new' : 'changed'
  if (status.kind === 'update') return 'update'
  return pill
}

export function ArtifactStatusBadge({
  status,
  reason,
  inline = false,
  className
}: {
  status: Badge
  reason?: string
  // Drawn by itself, as on the Components page, instead of on a picture's corner.
  inline?: boolean
  className?: string
}) {
  return (
    <span
      title={reason}
      className={cn(
        'flex h-(--artifact-badge) w-fit items-center gap-1 rounded-picture border bg-paper px-2 text-xs font-medium whitespace-nowrap',
        !inline && 'absolute top-(--artifact-inset) left-(--artifact-inset)',
        className
      )}
    >
      {status === 'update' && <RefreshCcw className="size-3" />}
      {BADGE[status]}
    </span>
  )
}

// ⋯ on a row: where its time is, shown on hover or while a key moves through the row.
export const ROW_MENU_BUTTON =
  'right-2 bottom-1.5 size-6 rounded-md group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100 [&_svg]:size-4'

// A tile's corner buttons, on its picture's top right: ⋯, and the star beside it (Keller, Dec 6). They show on hover,
// and a starred tile keeps its star showing.
export const TILE_CORNER_BUTTON =
  'top-(--artifact-inset) size-(--artifact-badge) rounded-picture border bg-paper group-hover/tile:opacity-100 group-has-focus-visible/tile:opacity-100'
export const TILE_BESIDE_STAR =
  'right-[calc(var(--artifact-inset)+var(--artifact-badge)+--spacing(1))]'

// The star on a tile's top right corner (Keller, Dec 6): starring puts it first in its thread's row, for you alone.
export function TileStar({
  name,
  starred,
  onStar
}: {
  name: string
  starred: boolean
  onStar: () => void
}) {
  return (
    <button
      type="button"
      aria-label={starred ? `Take the star off ${name}` : `Star ${name}`}
      aria-pressed={starred}
      onClick={(e) => {
        e.stopPropagation()
        onStar()
      }}
      className={cn(
        'pointer-events-auto absolute right-(--artifact-inset) flex items-center justify-center text-muted-foreground outline-none transition-[opacity,color] hover:text-foreground focus-ring [&_svg]:size-3.5',
        TILE_CORNER_BUTTON,
        starred ? 'text-foreground opacity-100' : 'opacity-0'
      )}
    >
      <Star className={cn(starred && 'fill-current')} />
    </button>
  )
}

// ⋯ on a card (Keller, Dec 4 and 5): open it in its tool, copy its link, then who changed it last and where it lives,
// which the card itself leaves out. A tile shows it on its picture's top right corner, a row where its time was.
function ArtifactMenu({
  artifact: a,
  onOpen,
  place
}: {
  artifact: Item
  onOpen: () => void
  // A tile with a star puts ⋯ just left of it.
  place: 'tile' | 'starred tile' | 'row'
}) {
  const open = openLabel(a)
  const where = whereOf(a)
  const change = lastChangeOf(a)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`${a.name} options`}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'pointer-events-auto absolute flex items-center justify-center text-muted-foreground opacity-0 outline-none transition-[opacity,color] hover:text-foreground focus-ring data-popup-open:text-foreground data-popup-open:opacity-100 [&_svg]:size-3.5',
              place === 'row'
                ? ROW_MENU_BUTTON
                : cn(
                    TILE_CORNER_BUTTON,
                    place === 'starred tile' ? TILE_BESIDE_STAR : 'right-(--artifact-inset)'
                  )
            )}
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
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
        {a.archivedAt ? (
          <DropdownMenuItem onClick={() => void restoreArtifact(a)}>
            <ArchiveRestore />
            Restore
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem variant="destructive" onClick={() => void archiveArtifact(a)}>
            <Archive />
            Archive
          </DropdownMenuItem>
        )}
        {(change || where || a.archivedAt) && <DropdownMenuSeparator />}
        {a.archivedAt && (
          <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
            {archivedLine(a)}
          </DropdownMenuLabel>
        )}
        {change && (
          <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
            {change}
          </DropdownMenuLabel>
        )}
        {where && (
          <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
            {where}
          </DropdownMenuLabel>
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
  mark,
  starred = false,
  onStar,
  className
}: {
  artifact: Item
  onOpen: () => void
  status?: ArtifactStatus
  // Drag it onto another thread's shelf to move it there.
  draggable?: boolean
  // Your star on its top right, when the tile sits in a thread's row.
  starred?: boolean
  onStar?: () => void
  // What goes in front of the name instead of the tool's logo, like a pull request's state.
  mark?: ReactNode
  className?: string
}) {
  const { on, status } = useCardState(a, given)
  // An archived one, in the Archived view: its picture in gray, no star, no badge, and it stays put.
  const archived = !!a.archivedAt
  const badge = archived ? undefined : badgeOf(a, status)
  // A Drive file Whyspace hasn't read yet says Reading in its time's place; one deleted in Drive fades.
  const drive = a.drive && driveStateOf(a.drive)
  const logo = cardLogosOf(a)[0]
  const at = changedAtOf(a)
  const star = !!onStar && !archived
  return (
    <div
      draggable={draggable && !archived}
      onDragStart={
        draggable && !archived
          ? (e: DragEvent) => e.dataTransfer.setData('whyspace/artifact', a.id)
          : undefined
      }
      className={cn(
        'group/tile relative flex w-54 shrink-0 flex-col rounded-card border bg-paper p-(--artifact-card-pad) transition-colors hover:border-foreground/15 has-data-popup-open:border-foreground/15',
        className
      )}
    >
      {/* The whole card opens the artifact; its corner button and faces sit over it. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={a.name}
        data-press
        className="absolute inset-0 rounded-card outline-none focus-ring"
      />
      <ArtifactPreview
        artifact={a}
        size="md"
        className={cn(
          'pointer-events-none h-(--artifact-preview-h-small)',
          archived && 'grayscale',
          drive === 'gone' && !archived && '[&_[data-artifact-page]]:opacity-50'
        )}
      >
        {badge && (
          <ArtifactStatusBadge
            status={badge}
            reason={status.kind === 'update' ? status.reason : undefined}
          />
        )}
        <ArtifactMenu artifact={a} onOpen={onOpen} place={star ? 'starred tile' : 'tile'} />
        {onStar && !archived && <TileStar name={a.name} starred={starred} onStar={onStar} />}
      </ArtifactPreview>
      <div className="pointer-events-none flex h-8 min-w-0 items-center gap-1.5 px-1.5">
        {mark ?? (logo && <SourceLogo source={logo} className="size-3 shrink-0" />)}
        <span
          className={cn(
            'flex-1 truncate text-xs font-medium',
            drive === 'gone' && 'text-muted-foreground'
          )}
        >
          {a.name}
        </span>
        {on.length ? (
          <Faces people={on} />
        ) : drive === 'reading' && !archived ? (
          <span className="shrink-0 pl-1 text-xs text-muted-foreground">Reading</span>
        ) : (
          at &&
          !archived && (
            <span className="shrink-0 pl-1 text-xs text-muted-foreground tabular-nums">
              {savedWhen(at)}
            </span>
          )
        )}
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
        'relative flex h-10 w-14 shrink-0 overflow-hidden rounded-picture border bg-thread-tray',
        className
      )}
      style={threadTint(a)}
    >
      <ArtifactPage artifact={a} size="sm" locked={locked} />
    </span>
  )
}

// How every item in a list sits (Keller, Dec 5, picked A): in its own bordered card, so a repo with pull requests in it
// and a single artifact sit on one level.
export const listCard = 'rounded-card border bg-paper p-(--artifact-card-pad)'

// A row's line under its name: what happened, with when at its right end. New, changed and needs-an-update read in
// ink. On hover ⋯ takes the time's place.
export function RowMeta({
  text,
  time,
  tone = 'quiet',
  icon,
  extra,
  hideTime = false,
  className
}: {
  text: ReactNode
  time?: string
  tone?: 'quiet' | 'ink'
  icon?: ReactNode
  // Quiet words after the text, like what an artifact needs updating for.
  extra?: string
  // The row has ⋯, which takes the time's place on hover.
  hideTime?: boolean
  className?: string
}) {
  return (
    <span
      className={cn('flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground', className)}
    >
      {icon}
      <span className={cn('min-w-0 truncate', tone === 'ink' && 'text-foreground')}>
        {text}
        {extra && <span className="text-muted-foreground"> · {extra}</span>}
      </span>
      {time && (
        <span
          className={cn(
            'ml-auto shrink-0 pl-2 tabular-nums',
            hideTime &&
              'group-hover/row:invisible group-has-focus-visible/row:invisible group-has-data-popup-open/row:invisible'
          )}
        >
          {time}
        </span>
      )}
    </span>
  )
}

// The inside of a row, for anything that lists like one (an artifact, a repo, a pull request): the picture, the name
// with its mark in front, faces or a chevron at the end, and the line under it. The mark's place is kept even when
// there is none, so names line up. Hover tints it.
export function RowBody({
  pic,
  mark,
  keepMark = false,
  name,
  meta,
  end,
  trail,
  inset,
  onOpen,
  action,
  label,
  menu,
  className
}: {
  pic?: ReactNode
  mark?: ReactNode
  keepMark?: boolean
  name: ReactNode
  meta: ReactNode
  // At the end of the name's line: faces.
  end?: ReactNode
  // After both lines: a chevron.
  trail?: ReactNode
  // Left padding for a row inside an open row, so its name lines up with the name above.
  inset?: string
  onOpen?: () => void
  // In place of the button `onOpen` makes, the row's own click target, like a collapsible's trigger.
  action?: ReactNode
  label?: string
  menu?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'group/row relative flex min-h-13 w-full min-w-0 items-center gap-3 rounded-artifact-preview py-1.5 pr-2 transition-colors hover:bg-muted has-data-popup-open:bg-muted hover:[--face-cut:var(--color-muted)]',
        inset ?? 'pl-2',
        className
      )}
    >
      {action}
      {onOpen && !action && (
        <button
          type="button"
          onClick={onOpen}
          aria-label={label}
          className="absolute inset-0 rounded-artifact-preview outline-none focus-ring"
        />
      )}
      {pic && <span className="pointer-events-none flex shrink-0">{pic}</span>}
      <span className="pointer-events-none flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-1.5">
          {(mark || keepMark) && (
            <span className="flex size-3.5 shrink-0 items-center justify-center">{mark}</span>
          )}
          <span className="truncate text-sm font-medium">{name}</span>
          {end && <span className="ml-auto flex shrink-0 pl-2">{end}</span>}
        </span>
        {meta}
      </span>
      {trail && <span className="pointer-events-none flex shrink-0">{trail}</span>}
      {menu}
    </div>
  )
}

export function ArtifactRow({
  artifact: a,
  onOpen,
  status: given,
  reason = false,
  bare = false,
  className
}: {
  artifact: Item
  onOpen: () => void
  status?: ArtifactStatus
  // Say what it needs updating for.
  reason?: boolean
  // Without its card, where the row already sits inside one.
  bare?: boolean
  className?: string
}) {
  const { on, status } = useCardState(a, given)
  const logo = cardLogosOf(a)[0]
  const at = changedAtOf(a)
  const time = at ? savedWhen(at) : undefined
  const meta =
    status.kind === 'changed' ? (
      <RowMeta
        tone="ink"
        text={isNewArtifact(a) ? 'New since you looked' : 'Changed since you looked'}
        time={time}
        hideTime
      />
    ) : status.kind === 'update' ? (
      <RowMeta
        tone="ink"
        icon={<RefreshCcw className="size-3.5 shrink-0 text-foreground" />}
        text="Needs an update"
        extra={reason ? status.reason : undefined}
        time={time}
        hideTime
      />
    ) : (
      <RowMeta text={changeWordsOf(a)} time={time} hideTime />
    )
  return (
    <div className={cn(!bare && listCard, className)}>
      <RowBody
        pic={<ArtifactThumb artifact={a} />}
        mark={logo && <SourceLogo source={logo} className="size-3.5 shrink-0" />}
        keepMark
        name={a.name}
        end={on.length ? <Faces people={on} /> : undefined}
        meta={meta}
        onOpen={onOpen}
        label={a.name}
        menu={<ArtifactMenu artifact={a} onOpen={onOpen} place="row" />}
      />
    </div>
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
