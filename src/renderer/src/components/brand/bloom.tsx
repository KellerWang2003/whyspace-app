import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactEventHandler
} from 'react'
import { cn } from '@/lib/utils'
import { softenEdge } from '@/components/brand/paint-filter'

/* Loading, painted (Keller, Dec 2). Whole pages and the parts of a page that wait show a skeleton: placeholders where
   the content will land, the same for every project, painted in a gray-green wash. A drop lands in each one and spreads
   with a feathered edge, the pigment pooling a little darker toward the front, then dries. While it waits, water seems
   to pass over the paper and lift a little pigment. Your Bobbin's writing paints its lines left to right instead.
   Pictures (covers, photos) develop through a bloom when they arrive. Small spots keep the thread loop (ribbons.tsx).

   How: <Bloom> finds the <Skeleton>s inside it, paints them once with the watercolor filter into a bitmap, and reveals
   that bitmap with masks on a canvas, so nothing filtered animates. Reduced motion: the painted skeleton shows at once
   and stays still. The wash colors are --color-skeleton and --color-skeleton-wet (styles/globals.css). */

export type BloomMode = 'bloom' | 'write'

type Block = { x: number; y: number; w: number; h: number; r: [number, number, number, number] }
type Meta = { at: number; ph: [number, number, number]; j: number }

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const outCubic = (p: number) => 1 - (1 - p) ** 3
const inOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2)
// Room around each placeholder for the filter's rough edge.
const PAD = 4
// A drop takes this long to fill its placeholder; the water starts passing once the last one has.
const BLOOM_S = 0.8
// The feathered edge: the outline drawn a little bigger, fainter each step out.
const FEATHER: [number, number][] = [
  [1.09, 0.15],
  [1.05, 0.35],
  [1.02, 0.65],
  [1, 1]
]

function colors(el: Element) {
  const css = getComputedStyle(el)
  return {
    fill: css.getPropertyValue('--color-skeleton').trim() || '#e2e5dc',
    wet: css.getPropertyValue('--color-skeleton-wet').trim() || '#b9bfae'
  }
}

function rgba(hex: string, a: number) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

// The app's watercolor filter (paint.tsx), tuned for small shapes: a gently rough edge, pigment pooling and lifting,
// granulation and a fine darker rim. Its area is the picture's own, a little bigger for the rough edge: Safari (and
// every browser on an iPhone) draws nothing at all when a filter's area is far bigger than what it paints.
const filterFor = (w: number, h: number): string =>
  `<filter id="p" filterUnits="userSpaceOnUse" x="-20" y="-20" width="${Math.ceil(w) + 40}" height="${Math.ceil(h) + 40}" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="3" result="en"/>
<feDisplacementMap in="SourceGraphic" in2="en" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="cut"/>
${softenEdge(0.4)}
<feTurbulence type="fractalNoise" baseFrequency="0.006 0.01" numOctaves="4" seed="14" result="ln"/>
<feColorMatrix in="ln" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.7 0.87" result="poolMask"/>
<feComposite in="shape" in2="poolMask" operator="in" result="pool"/>
<feBlend in="pool" in2="shape" mode="multiply" result="pooled"/>
<feColorMatrix in="ln" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.5 -0.73" result="lt"/>
<feComposite in="lt" in2="shape" operator="in" result="lift"/>
<feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="26" result="gn"/>
<feColorMatrix in="gn" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.63 0.343" result="grMask"/>
<feComposite in="shape" in2="grMask" operator="in" result="gr"/>
<feMorphology in="shape" operator="erode" radius="1.2" result="er"/>
<feGaussianBlur in="er" stdDeviation="1.6" result="erb"/>
<feComposite in="shape" in2="erb" operator="out" result="rimMask"/>
<feComponentTransfer in="rimMask" result="rimSoft"><feFuncA type="linear" slope="0.7"/></feComponentTransfer>
<feMerge result="body"><feMergeNode in="pooled"/><feMergeNode in="lift"/></feMerge>
<feBlend in="gr" in2="body" mode="multiply" result="grained"/>
<feBlend in="rimSoft" in2="grained" mode="multiply"/>
</filter>`

