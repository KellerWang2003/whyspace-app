import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { PIGMENT } from './hand'
import { MAP_FULL, MAP_MAX, MARK_FLAT, PACE, PAINT_BOX, WORD } from './logo-art'
import paintForest from './logo-paint-forest.webp'
import paintPaper from './logo-paint-paper.webp'
import timeMap from './logo-time-map.png'

export { LogoRunOn as WhyspaceRunOn } from './logo-run-on'

// The Whyspace logo, one place for every use (painted w swap, Dec 3 2026; reference build "New logo in motion").
// - WhyspaceMark: the bare forest mark, inside our own UI (rail, overlay pill). `appear` has the pen write it.
// - WhyspaceIcon: the app icon tile, wherever we sit next to other apps (dock, browser tab, Slack, connectors).
// - WhyspaceLockup: the app icon + the name. Stacked (icon over the name) is the main one (sign-in, brand pages);
//   beside the name is secondary (landing header and footer).
// - WhyspaceRunOn: the w running on into 4 loops with the illustrations' thread texture. Logo animation only.
// The mark is a painted picture; at 32 px and under it draws as a flat vector trace so it stays crisp.
// Size everything with a width class; the height follows the artwork.

type Tone = 'forest' | 'paper' | 'ink' | 'current'
const PAINT = { forest: paintForest, paper: paintPaper }
// Flat colours: forest is the paint's middle tone, so the small trace reads as the same green.
const FLAT: Record<Tone, string> = {
  forest: '#4F6239',
  paper: PIGMENT.paper,
  ink: '#1E211B',
  current: 'currentColor'
}

// Geometry, in the 310-unit tile space. The mark's middle, and its optical nudge: 4 right and 5 down in a 310 box.
const [PX, PY, PW, PH] = PAINT_BOX
const MID = [155.9, 155.0]
const NUDGE = [4 / 310, 5 / 310]
const f2 = (n: number) => +n.toFixed(2)
// The bare mark's box: its paint with a little room, the mark nudged within it like it is in the tile.
const PAD = 3,
  BW = PW + 2 * PAD,
  BH = PH + 2 * PAD
const MARK_VIEWBOX = [PX - PAD - BW * NUDGE[0], PY - PAD - BH * NUDGE[1], BW, BH].map(f2).join(' ')
const placeIn = (scale: number) =>
  `translate(${155 + 310 * NUDGE[0]} ${155 + 310 * NUDGE[1]}) scale(${scale}) translate(${-MID[0]} ${-MID[1]})`

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Timing, in seconds, from the motion page (card A, leave D): the pen writes in 1.6s, holds, then unwrites.
const IN = 1.6,
  HOLD = 1.5,
  OUT = 0.9,
  GAP = 0.6
const easeIn = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x)
const LAST = PACE.length - 1
/** Where the pen is (an index along its middle line) a share k of the way through writing, at hand pace. */
function idxAt(k: number) {
  if (k <= 0) return 0
  if (k >= 1) return LAST
  let lo = 0,
    hi = LAST
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (PACE[m] < k) lo = m
    else hi = m
  }
  return lo + (k - PACE[lo]) / (PACE[hi] - PACE[lo])
}
// The time map holds, in red, when the pen reaches each painted pixel; this shows every pixel the pen has passed,
// rounded inside corners included, so they fill in as the second stroke goes by. TK sets how soft the edge is.
const TK = 1800
const headRow = (at: number) =>
  `0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  ${-TK} 0 0 0 ${(0.5 + TK * at).toFixed(3)}`

/** True while the element draws `limit` px wide or less (`share` scales its width to the part that matters). */
function useSmall<T extends Element>(limit = 32, share = 1) {
  const ref = useRef<T>(null)
  const [small, setSmall] = useState(true)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setSmall(el.getBoundingClientRect().width * share <= limit)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [limit, share])
  return [ref, small] as const
}

/** The mark itself, in tile space: paint, or the flat trace. `appear` writes it (once and holds, or `loop`:
 *  write, hold, unwrite, again; remount to replay). `still` (0 to 1) freezes the writing that far along. */
