import type { ReactNode } from 'react'
import { ArtifactPicture } from '@/components/app/artifact-picture'
import { Markdown } from '@/components/app/markdown'
import { PersonAvatar } from '@/components/app/person'
import { ToolLogo } from '@/components/app/tool-logo'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Bloom, useArrived } from '@/components/brand/bloom'
import { cn } from '@/lib/utils'
import type { DocVersion } from '@/lib/workspace'
import {
  markAdded,
  startsWithTitle,
  useDocText,
  useVersionText,
  type DocText
} from '@/app/artifact-doc'
import { accentOf, savedByOf, versionWhen } from '@/app/artifact-model'
import type { Item } from '@/app/work'

// A doc kept in Whyspace, laid out (Keller, Nov 23): what AI tools save, pasted text and .md uploads.
// - On a card, its real first lines at half size on a paper page, instead of a drawing of a page.
// - In the drawer, the whole doc at reading size in the preview, to scroll.
// - Opened, the whole doc in the overlay's column (DocReader), at its newest version or an older one.

function Lines({ className }: { className?: string }) {
  return (
    <Bloom className={cn('flex flex-col gap-3', className)} aria-label="Loading">
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-2/3" />
      <Skeleton className="mt-3 h-4 w-1/3" />
      <Skeleton className="h-3.5 w-10/12" />
      <Skeleton className="h-3.5 w-3/4" />
    </Bloom>
  )
}

function Failed({ reason, retry }: { reason: string; retry: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-sm text-muted-foreground">{reason}</p>
      <Button size="sm" variant="outline" onClick={retry}>
        Try again
      </Button>
    </div>
  )
}

const Empty = () => <p className="text-sm text-muted-foreground">This doc is empty.</p>

// A doc's words in each state: painted lines while they load (components/brand/bloom.tsx), the reason and Try again when they won't, or "This doc is
// empty."
// `previous` is the version before it, to shade what this one added.
export function DocBody({
  doc,
  previous,
  className
}: {
  doc?: DocText
  previous?: string
  className?: string
}) {
  // The words settle in as the painted lines lift, only when they had to load.
  const arrived = useArrived(!doc || doc.state === 'loading')
  if (!doc || doc.state === 'loading') return <Lines className={className} />
  if (doc.state === 'error') return <Failed reason={doc.reason} retry={doc.retry} />
  if (!doc.text.trim()) return <Empty />
  const settle = arrived ? 'bloom-settle' : undefined
  return previous == null ? (
    <Markdown text={doc.text} className={settle} />
  ) : (
    <Markdown data-doc-changes text={doc.text} plugins={[markAdded(previous)]} className={settle} />
  )
}

// The picture on the tray. A card falls back to the drawing of a page while the file loads or when it won't.
export function DocPicture({ artifact: a, interactive }: { artifact: Item; interactive: boolean }) {
  const doc = useDocText(a)
  if (!interactive) {
    if (doc?.state !== 'ready') return <ArtifactPicture artifact={a} accent={accentOf(a)} />
    return (
      <div className="absolute inset-x-5 top-7 -bottom-4 overflow-hidden rounded-picture bg-paper px-4 pt-4">
        {doc.text.trim() ? (
          <Markdown text={doc.text} className="[zoom:var(--artifact-doc-zoom)]" aria-hidden />
        ) : (
          <Empty />
        )}
      </div>
    )
  }
  return (
    <div className="h-full overflow-y-auto rounded-picture bg-paper px-6 pt-12 pb-6">
      <DocBody doc={doc} />
    </div>
  )
}

// The whole doc, opened: in the middle of the overlay, with its name as the title unless the text starts with one.
// An older version (Keller, Nov 24) says whose it is and when above it, with Restore and the way back to the newest,
// and shades what it added to the version before it.
export function DocReader({
  artifact: a,
  version,
  onNewest,
  onRestore,
  children
}: {
  artifact: Item
  // An older version to read instead of the newest.
  version?: DocVersion
  onNewest?: () => void
  // Saves this older version's text as the newest. Only for a doc that can be typed in.
  onRestore?: (text: string) => void
  // What goes under its name, like what it was built from.
  children?: ReactNode
}) {
  const doc = useVersionText(a, version)
  const before = version && a.versions?.find((v) => v.number === version.number - 1)
  const previous = useVersionText(a, before)
  const ready = doc?.state === 'ready' ? doc.text : undefined
  return (
    <article className="flex flex-col pt-4 pb-16">
      {version && (
        <div className="mb-6 flex items-center gap-3 rounded-tray bg-tray py-2 pr-2 pl-3">
          <VersionFace version={version} on="tray" />
          <p className="min-w-0 flex-1 truncate text-sm">
            v{version.number} · {savedByOf(version)} · {versionWhen(version.at)}
          </p>
          {onRestore && (
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0"
              disabled={ready == null}
              onClick={() => ready != null && onRestore(ready)}
            >
              Restore
            </Button>
          )}
          {onNewest && (
            <Button size="sm" variant="outline" className="shrink-0" onClick={onNewest}>
              Back to newest
            </Button>
          )}
        </div>
      )}
      {!(ready != null && startsWithTitle(ready)) && <h1 className="mb-3 type-title">{a.name}</h1>}
      {children}
      <DocBody
        doc={doc}
        previous={before && previous?.state === 'ready' ? previous.text : undefined}
        className="pt-2"
      />
    </article>
  )
}

// Who saved a version: their face, with the AI tool's logo on a small disc at its corner when a tool saved it.
// `on` is the surface it sits on: a face with no photo takes the other fill, so its circle shows on either.
export function VersionFace({
  version: v,
  live = false,
  on = 'paper',
  className
}: {
  version: Pick<DocVersion, 'by' | 'tool'>
  live?: boolean
  on?: 'paper' | 'tray'
  className?: string
}) {
  const fill = on === 'tray' ? 'bg-paper' : 'bg-muted'
  return (
    <span className={cn('relative flex shrink-0', className)}>
      {v.by ? (
        <PersonAvatar
          id={v.by}
          className={cn(
            'size-6',
            on === 'tray' && '[&_[data-slot=avatar-fallback]]:bg-paper',
            live && 'ring-2 ring-foreground ring-offset-1 ring-offset-tray'
          )}
        />
      ) : (
        <span className={cn('size-6 rounded-full', fill)} />
      )}
      {v.tool && (
        <span
          className={cn(
            'absolute -right-1 -bottom-1 flex size-3.5 items-center justify-center rounded-full',
            on === 'tray' ? 'bg-tray' : 'bg-paper'
          )}
        >
          <ToolLogo tool={v.tool} className="size-2.5" />
        </span>
      )}
    </span>
  )
}
