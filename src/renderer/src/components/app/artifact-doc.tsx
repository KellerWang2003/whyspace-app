import { ArtifactPicture } from '@/components/app/artifact-picture'
import { Markdown } from '@/components/app/markdown'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { DocVersion } from '@/lib/workspace'
import { startsWithTitle, useDocText, useVersionText, type DocText } from '@/app/artifact-doc'
import { accentOf, onDay, savedByOf } from '@/app/artifact-model'
import type { Item } from '@/app/work'

// A doc kept in Whyspace, laid out (Keller, Nov 23): what AI tools save, pasted text and .md uploads.
// - On a card, its real first lines at half size on a paper page, instead of a drawing of a page.
// - In the drawer, the whole doc at reading size in the preview, to scroll.
// - Opened, the whole doc in the overlay's column (DocReader), at its newest version or an older one.

function Lines({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3', className)} aria-label="Loading">
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-2/3" />
      <Skeleton className="mt-3 h-4 w-1/3" />
      <Skeleton className="h-3.5 w-10/12" />
      <Skeleton className="h-3.5 w-3/4" />
    </div>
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

// A doc's words in each state: lines while they load, the reason and Try again when they won't, or "This doc is
// empty."
export function DocBody({ doc, className }: { doc?: DocText; className?: string }) {
  if (!doc || doc.state === 'loading') return <Lines className={className} />
  if (doc.state === 'error') return <Failed reason={doc.reason} retry={doc.retry} />
  return doc.text.trim() ? <Markdown text={doc.text} /> : <Empty />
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
// An older version says so above it, with the way back to the newest.
export function DocReader({
  artifact: a,
  version,
  onNewest
}: {
  artifact: Item
  // An older version to read instead of the newest.
  version?: DocVersion
  onNewest?: () => void
}) {
  const doc = useVersionText(a, version)
  const newest = a.versions?.[0]
  return (
    <article className="flex flex-col pt-4 pb-16">
      {version && newest && (
        <div className="mb-6 flex items-center gap-3 rounded-tray bg-tray py-2.5 pr-2.5 pl-4">
          <p className="min-w-0 flex-1 text-sm">
            You’re reading v{version.number}. {savedByOf(version)} saved it {onDay(version.at)}, and
            the newest is v{newest.number}.
          </p>
          {onNewest && (
            <Button size="sm" variant="outline" className="shrink-0" onClick={onNewest}>
              Read the newest
            </Button>
          )}
        </div>
      )}
      {!(doc?.state === 'ready' && startsWithTitle(doc.text)) && (
        <h1 className="mb-3 type-title">{a.name}</h1>
      )}
      <DocBody doc={doc} className="pt-2" />
    </article>
  )
}