function Ink({
  tone,
  flat,
  appear = false,
  loop = false,
  still
}: {
  tone: Tone
  flat: boolean
  appear?: boolean
  loop?: boolean
  still?: number
}) {
  const id = 'ws-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const head = useRef<SVGFEColorMatrixElement>(null)
  const all = useRef<SVGRectElement>(null)
  const body = useRef<SVGGElement>(null)
  const pen = appear || still != null

  useEffect(() => {
    const h = head.current,
      a = all.current,
      b = body.current
    if (!pen || !h || !a || !b) return
    const draw = (i: number) => {
      b.style.visibility = i <= 0 ? 'hidden' : ''
      a.setAttribute('opacity', i + 1 >= MAP_FULL ? '1' : '0')
      h.setAttribute('values', headRow(Math.max(0, i + 1) / MAP_MAX))
    }
    if (still != null) return draw(idxAt(still))
    if (reduced()) return draw(LAST)
    draw(0)
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const t = (now - t0) / 1000
      const c = loop ? t % (IN + HOLD + OUT + GAP) : t
      if (c < IN) draw(idxAt(c / IN))
      else if (!loop || c < IN + HOLD) draw(LAST)
      else if (c < IN + HOLD + OUT) draw(idxAt(1 - easeIn((c - IN - HOLD) / OUT)))
      else draw(0)
      if (loop || c < IN) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [pen, loop, still])

  const art =
    flat || !(tone in PAINT) ? (
      <path d={MARK_FLAT} fill={FLAT[tone]} fillRule="evenodd" />
    ) : (
      <image
        href={PAINT[tone as keyof typeof PAINT]}
        x={PX}
        y={PY}
        width={PW}
        height={PH}
        preserveAspectRatio="none"
      />
    )
  if (!pen) return art
  return (
    <g>
      <defs>
        <filter
          id={`${id}t`}
          filterUnits="userSpaceOnUse"
          x={PX - 2}
          y={PY - 2}
          width={PW + 4}
          height={PH + 4}
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix ref={head} type="matrix" values={headRow(0)} />
        </filter>
        <mask
          id={id}
          maskUnits="userSpaceOnUse"
          x={PX - 20}
          y={PY - 20}
          width={PW + 40}
          height={PH + 40}
        >
          <image
            href={timeMap}
            x={PX}
            y={PY}
            width={PW}
            height={PH}
            preserveAspectRatio="none"
            filter={`url(#${id}t)`}
          />
          <rect
            ref={all}
            x={PX - 20}
            y={PY - 20}
            width={PW + 40}
            height={PH + 40}
            fill="#fff"
            opacity={0}
          />
        </mask>
      </defs>
      <g ref={body} mask={`url(#${id})`} style={{ visibility: 'hidden' }}>
        {art}
      </g>
    </g>
  )
}

const label = (title: string | null) =>
  title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true as const }

/** The bare mark. Forest by default; paper on a dark ground. */
export function WhyspaceMark({
  tone = 'forest',
  appear = false,
  loop = false,
  still,
  title = 'Whyspace',
  className,
  style
}: {
  tone?: Tone
  appear?: boolean
  loop?: boolean
  still?: number
  title?: string | null
  className?: string
  style?: CSSProperties
}) {
  const [ref, small] = useSmall<SVGSVGElement>()
  return (
    <svg
      ref={ref}
      viewBox={MARK_VIEWBOX}
      {...label(title)}
      className={cn('block h-auto w-[22px] shrink-0', className)}
      style={style}
    >
      <Ink tone={tone} flat={small} appear={appear} loop={loop} still={still} />
    </svg>
  )
}

// The app icon options from the motion page. L is final (Keller, Dec 2): the paper mark on a forest tile.
const LOOKS = {
  J: { fill: '#FBFAF7', rim: true, tone: 'forest', scale: 1 },
  K: { fill: '#FBFAF7', rim: true, tone: 'forest', scale: 1.19 },
  L: { fill: PIGMENT.forest, rim: false, tone: 'paper', scale: 1.19 },
  // The lockup's tile on a dark ground.
  dark: { fill: PIGMENT.paper, rim: false, tone: 'forest', scale: 1.19 }
} as const
type Look = keyof typeof LOOKS
export const APP_ICON: Look = 'L'