function pathOf({ x, y, w, h, r: [a, b, c, d] }: Block) {
  return `M${x + a} ${y}H${x + w - b}Q${x + w} ${y} ${x + w} ${y + b}V${y + h - c}Q${x + w} ${y + h} ${x + w - c} ${y + h}H${x + d}Q${x} ${y + h} ${x} ${y + h - d}V${y + a}Q${x} ${y} ${x + a} ${y}Z`
}

// The painted placeholders as an SVG, at the screen's pixel density.
function paintedSvg(blocks: Block[], w: number, h: number, fill: string, scale: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w * scale)}" height="${Math.ceil(h * scale)}" viewBox="0 0 ${w} ${h}">${filterFor(w, h)}<g filter="url(#p)" fill="${fill}">${blocks.map((b) => `<path d="${pathOf(b)}"/>`).join('')}</g></svg>`
}

// Whether the paint landed in the middle of a placeholder. A browser that won't say (it can't read the picture back)
// is taken at its word.
function paintedAt(ctx: Ctx | null, b: Block, k: number): boolean {
  if (!ctx) return false
  try {
    const x = Math.floor((b.x + b.w / 2) * k),
      y = Math.floor((b.y + b.h / 2) * k)
    return ctx.getImageData(x, y, 1, 1).data[3] > 0
  } catch {
    return true
  }
}

function loadImage(svg: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  })
}

// Every replay paints the same: the drops' outlines come from the placeholder's place, not chance.
function metaFor(b: Block, i: number, W: number, H: number, mode: BloomMode): Meta {
  let s = (Math.round(b.x) * 73856093) ^ (Math.round(b.y) * 19349663) ^ (i * 83492791)
  const rnd = () => ((s = (s * 16807 + 11) % 2147483647), (s & 0xffff) / 0xffff)
  const ph: [number, number, number] = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28]
  // Reading order: top to bottom, a little left to right. Writing goes line by line.
  const at =
    mode === 'write' ? 0.25 + i * 0.85 : 0.08 + (b.y / H) * 0.6 + (b.x / W) * 0.2 + rnd() * 0.08
  return { at, ph, j: rnd() }
}

// The part of the page a placeholder can be seen in: whatever clips it on the way up (a row that scrolls sideways, a
// card that hides what overflows), so the paint shows only what the page itself shows.
function clipOf(el: HTMLElement, root: HTMLElement, clips: Map<Element, DOMRect | null>) {
  let l = -Infinity,
    t = -Infinity,
    r = Infinity,
    b = Infinity
  for (let at = el.parentElement; at; at = at.parentElement) {
    let box = clips.get(at)
    if (box === undefined) {
      const css = getComputedStyle(at)
      box =
        css.overflowX !== 'visible' || css.overflowY !== 'visible'
          ? at.getBoundingClientRect()
          : null
      clips.set(at, box)
    }
    if (box) {
      l = Math.max(l, box.left)
      t = Math.max(t, box.top)
      r = Math.min(r, box.right)
      b = Math.min(b, box.bottom)
    }
    if (at === root) break
  }
  return { l, t, r, b }
}

function measure(root: HTMLElement): { blocks: Block[]; w: number; h: number } {
  const box = root.getBoundingClientRect()
  const blocks: Block[] = []
  const clips = new Map<Element, DOMRect | null>()
  root.querySelectorAll<HTMLElement>('[data-slot="skeleton"]').forEach((el) => {
    const full = el.getBoundingClientRect()
    if (full.width < 1 || full.height < 1) return
    const c = clipOf(el, root, clips)
    const left = Math.max(full.left, c.l),
      top = Math.max(full.top, c.t),
      right = Math.min(full.right, c.r),
      bottom = Math.min(full.bottom, c.b)
    if (right - left < 1 || bottom - top < 1) return
    const css = getComputedStyle(el)
    const cap = Math.min(right - left, bottom - top) / 2
    // A corner that's cut off is square, like the page shows it.
    const rad = (v: string, cut: boolean) => (cut ? 0 : Math.min(parseFloat(v) || 0, cap))
    const cutL = left > full.left,
      cutT = top > full.top,
      cutR = right < full.right,
      cutB = bottom < full.bottom
    blocks.push({
      x: left - box.left,
      y: top - box.top,
      w: right - left,
      h: bottom - top,
      r: [
        rad(css.borderTopLeftRadius, cutT || cutL),
        rad(css.borderTopRightRadius, cutT || cutR),
        rad(css.borderBottomRightRadius, cutB || cutR),
        rad(css.borderBottomLeftRadius, cutB || cutL)
      ]
    })
  })
  return { blocks, w: box.width, h: box.height }
}

