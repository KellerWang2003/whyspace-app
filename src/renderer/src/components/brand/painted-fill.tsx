import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { handPath } from '@/components/brand/hand'
import { Paint } from '@/components/brand/paint'
import { paintFilterMarkup, type PaintLevel } from '@/components/brand/paint-filter'

/* A watercolor wash painted once into a picture, then shown as that picture (Keller, Dec 5: iPhone browsers).
   A live SVG filter is painted again each time the page around it repaints, and Safari, like every browser on an
   iPhone, paints filters slowly, so a big wash made opening the nav and swiping stall there. The picture comes out of
   the same filter at the screen's sharpness (up to 2x: a wash is soft), and each one is kept for the session, so the
   next time it shows is instant. A browser that can't paint it into a picture keeps the live filter. */

type Spec = {
  color: string
  seed: number
  radius: number
  wobble: number
  bleed: number
  level: PaintLevel
}

// Each painted picture, by what it's painted from: its address once it's ready, null when it couldn't be painted.
const done = new Map<string, string | null>()
const waiting = new Map<string, Promise<string | null>>()
// One at a time, a moment apart, so painting them never holds up a frame for long.
let queue: Promise<unknown> = Promise.resolve()

// How long a new size has to hold before the wash is painted again at it (below).
const SETTLE_MS = 250

const keyOf = (s: Spec, w: number, h: number, k: number) =>
  [s.color, s.seed, s.radius, s.wobble, s.bleed, s.level, w, h, k].join('|')

const pathOf = (s: Spec, w: number, h: number) =>
  handPath(
    [
      [-s.bleed, -s.bleed],
      [w + s.bleed, -s.bleed],
      [w + s.bleed, h + s.bleed],
      [-s.bleed, h + s.bleed]
    ],
    { seed: s.seed, radius: s.radius, wobble: s.wobble }
  )

function paintOnce(s: Spec, w: number, h: number, k: number): Promise<string | null> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w * k)}" height="${Math.ceil(h * k)}" viewBox="0 0 ${w} ${h}"><defs>${paintFilterMarkup('p', s.level, s.seed)}</defs><path fill="${s.color}" filter="url(#p)" d="${pathOf(s, w, h)}"/></svg>`
  const run = async (): Promise<string | null> => {
    await new Promise((r) => setTimeout(r, 0))
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    await img.decode()
    const cv = document.createElement('canvas')
    cv.width = Math.ceil(w * k)
    cv.height = Math.ceil(h * k)
    const ctx = cv.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, cv.width, cv.height)
    // The wash covers its whole box, so an empty middle means the browser didn't paint it.
    try {
      if (ctx.getImageData(cv.width >> 1, cv.height >> 1, 1, 1).data[3] === 0) return null
    } catch {
      // It won't say: take its word.
    }
    const blob = await new Promise<Blob | null>((r) => cv.toBlob(r))
    cv.width = cv.height = 0
    return blob ? URL.createObjectURL(blob) : null
  }
  const next = queue.then(run, run).catch(() => null)
  queue = next
  return next
}

/** A painted wash that fills its parent (which places it), its rough edge bleeding `bleed` past the box. A negative
 *  `bleed` keeps the edge inside, `-pad` from the box's sides. */
export function PaintedFill({
  color,
  seed,
  radius,
  wobble,
  bleed,
  level = 'painted',
  className,
  style
}: Partial<Spec> & { color: string; seed: number; className?: string; style?: CSSProperties }) {
  const spec: Spec = {
    color,
    seed,
    radius: radius ?? 20,
    wobble: wobble ?? 4,
    bleed: bleed ?? 30,
    level
  }
  const box = useRef<HTMLDivElement>(null)
  const [[w, h], setSize] = useState<[number, number]>([0, 0])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    // The first size paints at once. A new size waits until it has held for a moment: while the window is being
    // resized, a wash that follows it would paint a picture for every width it passes (each one ~100ms on the main
    // thread), which made resizing stall (Keller, Dec 6). Until then the last picture stretches to fit (`size-full`),
    // which a soft wash takes without showing it.
    let settle = 0
    let painted = false
    const ro = new ResizeObserver(([e]) => {
      const next: [number, number] = [
        Math.round(e.contentRect.width),
        Math.round(e.contentRect.height)
      ]
      window.clearTimeout(settle)
      if (!painted && next[0] > 0) {
        painted = true
        setSize(next)
      } else settle = window.setTimeout(() => setSize(next), SETTLE_MS)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      window.clearTimeout(settle)
    }
  }, [])
  const k = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2)
  const key = w > 0 ? keyOf(spec, w, h, k) : ''
  // What shows: the picture, nothing yet, or the live filter where a picture can't be painted.
  const [shown, setShown] = useState<{ key: string; src: string | null; fresh: boolean }>()
  const ready = done.get(key)
  const src = ready !== undefined ? ready : shown?.key === key ? shown.src : undefined
  useLayoutEffect(() => {
    if (!key || done.has(key)) return
    let live = true
    let job = waiting.get(key)
    if (!job) {
      job = paintOnce(spec, w, h, k).then((got) => {
        done.set(key, got)
        waiting.delete(key)
        return got
      })
      waiting.set(key, job)
    }
    void job.then((got) => live && setShown({ key, src: got, fresh: true }))
    return () => {
      live = false
    }
    // The key says everything the picture is painted from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <div
      ref={box}
      aria-hidden
      className={cn('pointer-events-none absolute inset-0', className)}
      style={style}
    >
      {w > 0 && src && (
        <img
          src={src}
          alt=""
          draggable={false}
          className={cn(
            'absolute inset-0 size-full',
            // One that had to be painted first comes in softly instead of popping in.
            shown?.key === key && shown.fresh && 'hifi-fade'
          )}
        />
      )}
      {w > 0 && src === null && (
        <svg width={w} height={h} className="absolute inset-0">
          <defs>
            <Paint id={`fill-${spec.seed}-${w}`} level={level} seed={seed} />
          </defs>
          <path fill={color} filter={`url(#fill-${spec.seed}-${w})`} d={pathOf(spec, w, h)} />
        </svg>
      )}
    </div>
  )
}
