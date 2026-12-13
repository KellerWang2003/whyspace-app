import type { CSSProperties, ReactNode } from 'react'
import { Link2, Lock, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { accentOf } from '@/app/artifact-model'
import { categoryOf, slotOf, type ArtifactCategory } from '@/components/app/artifact-category'
import type { Item } from '@/app/work'
import { isVideoFile } from '@/lib/artifact-sources'
import { VideoFrame } from '@/components/app/video-frame'

// Every artifact's picture is one paper page (Keller, Dec 4, "Overhaul artifact cards"), like Figma's and Claude's file
// thumbnails: set in from the tray's sides and top by the same space, and running off the tray's bottom edge. The tool's
// logo sits after the name, not on the picture. It's one system: seven categories, each one fixed template, drawn at
// three sizes.
// - lg: a tile's preview (ArtifactPreview), with the slot.
// - md: a small tile's preview, in Latest updates, with the slot and fewer lines.
// - sm: a row's picture (ArtifactThumb), without the slot, which can't be read there.
// Only one slot follows the artifact: a doc's first heading, a site's or link's address, a repo's path, written where a
// page's title goes, and the thread's color on one mark. The slot never repeats the name printed beside the picture;
// when it would, the template keeps its gray title bar. Every size's measures are variables in globals.css.

export type ArtifactPageSize = 'lg' | 'md' | 'sm'
// The page has one state of its own (Keller, Dec 4): locked, when it won't open for you. Then every category draws the
// same page, a gray title bar and a lock, since what's in it can't be shown. Who's in it and what changed show elsewhere.

// How much of each template a size draws.
const DETAIL: Record<
  ArtifactPageSize,
  { slot: boolean; lines: number; code: number; numbers: boolean; extras: boolean; cells: number }
> = {
  lg: { slot: true, lines: 5, code: 4, numbers: true, extras: true, cells: 6 },
  md: { slot: true, lines: 3, code: 2, numbers: true, extras: false, cells: 5 },
  sm: { slot: false, lines: 3, code: 2, numbers: false, extras: false, cells: 4 }
}
const COLS: Record<number, string> = { 4: 'grid-cols-4', 5: 'grid-cols-5', 6: 'grid-cols-6' }

// A run of gray lines, the last one shorter.
function Lines({ n }: { n: number }) {
  return (
    <span className="flex flex-col gap-(--artifact-page-gap)">
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-(--artifact-page-line) rounded-full bg-muted',
            i === n - 1 && n > 1 ? 'w-3/5' : 'w-full'
          )}
        />
      ))}
    </span>
  )
}

// The browser or editor bar on top of a site's or a repo's page: three dots and an empty address.
function Bar() {
  return (
    <span className="flex items-center gap-(--artifact-page-gap) border-b px-(--artifact-page-pad) py-(--artifact-page-gap)">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-(--artifact-page-line) shrink-0 rounded-full bg-muted" />
      ))}
      <span className="ml-(--artifact-page-gap) h-(--artifact-page-button) flex-1 rounded-full bg-muted" />
    </span>
  )
}

// The slot, written in serif where a page's title goes, or a gray title bar when there's none or the size leaves it out.
function Title({ slot, show, lines = 1 }: { slot: string; show: boolean; lines?: 1 | 2 }) {
  return slot && show ? (
    <span
      className={cn(
        'font-serif text-(length:--artifact-page-text) leading-tight',
        lines === 2 ? 'line-clamp-2' : 'truncate'
      )}
    >
      {slot}
    </span>
  ) : (
    <span className="h-(--artifact-page-title) w-1/2 shrink-0 rounded-full bg-muted-foreground/40" />
  )
}