type Ctx = CanvasRenderingContext2D

function blit(ctx: Ctx, src: CanvasImageSource, k: number, b: Block) {
  ctx.drawImage(
    src,
    (b.x - PAD) * k,
    (b.y - PAD) * k,
    (b.w + 2 * PAD) * k,
    (b.h + 2 * PAD) * k,
    b.x - PAD,
    b.y - PAD,
    b.w + 2 * PAD,
    b.h + 2 * PAD
  )
}

// A drop's soft, uneven outline at radius R. It returns where the drop landed.
function outline(ctx: Ctx, b: Block, m: Meta, R: number, p: number, grow: number) {
  const cx = b.x + Math.min(b.w * 0.28, 14 + m.j * 10),
    cy = b.y + b.h / 2
  ctx.beginPath()
  for (let k = 0; k <= 40; k++) {
    const a = (k / 40) * Math.PI * 2
    const n =
      0.5 * Math.sin(3 * a + m.ph[0]) +
      0.3 * Math.sin(5 * a + m.ph[1]) +
      0.2 * Math.sin(9 * a + m.ph[2])
    const rad = R * grow * (1 + 0.12 * n * (1 - p))
    const px = cx + Math.cos(a) * rad,
      py = cy + Math.sin(a) * rad
    if (k) ctx.lineTo(px, py)
    else ctx.moveTo(px, py)
  }
  ctx.closePath()
  return [cx, cy] as const
}

function bloomOne(
  ctx: Ctx,
  bm: CanvasImageSource,
  k: number,
  b: Block,
  m: Meta,
  t: number,
  wet: string
) {
  const p = clamp((t - m.at) / BLOOM_S)
  if (p <= 0) return
  if (p >= 1 && t - m.at > BLOOM_S + 1.3) return blit(ctx, bm, k, b)
  const land = Math.min(b.w * 0.28, 14 + m.j * 10)
  const R = outCubic(p) * Math.hypot(Math.max(land, b.w - land), b.h / 2) * 1.3
  if (p >= 1) blit(ctx, bm, k, b)
  else
    for (const [grow, alpha] of FEATHER) {
      ctx.save()
      outline(ctx, b, m, R, p, grow)
      ctx.clip()
      ctx.globalAlpha = alpha
      blit(ctx, bm, k, b)
      ctx.restore()
    }
  // Wet pigment: a deposit where the drop landed, pooling toward the spreading edge, drying away.
  const damp = 1 - clamp((t - m.at - BLOOM_S * 0.62) / 0.8)
  if (damp <= 0) return
  ctx.save()
  const [cx, cy] = outline(ctx, b, m, R, p, 1.1)
  ctx.clip()
  ctx.globalCompositeOperation = 'source-atop'
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(R * 1.08, 1))
  g.addColorStop(0, rgba(wet, 0.32 * (1 - p * 0.7) * damp))
  g.addColorStop(0.45, rgba(wet, 0.04 * damp))
  g.addColorStop(0.78, rgba(wet, 0.16 * damp))
  g.addColorStop(0.94, rgba(wet, 0.34 * damp))
  g.addColorStop(1, rgba(wet, 0))
  ctx.fillStyle = g
  ctx.fillRect(b.x - PAD, b.y - PAD, b.w + 2 * PAD, b.h + 2 * PAD)
  ctx.restore()
}

