import { useState } from 'react'
import { Archive, ChevronRight } from 'lucide-react'
import { useScrollFade } from '@/lib/use-scroll-fade'
import { cn } from '@/lib/utils'
import { artifactMatches } from './artifact-views'
import { ShelfTiles, type Tile } from './artifact-shelf'
import type { Thread } from './threads'
import { useArchivedArtifacts, type Item } from './work'

// Archived artifacts (Keller, Dec 6): archiving takes one out of every list, and they sit folded at the end of the
// shelves, newest archived first, until someone restores one from its ⋯ or its overlay. The fold is closed until
// you open it, in the panel, its full view and the Artifacts pages, and only shows while there's something in it.
export function ArchivedFold({
  projectId,
  thread,
  query,
  ...view
}: {
  projectId: string
  // On a thread, only that thread's.
  thread?: Thread
  query: string
} & Omit<FoldProps, 'items'>) {
  const archived = useArchivedArtifacts(projectId).filter(
    (a) => (!thread || a.part === thread.part) && artifactMatches(a, query)
  )
  return <ArchivedFoldView items={archived} {...view} />
}

type FoldProps = {
  items: Item[]
  // At full size the tiles wrap instead of scrolling sideways.
  wrap?: boolean
  // The Components page shows it open too.
  defaultOpen?: boolean
  className?: string
  onOpenArtifact: (a: Item) => void
}

// The fold for the artifacts given: nothing when there are none.
export function ArchivedFoldView({
  items,
  wrap = false,
  defaultOpen = false,
  className,
  onOpenArtifact
}: FoldProps) {
  const [open, setOpen] = useState(defaultOpen)
  const fade = useScrollFade<HTMLDivElement>({ wheel: false })
  if (!items.length) return null
  const tiles = items.map((item): Tile => ({
    kind: 'artifact',
    id: item.id,
    item,
    starred: false
  }))
  return (
    <section className={cn('flex min-w-0 flex-col', wrap ? 'gap-3' : 'gap-2', className)}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={cn(
            'flex h-7 items-center gap-2 rounded-sm px-1 font-medium text-muted-foreground outline-none hover:text-foreground focus-ring',
            wrap ? 'text-base' : 'text-sm'
          )}
        >
          <Archive className={wrap ? 'size-4' : 'size-3.5'} />
          Archived
          <span className="text-xs font-normal tabular-nums">{items.length}</span>
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
        </button>
      </h3>
      {open && (
        <div
          ref={wrap ? undefined : fade}
          className={cn(
            wrap
              ? 'grid grid-cols-[repeat(auto-fill,13.5rem)] gap-3'
              : 'scroll-fade -mx-3 flex gap-2 overflow-x-auto px-3'
          )}
        >
          <ShelfTiles tiles={tiles} onOpenArtifact={onOpenArtifact} onOpenRepo={() => undefined} />
        </div>
      )}
    </section>
  )
}