/** The 310 tile: round corners (31% of the side), a paper grain, the mark nudged to its optical middle. */
function Tile({
  look,
  flat,
  appear,
  loop
}: {
  look: Look
  flat: boolean
  appear?: boolean
  loop?: boolean
}) {
  const id = 'ws-paper-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const l = LOOKS[look]
  return (
    <>
      {!flat && (
        <defs>
          <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves={3}
              seed={7}
              result="n"
            />
            <feColorMatrix
              in="n"
              type="matrix"
              values="0 0 0 0 0.5  0 0 0 0 0.48  0 0 0 0 0.44  0 0 0 -0.45 0.2"
              result="g"
            />
            <feComposite in="g" in2="SourceGraphic" operator="in" result="gi" />
            <feMerge>
              <feMergeNode in="SourceGraphic" />
              <feMergeNode in="gi" />
            </feMerge>
          </filter>
        </defs>
      )}
      <rect
        x={1.5}
        y={1.5}
        width={307}
        height={307}
        rx={95.5}
        fill={l.fill}
        filter={flat ? undefined : `url(#${id})`}
        {...(l.rim ? { stroke: '#E0E5DC', strokeWidth: 3 } : {})}
      />
      <g transform={placeIn(l.scale)}>
        <Ink tone={l.tone} flat={flat} appear={appear} loop={loop} />
      </g>
    </>
  )
}

/** The app icon tile. */
export function WhyspaceIcon({
  look = APP_ICON,
  appear = false,
  loop = false,
  title = 'Whyspace',
  className
}: {
  look?: Look
  appear?: boolean
  loop?: boolean
  title?: string | null
  className?: string
}) {
  const [ref, small] = useSmall<SVGSVGElement>()
  return (
    <svg
      ref={ref}
      viewBox="0 0 310 310"
      {...label(title)}
      className={cn('block size-10 shrink-0', className)}
    >
      <Tile look={look} flat={small} appear={appear} loop={loop} />
    </svg>
  )
}

// Lockups: the 310 tile at 150 with the name. Stacked: the name 0.2 icon below, 3.15 icons wide.
// Beside: 0.24 icon gap, the name 2.81 icons wide, top of the h to baseline centered on the icon.
const ICON_AT = 150 / 310
const LOCKUPS = {
  stacked: {
    vb: '0 0 472.9 278.5',
    w: 472.9,
    icon: `translate(161.45 0) scale(${ICON_AT})`,
    word: 'translate(1.7 257.3)'
  },
  beside: {
    vb: '0 0 607.24 150',
    w: 607.24,
    icon: `scale(${ICON_AT})`,
    word: 'translate(187.514 109.410) scale(0.89076)'
  }
} as const

/** The app icon + the name. `stacked` (main) or `beside` (secondary). On a dark ground use tone "paper". */
export function WhyspaceLockup({
  variant = 'stacked',
  tone = 'forest',
  appear = false,
  className
}: {
  variant?: keyof typeof LOCKUPS
  tone?: 'forest' | 'paper'
  appear?: boolean
  className?: string
}) {
  const l = LOCKUPS[variant]
  const [ref, small] = useSmall<SVGSVGElement>(32, 150 / l.w)
  return (
    <svg
      ref={ref}
      viewBox={l.vb}
      role="img"
      aria-label="Whyspace"
      className={cn('block h-auto shrink-0', variant === 'stacked' ? 'w-32' : 'w-36', className)}
    >
      <g transform={l.icon}>
        <Tile look={tone === 'paper' ? 'dark' : APP_ICON} flat={small} appear={appear} />
      </g>
      <path transform={l.word} d={WORD} fill={tone === 'paper' ? PIGMENT.paper : PIGMENT.forest} />
    </svg>
  )
}