// Writing: the line is painted left to right with a soft wet head, at the pace of writing.
function writeOne(
  ctx: Ctx,
  bm: CanvasImageSource,
  k: number,
  b: Block,
  m: Meta,
  t: number,
  wet: string
) {
  const dur = 0.7 + b.w / 600
  const p = clamp((t - m.at) / dur)
  if (p <= 0) return
  if (p >= 1 && t - m.at > dur + 0.7) return blit(ctx, bm, k, b)
  const head = b.x - 3 + (b.w + 8) * inOut(p)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(b.x - PAD, b.y - PAD)
  const steps = Math.max(3, Math.round(b.h / 2))
  for (let i = 0; i <= steps; i++) {
    const bristle =
      p < 1 ? Math.sin(i * 2.3 + m.ph[0]) * 2.2 + Math.sin(i * 5.1 + m.ph[1]) * 1.1 : 8
    ctx.lineTo(head + bristle, b.y - PAD + ((b.h + 2 * PAD) * i) / steps)
  }
  ctx.lineTo(b.x - PAD, b.y + b.h + PAD)
  ctx.closePath()
  ctx.clip()
  blit(ctx, bm, k, b)
  const damp = 1 - clamp((t - m.at - dur) / 0.7)
  if (damp > 0) {
    const g = ctx.createLinearGradient(head - 60, 0, head + 2, 0)
    g.addColorStop(0, rgba(wet, 0))
    g.addColorStop(1, rgba(wet, 0.32 * damp))
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = g
    ctx.fillRect(b.x - PAD, b.y - PAD, b.w + 2 * PAD, b.h + 2 * PAD)
  }
  ctx.restore()
}

// While it waits: water passing over the paper, lifting a little pigment where there is some (the mockup's pass,
// Keller, Dec 3), from the top left, behind the drops.
const LIFT_S = 2.6
const LIFT_FROM = 1
function lift(ctx: Ctx, t: number, from: number, w: number, h: number, paper: string) {
  if (t < from) return
  const u = ((t - from) % LIFT_S) / LIFT_S
  const r = Math.max(Math.max(w, h) * 0.26, 120)
  const gx = -r + u * (w + 2 * r),
    gy = h * 0.13 + u * h * 0.67
  const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r)
  g.addColorStop(0, rgba(paper, 0.75))
  g.addColorStop(1, rgba(paper, 0))
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  ctx.globalAlpha = clamp((t - from) * 2)
  ctx.fillStyle = g
  ctx.fillRect(gx - r, gy - r, 2 * r, 2 * r)
  ctx.restore()
}

/** A painted skeleton: put <Skeleton>s inside, laid out where the content will land. `write` paints them one after
 *  another, left to right, for your Bobbin writing. */