function Template({
  c,
  slot,
  accent,
  size
}: {
  c: ArtifactCategory
  slot: string
  accent: string
  size: ArtifactPageSize
}): ReactNode {
  const d = DETAIL[size]
  const tint = (pct: number) => `color-mix(in oklab, ${accent} ${pct}%, var(--color-paper))`
  switch (c) {
    case 'doc':
      return (
        <span className="flex flex-col gap-(--artifact-page-pad) p-(--artifact-page-pad)">
          <Title slot={slot} show={d.slot} lines={2} />
          <Lines n={d.lines} />
        </span>
      )
    case 'design':
      // A gray canvas with one frame on it, its corners square since it's set in further than the page's corner.
      return (
        <span className="flex h-full flex-col bg-muted px-(--artifact-page-pad) pt-(--artifact-page-pad)">
          <span
            className="flex flex-1 flex-col gap-(--artifact-page-gap) bg-paper p-(--artifact-page-gap) ring-[1.5px]"
            style={{ '--tw-ring-color': accent } as CSSProperties}
          >
            <span className="aspect-video w-full bg-muted" />
            {d.extras && <Lines n={2} />}
          </span>
        </span>
      )
    case 'site':
      return (
        <span className="flex flex-col">
          <Bar />
          <span className="flex flex-col gap-(--artifact-page-pad) p-(--artifact-page-pad)">
            <Title slot={slot} show={d.slot} />
            <Lines n={d.extras ? 2 : 1} />
            <span
              className="h-(--artifact-page-button) w-1/4 rounded-full"
              style={{ background: accent }}
            />
          </span>
        </span>
      )
    case 'code':
      return (
        <span className="flex flex-col">
          <Bar />
          <span className="flex flex-col gap-(--artifact-page-pad) p-(--artifact-page-pad)">
            <Title slot={slot} show={d.slot} />
            <span className="flex flex-col gap-(--artifact-page-gap)">
              {[60, 40, 75, 50].slice(0, d.code).map((w, i) => (
                <span key={i} className="flex items-center gap-(--artifact-page-gap)">
                  {d.numbers && (
                    <span className="w-(--artifact-page-number) font-mono text-(length:--artifact-page-number) leading-none text-muted-foreground tabular-nums">
                      {i + 1}
                    </span>
                  )}
                  <span
                    className="h-(--artifact-page-line) rounded-full bg-muted"
                    style={{ width: `${w}%`, background: i === 1 ? accent : undefined }}
                  />
                </span>
              ))}
            </span>
          </span>
        </span>
      )
    case 'video':
      return (
        <span className="flex flex-col">
          <span className="flex aspect-video w-full items-center justify-center bg-muted">
            <span className="flex size-(--artifact-page-play) items-center justify-center rounded-full bg-paper">
              <Play className="size-1/2 fill-muted-foreground text-muted-foreground" />
            </span>
          </span>
          <span className="flex flex-col gap-(--artifact-page-pad) p-(--artifact-page-pad)">
            <span className="h-(--artifact-page-line) w-full rounded-full bg-muted">
              <span className="block h-full w-2/5 rounded-full" style={{ background: accent }} />
            </span>
            {d.extras && <Lines n={2} />}
          </span>
        </span>
      )
    case 'sheet':
      return (
        <span
          className={cn(
            'grid h-full auto-rows-(--artifact-page-cell) gap-px bg-border',
            COLS[d.cells]
          )}
        >
          {Array.from({ length: d.cells * 12 }, (_, i) => (
            <span key={i} style={{ background: i < d.cells ? tint(28) : 'var(--color-paper)' }} />
          ))}
        </span>
      )
    case 'link':
      return (
        <span className="flex flex-col gap-(--artifact-page-pad) p-(--artifact-page-pad)">
          <Link2 className="size-(--artifact-page-icon) text-muted-foreground" strokeWidth={1.5} />
          <Title slot={slot} show={d.slot} />
          <Lines n={2} />
        </span>
      )
  }
}

// A page that won't open: a gray title bar and a lock where its lines go.
function Locked() {
  return (
    <span className="flex flex-col gap-(--artifact-page-pad) p-(--artifact-page-pad)">
      <Title slot="" show={false} />
      <span className="flex justify-center pt-(--artifact-page-pad)">
        <Lock className="size-(--artifact-page-icon) text-muted-foreground" strokeWidth={1.5} />
      </span>
    </span>
  )
}

// The page on its tray. The tray is `relative` and clips the page's bottom.
export function ArtifactPage({
  artifact: a,
  size = 'lg',
  locked = false
}: {
  artifact: Item
  size?: ArtifactPageSize
  locked?: boolean
}) {
  const c = categoryOf(a)
  return (
    <span
      data-artifact-page={locked ? 'locked' : c}
      data-artifact-page-size={size}
      aria-hidden
      className="absolute inset-x-(--artifact-page-side) top-(--artifact-page-top) -bottom-px overflow-hidden rounded-t-(--artifact-page-radius) border border-b-0 bg-paper"
    >
      {locked ? (
        <Locked />
      ) : isVideoFile(a.file) ? (
        // A video kept here shows a frame of itself (Keller, Dec 13).
        <VideoFrame artifact={a} small={size === 'sm'} />
      ) : (
        <Template
          c={c}
          slot={slotOf(a)}
          accent={accentOf(a) ?? 'var(--muted-foreground)'}
          size={size}
        />
      )}
    </span>
  )
}
