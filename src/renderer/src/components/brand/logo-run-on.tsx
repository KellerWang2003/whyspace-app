import { cloneElement, useId, useLayoutEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { Marker } from '@/components/brand/ribbons'
import RUN_ON from './logo-run-on.json'

/* LogoRunOn: the new logo running on. One painted line: the logo's first stroke, then four loops
   that each shrink by the same ratio, then a thin thread. The data is a centerline (x, y) with a
   full width w per point; each step is its own round-capped segment so the width can taper.
   All of it is painted with the ribbons' Marker filter.
   Motion (looping): draw on 3.0s, hold 1.5s, fade out 0.6s, wait 0.6s. Reduced motion: the finished line. */

const VB = { x: 43, y: 79.5, w: 450, h: 150 }
const INK = '#5A6E42'
const DRAW = 3,
  HOLD = 1.5,
  FADE = 0.6,
  WAIT = 0.6
const CYCLE = DRAW + HOLD + FADE + WAIT
// Extra "length" per radian of turn, so the pen slows a little in the loops.
const TURN = 6

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const easeInOut = (k: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, k)))
const f = (n: number) => n.toFixed(2)

type Seg = { ax: number; ay: number; bx: number; by: number; w: number; d: string }
const SEGS: Seg[] = RUN_ON.x.slice(0, -1).map((ax, i) => {
  const ay = RUN_ON.y[i],
    bx = RUN_ON.x[i + 1],
    by = RUN_ON.y[i + 1]
  return {
    ax,
    ay,
    bx,
    by,
    w: (RUN_ON.w[i] + RUN_ON.w[i + 1]) / 2,
    d: `M${f(ax)} ${f(ay)}L${f(bx)} ${f(by)}`
  }
})
// Where each segment starts on the pen's clock: its length plus a little for how sharply it turns.
const AT: number[] = [0]
SEGS.forEach((s, i) => {
  const a = Math.atan2(s.by - s.ay, s.bx - s.ax)
  const prev = SEGS[i - 1]
  let turn = prev ? Math.abs(a - Math.atan2(prev.by - prev.ay, prev.bx - prev.ax)) : 0
  if (turn > Math.PI) turn = 2 * Math.PI - turn
  AT.push(AT[i] + Math.hypot(s.bx - s.ax, s.by - s.ay) + TURN * turn)
})
const TOTAL = AT[AT.length - 1]

export function LogoRunOn({
  loop = true,
  title = 'Whyspace',
  className
}: {
  loop?: boolean
  title?: string | null
  className?: string
}) {
  const id = `runon-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`
  const group = useRef<SVGGElement>(null)

  useLayoutEffect(() => {
    const g = group.current
    if (!g || reduced()) return
    const paths = Array.from(g.querySelectorAll('path'))
    const shown = paths.map(() => true)
    let head = -1
    const show = (k: number, on: boolean) => {
      if (shown[k] === on) return
      shown[k] = on
      paths[k].style.display = on ? '' : 'none'
    }
    // Reveal up to clock position c: whole segments behind the pen, a part of the one under it.
    const reveal = (c: number) => {
      let i = 0
      while (i < SEGS.length - 1 && AT[i + 1] <= c) i++
      if (head !== -1 && head !== i) paths[head].setAttribute('d', SEGS[head].d)
      for (let k = 0; k < SEGS.length; k++) show(k, k <= i && c > 0)
      const s = SEGS[i]
      const t = Math.min(1, (c - AT[i]) / (AT[i + 1] - AT[i]))
      paths[i].setAttribute(
        'd',
        t >= 1
          ? s.d
          : `M${f(s.ax)} ${f(s.ay)}L${f(s.ax + (s.bx - s.ax) * t)} ${f(s.ay + (s.by - s.ay) * t)}`
      )
      head = i
    }

    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000
      const t = loop ? elapsed % CYCLE : Math.min(elapsed, DRAW)
      reveal(easeInOut(t / DRAW) * TOTAL)
      g.style.opacity = t < DRAW + HOLD ? '1' : String(1 - easeInOut((t - DRAW - HOLD) / FADE))
      if (loop || elapsed < DRAW) raf = requestAnimationFrame(tick)
    }
    reveal(0)
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [loop])

  // The ribbons' own Marker, with its region pinned to the whole viewBox so the loops never clip.
  const filter = cloneElement(Marker({ id }), {
    filterUnits: 'userSpaceOnUse',
    x: VB.x - 8,
    y: VB.y - 8,
    width: VB.w + 16,
    height: VB.h + 16
  })
  return (
    <svg
      viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
      role={title ? 'img' : undefined}
      aria-label={title ?? undefined}
      aria-hidden={title ? undefined : true}
      className={cn('block overflow-visible', className)}
    >
      <defs>{filter}</defs>
      <g
        ref={group}
        filter={`url(#${id})`}
        fill="none"
        stroke={INK}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {SEGS.map((s, i) => (
          <path key={i} d={s.d} strokeWidth={s.w} />
        ))}
      </g>
    </svg>
  )
}