export function Bloom({
  mode = 'bloom',
  className,
  children,
  ...props
}: { mode?: BloomMode } & ComponentProps<'div'>) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // Off when the browser can't paint it: the placeholders keep their flat wash instead.
  const [on, setOn] = useState(true)

  useLayoutEffect(() => {
    const el = root.current,
      cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!el || !cv || !ctx) return
    const still = reduced()
    // The drops start landing once the paint is ready, so none arrives halfway through.
    let start = 0
    let raf = 0,
      dead = false,
      version = 0
    let painted: {
      bm: HTMLCanvasElement
      dry: HTMLCanvasElement
      done: boolean[]
      blocks: Block[]
      metas: Meta[]
      w: number
      h: number
      k: number
      end: number
    } | null = null
    const { wet } = colors(el)
    const paper = getComputedStyle(el).getPropertyValue('--color-paper').trim() || '#fdfdfc'

    const frame = (now: number) => {
      raf = 0
      if (dead || !painted) return
      const { bm, dry, done, blocks, metas, w, h, k, end } = painted
      if (!start) start = now
      const t = still ? Infinity : (now - start) / 1000
      // Each frame draws what has dried in one go and works only on the drops still moving.
      const dctx = dry.getContext('2d')
      blocks.forEach((b, i) => {
        if (done[i] || !dctx) return
        const m = metas[i]
        const settled =
          still || t - m.at > (mode === 'write' ? 0.7 + b.w / 600 + 0.7 : BLOOM_S + 1.3)
        if (!settled) return
        done[i] = true
        dctx.setTransform(k, 0, 0, k, 0, 0)
        blit(dctx, bm, k, b)
      })
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.drawImage(dry, 0, 0)
      ctx.setTransform(k, 0, 0, k, 0, 0)
      blocks.forEach((b, i) => {
        if (done[i]) return
        if (mode === 'write') writeOne(ctx, bm, k, b, metas[i], t, wet)
        else bloomOne(ctx, bm, k, b, metas[i], t, wet)
      })
      if (still) return
      lift(ctx, t, end, w, h, paper)
      raf = requestAnimationFrame(frame)
    }

    const paint = async () => {
      const mine = ++version
      const { blocks, w, h } = measure(el)
      if (!w || !h) return
      // Sharp up to 2x, but a whole window paints at most ~3 million pixels so it's ready quickly.
      const k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3e6 / (w * h)))
      cv.width = Math.ceil(w * k)
      cv.height = Math.ceil(h * k)
      cv.style.width = `${w}px`
      cv.style.height = `${h}px`
      try {
        const img = await loadImage(paintedSvg(blocks, w, h, colors(el).fill, k))
        await img.decode().catch(() => undefined)
        if (dead || mine !== version) return
        // The filtered picture becomes plain pixels once, so drawing from it each frame is a copy, not a repaint.
        const bm = document.createElement('canvas')
        bm.width = cv.width
        bm.height = cv.height
        const bctx = bm.getContext('2d')
        bctx?.drawImage(img, 0, 0, bm.width, bm.height)
        // A browser that couldn't paint it leaves the picture empty: the placeholders keep their flat wash instead
        // of showing nothing.
        if (blocks.length && !paintedAt(bctx, blocks[0], k)) {
          setOn(false)
          return
        }
        const dry = document.createElement('canvas')
        dry.width = cv.width
        dry.height = cv.height
        const metas = blocks.map((b, i) => metaFor(b, i, w, h, mode))
        // The water starts passing once the drops at the top left have landed, not the last of them, so it shows
        // even when the page arrives soon. Writing waits for its last line.
        const last = metas.reduce(
          (m, x, i) => Math.max(m, x.at + (mode === 'write' ? 0.7 + blocks[i].w / 600 : BLOOM_S)),
          0
        )
        const end = mode === 'write' ? last : Math.min(LIFT_FROM, last)
        painted = { bm, dry, done: blocks.map(() => false), blocks, metas, w, h, k, end }
        if (!raf) raf = requestAnimationFrame(frame)
      } catch {
        if (!dead) setOn(false)
      }
    }

    // It measures once the page has settled (a narrow window lays out a second time), and again whenever the page or
    // a placeholder changes size, carrying on where the motion was.
    let pending = 0
    const schedule = () => {
      if (!pending)
        pending = requestAnimationFrame(() => {
          pending = 0
          void paint()
        })
    }
    const ro = new ResizeObserver(schedule)
    ro.observe(el)
    el.querySelectorAll('[data-slot="skeleton"]').forEach((s) => ro.observe(s))
    return () => {
      dead = true
      ro.disconnect()
      if (raf) cancelAnimationFrame(raf)
      if (pending) cancelAnimationFrame(pending)
    }
  }, [mode])

  return (
    <div
      ref={root}
      data-bloom={on ? '' : undefined}
      aria-busy="true"
      className={cn('relative isolate', className)}
      {...props}
    >
      {children}
      {on && (
        <canvas
          ref={canvas}
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 z-50"
        />
      )}
    </div>
  )
}

/* ---------- pictures ---------- */

// One painted wash, as a CSS background for a picture's place while it loads.
let washCache: { fill: string; url: string } | null = null
function washBackground(el: Element) {
  const { fill } = colors(el)
  if (washCache?.fill !== fill) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 180" preserveAspectRatio="none">${filterFor(480, 180)}<rect x="-8" y="-8" width="496" height="196" fill="${fill}" filter="url(#p)"/></svg>`
    washCache = { fill, url: `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")` }
  }
  return washCache.url
}

// A picture that arrives sooner than this came from the browser's cache: no bloom for it.
const QUICK_MS = 150

