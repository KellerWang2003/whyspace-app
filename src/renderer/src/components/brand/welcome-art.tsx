import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { FilterId, INK, Layer, Ribbon, type P } from '@/components/brand/illo/kit'
import { Marker } from '@/components/brand/ribbons'
import SCRIPT from './script-letters.json'

// The art beside the ways in (Keller, Dec 6). Signing in and resetting a password: the Line,
// painted cards pegged on two lines, things waiting for you to read. Creating an account and
// joining: the Badge, a "hello" name badge on a thread, with the name you type written on it in
// thread. Each part is painted once and moved whole by CSS (the welcome-* animations in
// globals.css), so the paint never redraws while it sways. Reduced motion shows the last frame.

const W = 280,
  H = 350
const THREAD = '#4F6239'
const pct = (v: number, of: number) => `${(v / of) * 100}%`
const f1 = (n: number) => n.toFixed(2)
const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A smooth line through the points (Catmull-Rom, like the kit's ribbons). */
function smooth(pts: P[]) {
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)],
      p1 = pts[i],
      p2 = pts[i + 1],
      p3 = pts[Math.min(i + 2, pts.length - 1)]
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`
  }
  return d
}

/** The panel's 280 x 350 sheet, covering the panel the way an svg's `xMidYMid slice` does, so
 *  every moving part is placed on the same grid. */
function Sheet({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden" style={{ containerType: 'size' }}>
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ width: 'max(100cqw, 80cqh)', aspectRatio: `${W} / ${H}` }}
      >
        {children}
      </div>
    </div>
  )
}

/** One painted layer: an svg with its own marker filter for the kit's layers. */
function Painted({
  view,
  className,
  style,
  children
}: {
  view: string
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const id = `wa-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`
  return (
    <svg viewBox={view} overflow="visible" className={className} style={style}>
      <defs>
        <Marker id={id} />
      </defs>
      <FilterId.Provider value={id}>{children}</FilterId.Provider>
    </svg>
  )
}

// ------------------------------------------------------------------------------------------------
// The Line: two lines draw across, painted cards drop onto them and swing, then sway in a breeze.

type Card = { x: number; fill: string; mark: 'done' | 'open' | 'pic'; at: number; tilt: number }

const LINES: { sag: (x: number) => number; at: number; cards: Card[] }[] = [
  {
    sag: (x) => 64 + 28 * (1 - ((x - 140) / 150) ** 2),
    at: 0,
    cards: [
      { x: 40, fill: INK.card, mark: 'done', at: 0.55, tilt: -4 },
      { x: 104, fill: '#cfe3f1', mark: 'pic', at: 0.7, tilt: 3 },
      { x: 172, fill: '#f8dca0', mark: 'done', at: 0.85, tilt: -2 },
      { x: 238, fill: '#f6d3df', mark: 'open', at: 1.0, tilt: 5 }
    ]
  },
  {
    sag: (x) => 196 + 26 * (1 - ((x - 140) / 150) ** 2),
    at: 0.45,
    cards: [
      { x: 72, fill: INK.peach, mark: 'done', at: 1.15, tilt: 4 },
      { x: 140, fill: INK.card, mark: 'open', at: 1.3, tilt: -3 },
      { x: 208, fill: '#dbe8c6', mark: 'done', at: 1.45, tilt: 2 }
    ]
  }
]
const CW = 46,
  CH = 58,
  PEG = 8
const WRITING = 'rgba(70,66,56,0.26)'

/** A card in its own coordinates: the peg's middle at 0 0, the card hanging below it. */
function CardArt({ card }: { card: Card }) {
  const l = -CW / 2
  return (
    <>
      <Layer opaque>
        <rect x={l} y={1} width={CW} height={CH} rx={4} fill={card.fill} />
      </Layer>
      {card.mark === 'pic' ? (
        <Layer opaque>
          <rect x={l + 6} y={9} width={CW - 12} height={26} rx={2} fill="#9fc5e3" />
          <path d={`M${l + 6} 35 L-6 22 L4 30 L10 25 L${CW / 2 - 6} 35 Z`} fill={INK.leaf} />
          <circle cx={9} cy={16} r={3.2} fill={INK.apricot} />
        </Layer>
      ) : (
        <Layer opaque>
          {card.mark === 'done' ? (
            <circle cx={l + 10} cy={14} r={3.6} fill={INK.forest} />
          ) : (
            <circle cx={l + 10} cy={14} r={3} fill="none" stroke={INK.forest} strokeWidth={1.5} />
          )}
          <rect x={l + 17} y={11.5} width={22} height={5} rx={2.5} fill={WRITING} />
        </Layer>
      )}
      <Layer opaque>
        {card.mark === 'pic' ? (
          <rect x={l + 6} y={42} width={26} height={4} rx={2} fill={WRITING} />
        ) : (
          <>
            <rect x={l + 7} y={27} width={32} height={4} rx={2} fill={WRITING} />
            <rect x={l + 7} y={36} width={24} height={4} rx={2} fill={WRITING} />
            <rect x={l + 7} y={45} width={28} height={4} rx={2} fill={WRITING} />
          </>
        )}
      </Layer>
      <Layer opaque>
        <rect x={-3.5} y={-7} width={7} height={15} rx={1.5} fill={INK.wood} />
        {/* The clip's spring hole, so it reads as a real clothespin (Keller, Dec 10). */}
        <circle cx={0} cy={-2.6} r={1.5} fill={INK.pegHole} />
      </Layer>
    </>
  )
}

/** Sign in and resetting a password: welcome back, with things waiting for you to read. */
export function WelcomeLine() {
  const box = CH + PEG + 1
  const peg = `50% ${pct(PEG, box)}`
  let n = 0
  return (
    <Sheet>
      {LINES.map((line, li) => {
        const pts = [-6, 30, 70, 110, 140, 170, 210, 250, 286].map((x) => [x, line.sag(x)] as P)
        if (li) pts.reverse()
        return (
          <div
            key={li}
            className="welcome-bob absolute inset-0"
            style={li ? { animationDirection: 'reverse' } : undefined}
          >
            <Painted view={`0 0 ${W} ${H}`} className="absolute inset-0 size-full">
              <Layer>
                <rect x={-12} y={line.sag(-6) - 12} width={W + 24} height={60} fill="none" />
                <path
                  d={smooth(pts)}
                  fill="none"
                  stroke={INK.olive}
                  strokeWidth={3.4}
                  pathLength={100}
                  className="welcome-draw"
                  style={{ animationDelay: `${line.at}s` }}
                />
              </Layer>
            </Painted>
            {line.cards.map((card) => {
              const k = n++
              return (
                <div
                  key={card.x}
                  className="welcome-hang absolute"
                  style={
                    {
                      left: pct(card.x - CW / 2, W),
                      top: pct(line.sag(card.x) - PEG, H),
                      width: pct(CW, W),
                      height: pct(box, H),
                      transformOrigin: peg,
                      animationDelay: `${card.at}s`,
                      '--swing': card.tilt > 0 ? 1 : -1
                    } as CSSProperties
                  }
                >
                  <div
                    className="welcome-breeze size-full"
                    style={{ transformOrigin: peg, animationDelay: `${2.2 + k * 0.35}s` }}
                  >
                    <Painted
                      view={`${-CW / 2} ${-PEG} ${CW} ${box}`}
                      className="size-full"
                      style={{ transform: `rotate(${card.tilt}deg)`, transformOrigin: peg }}
                    >
                      <CardArt card={card} />
                    </Painted>
                  </div>
                </div>
              )
            })}
          </div>
        )
      })}
    </Sheet>
  )
}

// ------------------------------------------------------------------------------------------------
// The Badge: drops in on its thread and swings, "hello" writes itself, and the name you type is
// written on the line, letter by letter, each letter nudging the badge.

// Letters: the Hershey script font (A. V. Hershey, 1967, public domain), one pen line per stroke,
// stood upright to match our w. Each is [left edge, right edge, strokes]; script letters join
// where one's right edge meets the next one's left.
const GLYPHS = SCRIPT as unknown as Record<string, [number, number, number[][][]]>
const UPRIGHT = 0.32

/** Text laid out in the script letters: each letter's pen lines, and the width of the whole. */
function letters(text: string) {
  let x = 0
  const out: P[][][] = []
  for (const ch of text) {
    const g = GLYPHS[ch]
    if (!g) {
      out.push([])
      x += 10
      continue
    }
    const [l, r, strokes] = g
    const lines: P[][] = []
    for (const st of strokes) {
      const pts = st.map(([px, py]) => [x + px - l + UPRIGHT * (py - 4.5), py] as P)
      // A stroke that starts where the last one ended (or close by, where the pen goes back up a
      // line) carries on as one line.
      const last = lines[lines.length - 1]?.at(-1)
      if (last && Math.hypot(last[0] - pts[0][0], last[1] - pts[0][1]) < 3.5)
        lines[lines.length - 1].push(...pts.slice(1))
      else lines.push(pts)
    }
    out.push(lines)
    x += r - l
  }
  return { out, width: x }
}

const HELLO = (() => {
  const { out, width } = letters('hello')
  const s = 1.05
  return out.flat().map((ln) => ln.map(([x, y]) => [(x - width / 2) * s, 30 + (y - 9) * s] as P))
})()

const BW = 136,
  BH = 104,
  BAND = 38,
  BASE = 80,
  ROOM = 116
const PIVOT = `50% ${pct(-60, H)}`
// A typed letter pushes the badge on one spring (degrees, seconds): pushes add up, so it leans a
// little while you type and swings back when you stop, and never jumps back to start over.
const SPRING = 39.5,
  DAMP = 4.1,
  PUSH = 3,
  MOST = 4

function Pen({ lines, w, delay, dur }: { lines: P[][]; w: number; delay?: number; dur?: number }) {
  return lines.map((pts, i) =>
    pts.length < 2 ? null : (
      <path
        key={i}
        d={smooth(pts)}
        fill="none"
        stroke={THREAD}
        strokeWidth={w}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
        className="welcome-pen"
        style={{
          animationDelay: delay ? `${delay}s` : undefined,
          animationDuration: dur ? `${dur}s` : undefined,
          animationTimingFunction: dur ? 'cubic-bezier(0.65, 0, 0.35, 1)' : undefined
        }}
      />
    )
  )
}

/** One letter of the name: written after "hello" when it was there as the badge arrived,
 *  otherwise the moment it's typed. */
function Letter({
  lines,
  w,
  index,
  born
}: {
  lines: P[][]
  w: number
  index: number
  born: number
}) {
  const [delay] = useState(() => (performance.now() - born < 400 ? 1.7 + index * 0.06 : 0))
  return <Pen lines={lines} w={w} delay={delay} />
}

/** Creating an account and joining: welcome, with your name on your badge. */
export function WelcomeBadge({ name = '' }: { name?: string }) {
  // Accents fall away (é is written e); a name in letters the script doesn't have is set in the
  // serif instead.
  const text = name.trimStart().normalize('NFD').replace(/\p{M}/gu, '')
  const written = [...text].every((ch) => GLYPHS[ch])

  // The letters there when the badge arrives follow "hello"; the ones typed after write at once.
  const [born] = useState(() => performance.now())
  const keys = [...text].map((ch, i) => `${i}:${ch}`)

  // A new letter nudges the badge.
  const nudge = useRef<HTMLDivElement>(null)
  const had = useRef(text.length)
  const swing = useRef({ at: 0, speed: 0, frame: 0, last: 0 })
  useEffect(() => {
    const grew = text.length > had.current
    had.current = text.length
    const el = nudge.current
    if (!grew || !el || reduced()) return
    const sw = swing.current
    sw.speed = Math.min(sw.speed + PUSH, MOST)
    if (sw.frame) return
    sw.last = performance.now()
    const step = (now: number) => {
      const dt = Math.min((now - sw.last) / 1000, 1 / 30)
      sw.last = now
      sw.speed += (-SPRING * sw.at - DAMP * sw.speed) * dt
      sw.at += sw.speed * dt
      if (Math.abs(sw.at) < 0.002 && Math.abs(sw.speed) < 0.02) {
        sw.at = sw.speed = sw.frame = 0
        el.style.transform = ''
        return
      }
      el.style.transform = `rotate(${sw.at.toFixed(3)}deg)`
      sw.frame = requestAnimationFrame(step)
    }
    sw.frame = requestAnimationFrame(step)
  }, [text.length])
  useEffect(() => {
    const sw = swing.current
    return () => cancelAnimationFrame(sw.frame)
  }, [])

  // One line at a size most names fit; a very long one breaks at the space nearest its middle,
  // and only what still doesn't fit gets smaller.
  let rows = [{ from: 0, ...letters(text) }]
  if (ROOM / Math.max(rows[0].width, 1) < 0.45) {
    const spaces = [...text].flatMap((ch, i) => (ch === ' ' && i > 0 ? [i] : []))
    if (spaces.length) {
      const mid = spaces.reduce((a, b) =>
        Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a
      )
      const chars = [...text]
      rows = [
        { from: 0, ...letters(chars.slice(0, mid).join('')) },
        { from: mid + 1, ...letters(chars.slice(mid + 1).join('')) }
      ]
    }
  }
  const s = Math.min(0.6, ROOM / Math.max(1, ...rows.map((r) => r.width)))

  return (
    <Sheet>
      <div className="welcome-drop absolute inset-0" style={{ transformOrigin: PIVOT }}>
        <div className="welcome-sway absolute inset-0" style={{ transformOrigin: PIVOT }}>
          <div
            ref={nudge}
            className="absolute inset-0"
            style={{ transformOrigin: PIVOT, willChange: 'transform' }}
          >
            <Painted view={`0 0 ${W} ${H}`} className="absolute inset-0 size-full">
              <Ribbon
                pts={[
                  [92, -130],
                  [100, -60],
                  [110, 46],
                  [125, 98],
                  [137, 128]
                ]}
                w={7}
                color={THREAD}
                start="none"
                end="none"
              />
              <Ribbon
                pts={[
                  [188, -130],
                  [180, -60],
                  [170, 46],
                  [155, 98],
                  [143, 128]
                ]}
                w={7}
                color={THREAD}
                start="none"
                end="none"
              />
              <Layer opaque>
                <rect x={131} y={122} width={18} height={14} rx={4} fill={INK.wood} />
              </Layer>
              <g transform="translate(140 134) rotate(-3)">
                <Layer opaque>
                  <rect x={-BW / 2} y={0} width={BW} height={BH} rx={8} fill={INK.card} />
                  <path
                    d={`M${-BW / 2} ${BAND}V8a8 8 0 0 1 8 -8H${BW / 2 - 8}a8 8 0 0 1 8 8V${BAND}Z`}
                    fill={INK.apricot}
                  />
                </Layer>
                <Layer opaque>
                  <rect
                    x={-ROOM / 2}
                    y={BASE + 3}
                    width={ROOM}
                    height={2.6}
                    rx={1.3}
                    fill={WRITING}
                  />
                </Layer>
              </g>
            </Painted>
            <Painted view={`0 0 ${W} ${H}`} className="absolute inset-0 size-full">
              <g transform="translate(140 134) rotate(-3)">
                <Layer opaque>
                  <rect x={-BW / 2} y={0} width={BW} height={BAND} fill="none" />
                  <Pen lines={HELLO} w={3.1} delay={0.75} dur={0.9} />
                </Layer>
                {text && (
                  <Layer opaque>
                    <rect x={-BW / 2} y={BAND + 2} width={BW} height={BH - BAND} fill="none" />
                    {written ? (
                      rows.map((row, ri) => (
                        <g
                          key={ri}
                          className="welcome-fit"
                          style={{
                            transform: `translate(${-ROOM / 2}px, ${f1(BASE - 9 * s - (rows.length - 1 - ri) * 30 * s)}px) scale(${f1(s)})`
                          }}
                        >
                          {row.out.map((lines, i) => (
                            <Letter
                              key={keys[row.from + i]}
                              lines={lines}
                              w={2.2 / s}
                              index={row.from + i}
                              born={born}
                            />
                          ))}
                        </g>
                      ))
                    ) : (
                      <text
                        x={-ROOM / 2}
                        y={BASE}
                        fill={THREAD}
                        fontSize={16}
                        className="welcome-fade font-serif"
                        textLength={text.length * 8.5 > ROOM ? ROOM : undefined}
                        lengthAdjust="spacingAndGlyphs"
                      >
                        {name.trim()}
                      </text>
                    )}
                  </Layer>
                )}
              </g>
            </Painted>
          </div>
        </div>
      </div>
    </Sheet>
  )
}
