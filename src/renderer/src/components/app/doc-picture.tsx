import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { BloomImage, PaintedWash } from '@/components/brand/bloom'
import { signedLinks } from '@/lib/data'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'

// Pictures in docs (Keller, Dec 6). A doc an AI tool saves keeps its pictures in Whyspace's doc-pictures
// store, and its text points at each one as pictures/<project>/<sha256>.<ext> (connector/src/pictures.ts).
// The store's rule shows them only to people in that project, through signed links like every file here.
// A picture from another site is never loaded: it would tell that site who opened the doc, so it shows as a
// quiet line that opens it in the browser.

export const DOC_PICTURES = 'doc-pictures'
const STORED = /^pictures\/([0-9a-f-]{36}\/[0-9a-f]{64}\.(png|jpg|webp|gif|svg))$/

/** The picture's path in the doc-pictures store, or null when it isn't one kept there. */
export const storedPicturePath = (src: string): string | null => STORED.exec(src)?.[1] ?? null

type Link = { state: 'loading' } | { state: 'ready'; url: string } | { state: 'error' }

function usePictureLink(path: string): Link {
  const [link, setLink] = useState<Link & { path: string }>({ path, state: 'loading' })
  useEffect(() => {
    let live = true
    signedLinks(DOC_PICTURES, [path]).then(
      (links) =>
        live &&
        setLink(
          links[path] ? { path, state: 'ready', url: links[path] } : { path, state: 'error' }
        ),
      () => live && setLink({ path, state: 'error' })
    )
    return () => {
      live = false
    }
  }, [path])
  return link.path === path ? link : { state: 'loading' }
}

const NoPicture = ({ children }: { children: string }) => (
  <span className="my-2 flex items-center gap-2 rounded-card-inner bg-muted px-3 py-2.5 type-caption text-muted-foreground">
    <ImageOff className="size-4 shrink-0" />
    {children}
  </span>
)

/** A picture kept in Whyspace: a painted wash while its link comes, then it blooms in. */
export function StoredPicture({
  path,
  alt,
  className
}: {
  path: string
  alt: string
  className?: string
}) {
  const link = usePictureLink(path)
  const drawing = path.endsWith('.svg')
  const [broken, setBroken] = useState(false)
  if (link.state === 'error' || broken)
    return <NoPicture>This picture couldn&apos;t load.</NoPicture>
  if (link.state === 'loading')
    return (
      <PaintedWash
        className={cn('my-2 h-40 w-full overflow-hidden rounded-card-inner', className)}
      />
    )
  return (
    <BloomImage
      src={link.url}
      alt={alt}
      title={alt || undefined}
      onError={() => setBroken(true)}
      className={cn(
        'my-2 max-w-full rounded-card-inner data-waiting:h-40 data-waiting:w-full',
        // A drawing has no size of its own: it takes the column's width.
        drawing ? 'w-full' : 'w-fit',
        className
      )}
      imgClassName={drawing ? 'h-auto w-full' : 'h-auto w-auto max-w-full'}
    />
  )
}

function hostOf(src: string): string | null {
  try {
    return new URL(src).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** A picture from another site: its words and where it lives, opened in the browser, never loaded here. */
export function OutsidePicture({ src, alt }: { src: string; alt: string }) {
  const host = hostOf(src)
  if (!host) return null
  return (
    <a
      href={src}
      onClick={(e) => {
        e.preventDefault()
        if (/^https?:/i.test(src)) platform.openExternal(src)
      }}
      className="my-2 flex items-center gap-2 rounded-card-inner bg-muted px-3 py-2.5 type-caption text-muted-foreground no-underline hover:text-foreground"
    >
      <ImageOff className="size-4 shrink-0" />
      <span className="min-w-0 truncate">
        {alt ? `${alt} · ` : ''}Picture on {host}
      </span>
    </a>
  )
}