/** A picture that develops through a bloom when it arrives. Until then its place holds the painted wash (`wash`, on by
 *  default; avatars keep their own fill). A picture the browser already had shows at once. `className` sizes the
 *  frame and the picture covers it; a frame that takes the picture's own size can give its wait a size with
 *  `data-waiting:`. */
export function BloomImage({
  src,
  alt,
  className,
  imgClassName,
  wash = true,
  onError,
  ...props
}: {
  src: string
  alt: string
  className?: string
  imgClassName?: string
  wash?: boolean
  onError?: ReactEventHandler<HTMLImageElement>
} & Omit<ComponentProps<'img'>, 'src' | 'alt' | 'className' | 'onError'>) {
  const frame = useRef<HTMLSpanElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const [state, setState] = useState<'waiting' | 'done' | 'failed'>('waiting')
  const [bg, setBg] = useState<string>()
  const [seen, setSeen] = useState(src)
  if (seen !== src) {
    setSeen(src)
    setState('waiting')
  }

  // A picture the browser already has, or gets back from its cache in a moment, just shows: only a real wait
  // brings the wash and the bloom.
  const born = useRef(0)
  useLayoutEffect(() => {
    const el = img.current
    born.current = performance.now()
    if (!el) return
    if (el.complete && el.naturalWidth > 0) return setState('done')
    if (!wash) return
    const later = setTimeout(() => frame.current && setBg(washBackground(frame.current)), QUICK_MS)
    return () => clearTimeout(later)
  }, [src, wash])

  const develop = () => {
    const el = img.current
    if (!el || state === 'done') return
    if (performance.now() - born.current < QUICK_MS) return setState('done')
    if (reduced()) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'linear' })
      return setState('done')
    }
    // A drop lands a little left of center and spreads; a second, slower pool keeps the edge uneven.
    const t0 = performance.now(),
      dur = 1000
    const hide = 'linear-gradient(transparent, transparent)'
    el.style.maskImage = hide
    el.style.webkitMaskImage = hide
    const step = (now: number) => {
      const p = clamp((now - t0) / dur),
        e = outCubic(p)
      const r1 = e * 150,
        r2 = clamp(e * 1.1 - 0.1) * 120
      const m = `radial-gradient(circle at 30% 55%, black ${r1 * 0.82}%, transparent ${r1}%), radial-gradient(circle at 72% 35%, black ${r2 * 0.8}%, transparent ${r2}%)`
      el.style.maskImage = m
      el.style.webkitMaskImage = m
      if (p < 1) requestAnimationFrame(step)
      else {
        el.style.maskImage = ''
        el.style.webkitMaskImage = ''
        setState('done')
      }
    }
    requestAnimationFrame(step)
  }

  const style: CSSProperties | undefined =
    bg && state === 'waiting' ? { backgroundImage: bg, backgroundSize: '100% 100%' } : undefined
  return (
    <span
      ref={frame}
      data-waiting={state === 'waiting' ? '' : undefined}
      className={cn('relative block overflow-hidden', className)}
      style={style}
    >
      <img
        ref={img}
        src={src}
        alt={alt}
        draggable={false}
        onLoad={develop}
        onError={(e) => {
          // A picture that won't load drops the wash, and its place goes back to what the page does about it.
          setState('failed')
          onError?.(e)
        }}
        className={cn('size-full object-cover', imgClassName)}
        {...props}
      />
    </span>
  )
}

/** The painted wash a picture's place holds while it loads, on its own (the Components page). */
export function PaintedWash({ className }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [bg, setBg] = useState<string>()
  useLayoutEffect(() => {
    if (ref.current) setBg(washBackground(ref.current))
  }, [])
  return (
    <span
      ref={ref}
      className={cn('block', className)}
      style={bg ? { backgroundImage: bg, backgroundSize: '100% 100%' } : undefined}
    />
  )
}

/** True once something that was waiting has arrived, so it can settle in (`bloom-settle` in globals.css) only then,
 *  not each time it shows. */
export function useArrived(waiting: boolean): boolean {
  const [was, setWas] = useState(waiting)
  const [arrived, setArrived] = useState(false)
  if (was !== waiting) {
    setWas(waiting)
    setArrived(was && !waiting)
  }
  return arrived
}
