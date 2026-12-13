import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { fileLink } from '@/lib/data'
import { useLocalFile, useUploadShare } from '@/app/uploads'
import type { Item } from '@/app/work'

// A video kept in Whyspace (Keller, Dec 13, picked B): its tile shows a frame of the video itself with a play disc and
// its length, and its overlay gives it the whole column at its own shape, with the browser's own controls. One
// uploading from here shows from the file on this computer at once, with how far the upload is.

type Source = { state: 'loading' } | { state: 'ready'; src: string } | { state: 'error' }

// Where the video plays from: the file on this computer when it was uploaded from here, or else an hour-long link to
// the stored one (lib/data.ts keeps links for most of their hour, so tiles and the overlay share one).
function useVideoSource(a: Item, attempt = 0): Source {
  const local = useLocalFile(a.id)
  const uploading = useUploadShare(a.id) !== undefined
  const [linked, setLinked] = useState<{ path: string; source: Source }>()
  const path = a.file
  useEffect(() => {
    if (local || uploading || !path) return
    let live = true
    fileLink(path).then(
      (src) => live && setLinked({ path, source: { state: 'ready', src } }),
      () => live && setLinked({ path, source: { state: 'error' } })
    )
    return () => {
      live = false
    }
  }, [local, uploading, path, attempt])
  if (local) return { state: 'ready', src: local }
  if (!path) return { state: 'error' }
  return linked?.path === path ? linked.source : { state: 'loading' }
}

const lengthOf = (s: number): string => {
  if (!Number.isFinite(s) || s <= 0) return ''
  const t = Math.round(s)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = String(t % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

// The play disc in the middle of the page, the same as the drawn video page's.
function PlayDisc() {
  return (
    <span className="absolute inset-0 flex items-center justify-center">
      <span className="flex size-(--artifact-page-play) items-center justify-center rounded-full bg-paper/90">
        <Play className="size-1/2 fill-foreground text-foreground" />
      </span>
    </span>
  )
}

// The tile's page: a frame a quarter of the way in (at most 5 seconds, past a fade-in or a title), the play disc, and
// its length in the bottom right corner (not on a row's small picture). While it loads, or when it can't, the page
// stays muted gray with the disc. While it uploads, a bar across the bottom says how far it is.
export function VideoFrame({ artifact: a, small = false }: { artifact: Item; small?: boolean }) {
  const source = useVideoSource(a)
  const share = useUploadShare(a.id)
  const [length, setLength] = useState('')
  const [shown, setShown] = useState(false)
  const seeking = useRef(false)
  return (
    <span data-video-frame className="relative flex size-full bg-muted">
      {source.state === 'ready' && (
        <video
          src={source.src}
          preload="metadata"
          muted
          playsInline
          disablePictureInPicture
          tabIndex={-1}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            setLength(lengthOf(v.duration))
            if (Number.isFinite(v.duration) && v.duration > 0) {
              seeking.current = true
              v.currentTime = Math.min(v.duration / 4, 5)
            }
          }}
          onSeeked={() => setShown(true)}
          onLoadedData={() => !seeking.current && setShown(true)}
          className={cn(
            'size-full object-cover transition-opacity',
            shown ? 'opacity-100' : 'opacity-0',
            shown && share !== undefined && 'opacity-60'
          )}
        />
      )}
      {share === undefined ? (
        <>
          <PlayDisc />
          {!small && length && (
            <span className="absolute right-(--artifact-page-gap) bottom-(--artifact-page-gap) rounded-sm bg-foreground/70 px-1 text-(length:--artifact-page-length) leading-normal font-medium text-paper tabular-nums">
              {length}
            </span>
          )}
        </>
      ) : (
        <span className="absolute inset-x-(--artifact-page-pad) bottom-(--artifact-page-pad) h-(--artifact-page-line) rounded-full bg-paper/80">
          <span
            className="block h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${Math.round(share * 100)}%` }}
          />
        </span>
      )}
    </span>
  )
}

// The overlay's player: the video across the column at its own shape, no taller than most of the window, with the
// browser's controls (play, time, volume, full screen). Loading is a gray box its shape; one still uploading says how
// far it is; one that won't load says so, with Try again.
export function VideoPlayer({ artifact: a }: { artifact: Item }) {
  const [attempt, setAttempt] = useState(0)
  const source = useVideoSource(a, attempt)
  const share = useUploadShare(a.id)
  const [broken, setBroken] = useState(false)
  const box =
    'flex aspect-video max-h-(--video-player-max-h) w-full items-center justify-center overflow-hidden rounded-artifact-preview'
  if (source.state === 'error' || broken)
    return (
      <div className={cn(box, 'flex-col gap-3 bg-tray text-sm text-muted-foreground')}>
        This video didn’t load.
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setBroken(false)
            setAttempt((n) => n + 1)
          }}
        >
          Try again
        </Button>
      </div>
    )
  if (source.state === 'loading') return <div className={cn(box, 'animate-pulse bg-tray')} />
  return (
    <div className="relative flex justify-center overflow-hidden rounded-artifact-preview bg-foreground">
      <video
        key={source.src}
        src={source.src}
        controls
        playsInline
        preload="metadata"
        controlsList="nodownload"
        onError={() => setBroken(true)}
        className="max-h-(--video-player-max-h) w-full"
      />
      {share !== undefined && (
        <span className="absolute top-3 left-3 rounded-full bg-paper px-2.5 py-1 text-xs tabular-nums">
          Uploading · {Math.round(share * 100)}%
        </span>
      )}
    </div>
  )
}
