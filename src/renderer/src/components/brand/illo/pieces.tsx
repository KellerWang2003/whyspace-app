import { useContext, type ReactElement } from 'react'
import { cn } from '@/lib/utils'
import { FilterId, INK, Layer, Ribbon, Scene, Tile, ease, useClock, type End, type P } from './kit'
import { PIGMENT } from '../hand'
import { mixHex } from '../tint'

/* The illustration set (Keller, Nov 11 2026). Two kinds of piece:
   - With a person: a painted person (Figma AI, empty hands) and, where it belongs to what they
     are doing, a marker ribbon drawn in code from their hand. Still.
   - Just the ribbon: drawn in code with the marker texture, and each moves in its own way
     (`motion`: "once" plays when it appears and holds, "loop" plays, holds, lets go and starts
     again, "off" shows the held frame). Reduced motion always shows the held frame.
   Invite people keeps its painted hands (spot-art.tsx).
   Color has one meaning per kind of moment, see ILLO_COLORS. Only under High-fi. */

export const ILLO_COLORS = [
  { name: 'Rose', hex: INK.rose, use: 'Something is wrong or blocked' },
  { name: 'Leaf', hex: INK.leaf, use: 'Starting something' },
  { name: 'Apricot', hex: INK.apricot, use: 'People and rest' },
  { name: 'Sky', hex: INK.sky, use: 'Your Bobbin and AI tools' }
] as const

export const ILLO_RULES = [
  'Art only in rare moments: a first visit, an empty page, something going wrong. Places where work happens stay plain.',
  'One piece per screen at most, never inside a list, a chat or a table.',
  'A person only when the moment is about you, your Bobbin, or resting. Moments about the space or the work get just the ribbon.',
  'A ribbon a person holds starts at their hand and belongs to what they are doing.',
  'A ribbon that crosses itself stays opaque. Different strands blend where they meet.',
  'People are still. Ribbon-only pieces move in their own way when they appear, then hold.'
] as const

const people = (name: string) => `${import.meta.env.BASE_URL}illustrations/people/${name}.webp`

function Painting({
  name,
  s = 1,
  x = 0,
  y = 0
}: {
  name: string
  s?: number
  x?: number
  y?: number
}) {
  const id = useContext(FilterId)
  return (
    <g style={{ mixBlendMode: 'multiply' }}>
      <g filter={`url(#${id})`}>
        <image href={people(name)} x={x} y={y} width={240 * s} height={240 * s} />
      </g>
    </g>
  )
}

const R = ({
  pts,
  color,
  w = 16,
  start = 'none',
  end = 'notch',
  see,
  opacity,
  draw = 1,
  from = 0
}: {
  pts: P[]
  color: string
  w?: number
  start?: End
  end?: End
  see?: boolean
  opacity?: number
  draw?: number
  from?: number
}) =>
  draw <= from ? null : (
    <Ribbon
      pts={pts}
      color={color}
      w={w}
      start={start}
      end={end}
      layers={see ? 2 : 1}
      opaque={!see}
      opacity={opacity}
      draw={draw}
      from={from}
    />
  )

// ---------------------------------------------------------------- motion

export type Motion = 'once' | 'loop' | 'off'
const span = (c: number, a: number, b: number) => ease((c - a) / (b - a))
const lerp = (a: P[], b: P[], k: number): P[] =>
  a.map((p, i) => [p[0] + (b[i][0] - p[0]) * k, p[1] + (b[i][1] - p[1]) * k])

/** Where a piece is in its motion. `c`: seconds into the cycle (held at `hold` when it shouldn't
    play). `t`: free-running seconds for small idle sways. `out`: 0..1 as a loop lets go. */
function useMotion(motion: Motion, cycle: number, hold: number, letGo = cycle - 1) {
  const t = useClock(motion === 'loop' ? 'loop' : motion, motion === 'loop' ? 1 : hold)
  const still =
    motion === 'off' ||
    (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const c = still ? hold : motion === 'loop' ? t % cycle : Math.min(t, hold)
  const out = motion === 'loop' && !still ? span(c, letGo, cycle - 0.1) : 0
  return { c, t: still ? 0 : t, out, still }
}

// ---------------------------------------------------------------- the pieces

// A stack of blank cards gets tied: one band down, one across, the loose ends fall out.
const CreateWorkspace = ({ motion = 'off' }: Props) => {
  const { c, out } = useMotion(motion, 5.4, 2.4)
  const cards = span(c, 0, 0.5)
  return (
    <g opacity={1 - out}>
      <g opacity={cards} transform={`translate(0 ${(1 - cards) * 6})`}>
        <Layer opaque>
          <rect
            x={76}
            y={64}
            width={92}
            height={112}
            rx={9}
            fill={INK.wood}
            transform="rotate(-7 122 120)"
          />
        </Layer>
        <Layer opaque>
          <rect
            x={76}
            y={64}
            width={92}
            height={112}
            rx={9}
            fill={INK.peach}
            transform="rotate(3 122 120)"
          />
        </Layer>
      </g>
      <R
        color={INK.leaf}
        w={14}
        end="none"
        pts={[
          [124, 60],
          [123, 120],
          [119, 182]
        ]}
        draw={span(c, 0.4, 1.0)}
      />
      <R
        color={INK.leaf}
        w={14}
        end="none"
        pts={[
          [71, 112],
          [122, 114],
          [172, 118]
        ]}
        draw={span(c, 0.9, 1.5)}
      />
      <R
        color={INK.leaf}
        w={13}
        pts={[
          [123, 114],
          [146, 140],
          [176, 164],
          [208, 172]
        ]}
        draw={span(c, 1.4, 2.1)}
      />
      <R
        color={INK.leaf}
        w={13}
        pts={[
          [123, 114],
          [140, 148],
          [150, 190],
          [170, 214]
        ]}
        draw={span(c, 1.5, 2.3)}
      />
    </g>
  )
}


// ---- MOCK (scratch, round 4: what's on the 50% table) ----

const WRITE = 'rgba(70,66,56,0.26)'
const Top = ({ k }: { k: number }) => (
  <g opacity={k}>
    <Layer opacity={0.5}>
      <rect x={46} y={80} width={150} height={104} rx={16} fill={INK.wood} transform="rotate(-3 121 132)" />
    </Layer>
  </g>
)
const Lines = ({ x, y, ws }: { x: number; y: number; ws: number[] }) => (
  <Layer opaque>
    {ws.map((w, i) => (
      <rect key={i} x={x} y={y + i * 7} width={w} height={3.4} rx={1.7} fill={WRITE} />
    ))}
  </Layer>
)
const Drop = ({ k, x, y, r, children }: { k: number; x: number; y: number; r: number; children: ReactElement }) =>
  k <= 0 ? null : (
    <g opacity={k} transform={`translate(${x} ${y - (1 - k) * 8}) rotate(${r})`}>
      {children}
    </g>
  )

// G: the work laid out. A decision, a picture and a task land on the table, like the sign-in cards.
const WsWork = ({ motion = 'off' }: Props) => {
  const { c, out } = useMotion(motion, 5.4, 1.6)
  const k = (a: number) => span(c, a, a + 0.4)
  return (
    <g opacity={1 - out}>
      <Top k={span(c, 0, 0.5)} />
      <Drop k={k(0.4)} x={70} y={98} r={-8}>
        <g>
          <Layer opaque><rect width={34} height={46} rx={4} fill={INK.peach} /></Layer>
          <Layer opaque><circle cx={8} cy={9} r={3} fill={INK.forest} /><rect x={14} y={7.5} width={14} height={3.4} rx={1.7} fill={WRITE} /></Layer>
          <Lines x={6} y={19} ws={[22, 16, 19]} />
        </g>
      </Drop>
      <Drop k={k(0.55)} x={110} y={92} r={4}>
        <g>
          <Layer opaque><rect width={34} height={46} rx={4} fill={INK.card} /></Layer>
          <Layer opaque>
            <rect x={5} y={5} width={24} height={20} rx={2} fill="#9fc5e3" />
            <path d="M5 25 L13 15 L19 21 L23 17 L29 25 Z" fill={INK.leaf} />
            <circle cx={23} cy={10} r={2.6} fill={INK.apricot} />
          </Layer>
          <Lines x={6} y={31} ws={[18]} />
        </g>
      </Drop>
      <Drop k={k(0.7)} x={150} y={104} r={-3}>
        <g>
          <Layer opaque><rect width={34} height={46} rx={4} fill={mixHex(INK.apricot, PIGMENT.paper, 0.55)} /></Layer>
          <Layer opaque><circle cx={8} cy={9} r={2.6} fill="none" stroke={INK.forest} strokeWidth={1.4} /><rect x={14} y={7.5} width={14} height={3.4} rx={1.7} fill={WRITE} /></Layer>
          <Lines x={6} y={19} ws={[20, 23, 12]} />
        </g>
      </Drop>
    </g>
  )
}

// H: seats around the table. Four seats in the team's colors pull up to one page in the middle.
const SEATS: [number, number, string][] = [
  [84, 70, INK.apricot],
  [156, 66, INK.sky],
  [206, 134, INK.rose],
  [40, 138, INK.leaf]
]
const WsSeats = ({ motion = 'off' }: Props) => {
  const { c, out } = useMotion(motion, 5.4, 1.8)
  return (
    <g opacity={1 - out}>
      <Top k={span(c, 0, 0.5)} />
      {SEATS.map(([x, y, color], i) => {
        const k = span(c, 0.4 + i * 0.15, 0.8 + i * 0.15)
        return k <= 0 ? null : (
          <g key={i} opacity={k}>
            <Layer opacity={0.75}>
              <circle cx={x} cy={y} r={13 * (0.7 + 0.3 * k)} fill={color} />
            </Layer>
          </g>
        )
      })}
      <Drop k={span(c, 1.0, 1.4)} x={104} y={106} r={-4}>
        <g>
          <Layer opaque><rect width={36} height={48} rx={4} fill={INK.peach} /></Layer>
          <Lines x={6} y={9} ws={[22, 18, 24, 14]} />
        </g>
      </Drop>
    </g>
  )
}

// I: a clean sheet and a pencil, ready to start.
const WsSheet = ({ motion = 'off' }: Props) => {
  const { c, out } = useMotion(motion, 5.4, 1.8)
  return (
    <g opacity={1 - out}>
      <Top k={span(c, 0, 0.5)} />
      <Drop k={span(c, 0.4, 0.8)} x={92} y={94} r={-5}>
        <g>
          <Layer opaque><rect width={52} height={68} rx={5} fill={INK.card} /></Layer>
          <Lines x={9} y={12} ws={[30, 24]} />
        </g>
      </Drop>
      <Drop k={span(c, 0.8, 1.2)} x={156} y={98} r={28}>
        <g>
          <Layer opaque>
            <rect x={0} y={0} width={7} height={52} rx={2} fill={INK.apricot} />
            <path d="M0 52 L7 52 L3.5 62 Z" fill={INK.wood} />
            <rect x={0} y={-6} width={7} height={7} rx={2} fill={INK.rose} />
          </Layer>
        </g>
      </Drop>
    </g>
  )
}

// A ribbon end tossed in from off the edge, just reaching the open hands.
const Join = () => (
  <>
    <Painting name="join" />
    <R
      color={INK.apricot}
      w={8}
      end="cut"
      pts={[
        [-10, 104],
        [20, 84],
        [52, 70],
        [84, 62],
        [112, 58],
        [138, 57]
      ]}
    />
  </>
)

// You, walking. The Duet pebble beside her came out (Keller, Dec 2): floating or on the ground, it read as a stray ball.
const MeetDuet = () => <Painting name="duet" />

// Lying back, flying a ribbon like a kite.
const NothingToday = () => (
  <>
    <Painting name="lying" />
    <R
      color={INK.apricot}
      w={8}
      pts={[
        [106, 99],
        [110, 82],
        [122, 64],
        [140, 52],
        [160, 50],
        [176, 38],
        [196, 30],
        [222, 26]
      ]}
    />
  </>
)

// Two people apart, each holding one end. The ends don't meet yet.
const NoChats = () => (
  <>
    <Painting name="two-apart" />
    <R
      color={INK.apricot}
      w={8}
      pts={[
        [83, 164],
        [86, 180],
        [94, 194],
        [106, 200]
      ]}
    />
    <R
      color={INK.leaf}
      w={8}
      pts={[
        [155, 165],
        [153, 181],
        [145, 195],
        [134, 201]
      ]}
    />
  </>
)

// Leaning back. Nothing left to do.
const CaughtUp = () => <Painting name="caught-up" s={0.86} y={30} />

// How much of each pigment the tool tiles keep, the rest paper: full pigment read too dark (Keller, Dec 9).
const TOOL_TONE = 0.62
const toolTone = (pigment: string) => mixHex(pigment, PIGMENT.paper, TOOL_TONE)

// A plain wood thread runs across, then each tool slides onto it and settles. The thread stays behind,
// in its own color so the deeper blue Duet bubble on it still reads (Nov 14).
const ConnectTools = ({ motion = 'off' }: Props) => {
  const { c, t, out } = useMotion(motion, 5.4, 2.3)
  const tiles = [
    { x: 40, y: 104, size: 56, angle: -6, color: toolTone(INK.leaf), glyph: 'braces' as const },
    { x: 98, y: 140, size: 46, angle: 4, color: toolTone(INK.apricot), glyph: 'arrow' as const },
    { x: 154, y: 118, size: 52, angle: -3, color: toolTone(INK.rose), glyph: 'lines' as const },
    {
      x: 210,
      y: 106,
      size: 48,
      angle: 0,
      color: toolTone(INK.deepSky),
      glyph: 'dots' as const,
      bubble: true
    }
  ]
  return (
    <g opacity={1 - out}>
      <R
        see
        color={INK.wood}
        w={18}
        start="cut"
        pts={[
          [-4, 100],
          [40, 112],
          [96, 134],
          [150, 126],
          [196, 108],
          [244, 120]
        ]}
        draw={span(c, 0, 1)}
      />
      {tiles.map((d, i) => {
        const k = span(c, 0.7 + i * 0.3, 1.3 + i * 0.3)
        if (k <= 0) return null
        const bob = Math.sin(t * 1.5 + i * 1.3) * 1.5
        return (
          <g key={d.glyph} opacity={k} transform={`translate(0 ${(1 - k) * -18 + bob})`}>
            <Tile {...d} opaque />
          </g>
        )
      })}
    </g>
  )
}

// An empty line strung across, pegs ready and nothing hung on it yet. The line draws across, the
// pegs drop on one by one and the line sways a little. (Was a coil until Nov 14: it read as a snake.)
const PEGS = [
  [70, INK.apricot, -4],
  [120, INK.wood, 0],
  [170, INK.rose, 4]
] as const
const peg = (x: number, sway: number) =>
  112 - 16 * ((x - 120) / 124) ** 2 + 6 + sway * (1 - ((x - 120) / 124) ** 2)
const NoProjects = ({ motion = 'off' }: Props) => {
  const { c, t, out } = useMotion(motion, 5.2, 2.0)
  const sway = Math.sin(t * 1.3) * 2
  const pts: P[] = [-4, 60, 120, 180, 244].map((x) => [x, peg(x, sway) - 6] as P)
  return (
    <g opacity={1 - out}>
      <R color={INK.leaf} w={6} start="cut" end="cut" pts={pts} draw={span(c, 0, 0.9)} />
      {PEGS.map(([x, col, a], i) => {
        const k = span(c, 0.8 + i * 0.25, 1.3 + i * 0.25)
        if (k <= 0) return null
        const y = peg(x, sway)
        return (
          <Layer key={x} opaque>
            <rect
              x={x - 5}
              y={y - 14 - (1 - k) * 14}
              width={10}
              height={30}
              rx={3}
              fill={col}
              opacity={k}
              transform={`rotate(${a} ${x} ${y})`}
            />
            {/* The clip's spring hole (Keller, Dec 10). */}
            <circle
              cx={x}
              cy={y - 7 - (1 - k) * 14}
              r={2.2}
              fill={INK.pegHole}
              opacity={k}
              transform={`rotate(${a} ${x} ${y})`}
            />
          </Layer>
        )
      })}
    </g>
  )
}

// Your first project (Keller, Dec 10): a sprout. The mound settles, the stem grows up out of it, then the two
// leaves open from it one after the other and sway a little.
const FirstProject = ({ motion = 'off' }: Props) => {
  const { c, t, out } = useMotion(motion, 5.4, 2.2)
  const mound = span(c, 0, 0.4)
  const left = span(c, 1.0, 1.6)
  const right = span(c, 1.3, 1.9)
  const sway = Math.sin(t * 1.2) * 2.5
  return (
    <g opacity={1 - out}>
      <g opacity={mound}>
        <Layer opaque>
          <ellipse cx={120} cy={186} rx={62} ry={14} fill={INK.wood} />
        </Layer>
      </g>
      <g transform={`rotate(${sway * 0.4} 120 184)`}>
        <R
          color={INK.leaf}
          w={9}
          start="none"
          end="cut"
          pts={[
            [120, 184],
            [118, 150],
            [124, 118],
            [120, 92]
          ]}
          draw={span(c, 0.3, 1.2)}
        />
        {left > 0 && (
          <g
            transform={`rotate(${sway} 121 104) translate(121 104) scale(${left}) translate(-121 -104)`}
          >
            <Layer opaque>
              <path
                d="M121 104 C 96 70, 62 74, 56 92 C 74 112, 104 116, 121 104 Z"
                fill={INK.leaf}
              />
            </Layer>
            <Layer opacity={0.6}>
              <path
                d="M118 104 C 100 96, 82 92, 66 92"
                stroke={INK.forest}
                strokeWidth={2}
                fill="none"
                strokeLinecap="round"
              />
            </Layer>
          </g>
        )}
        {right > 0 && (
          <g
            transform={`rotate(${-sway} 121 92) translate(121 92) scale(${right}) translate(-121 -92)`}
          >
            <Layer opaque>
              <path
                d="M121 92 C 140 56, 178 52, 188 68 C 172 92, 140 100, 121 92 Z"
                fill={INK.olive}
              />
            </Layer>
            <Layer opacity={0.6}>
              <path
                d="M124 92 C 140 82, 160 72, 180 68"
                stroke={INK.forest}
                strokeWidth={2}
                fill="none"
                strokeLinecap="round"
              />
            </Layer>
          </g>
        )}
      </g>
    </g>
  )
}

// The page settles, then the bookmark slips in across its corner and its tail sways.
const NewProject = ({ motion = 'off' }: Props) => {
  const { c, t, out } = useMotion(motion, 5.2, 1.8)
  const page = span(c, 0, 0.5)
  const sway = Math.sin(t * 1.3) * 3
  return (
    <g opacity={1 - out}>
      <g opacity={page} transform={`translate(0 ${(1 - page) * 8})`}>
        <Layer opaque>
          <rect
            x={66}
            y={48}
            width={104}
            height={132}
            rx={8}
            fill={INK.peach}
            transform="rotate(-4 118 114)"
          />
        </Layer>
      </g>
      <R
        color={INK.leaf}
        w={13}
        start="cut"
        pts={[
          [138, 40],
          [150, 62],
          [168, 84],
          [194, 100 + sway * 0.5],
          [222, 106 + sway]
        ]}
        draw={span(c, 0.4, 1.6)}
      />
    </g>
  )
}

// The ribbon comes in fine, knots up in the middle, and the knot keeps tugging at itself.
const KNOT: P[] = [
  [-4, 152],
  [40, 148],
  [72, 136],
  [88, 112],
  [108, 96],
  [128, 108],
  [116, 128],
  [94, 118],
  [104, 92],
  [132, 84],
  [152, 100],
  [140, 124],
  [116, 132],
  [130, 104],
  [158, 94],
  [170, 116],
  [150, 134],
  [176, 150],
  [236, 148]
]
const WentWrong = ({ motion = 'off' }: Props) => {
  const { c, t, out } = useMotion(motion, 5.8, 2.4)
  const tug = c > 2.2 ? Math.sin(t * 6) * 2.2 * Math.min(1, (c - 2.2) * 2) : 0
  const pts = KNOT.map(
    ([x, y], i) =>
      (i > 2 && i < KNOT.length - 3
        ? [x + tug * Math.sin(i * 1.7), y + tug * Math.cos(i * 1.3)]
        : [x, y]) as P
  )
  return <R color={INK.rose} w={14} pts={pts} draw={span(c, 0, 2.2)} from={out} />
}

// A rope barrier: two posts rise in, the ribbon slings across between them, sags and sways a little.
// (Was a tied bow until Nov 14: it read as a gift.)
function Post({ x, k }: { x: number; k: number }) {
  if (k <= 0) return null
  return (
    <g opacity={k} transform={`translate(0 ${(1 - k) * 10})`}>
      <Layer opaque>
        <ellipse cx={x} cy={180} rx={22} ry={7} fill={INK.wood} />
      </Layer>
      <Layer opaque>
        <rect x={x - 6} y={96} width={12} height={84} rx={5} fill={INK.wood} />
      </Layer>
      <Layer opaque>
        <circle cx={x} cy={94} r={9} fill={INK.wood} />
      </Layer>
    </g>
  )
}
const NoAccess = ({ motion = 'off' }: Props) => {
  const { c, t, out } = useMotion(motion, 5.2, 1.9)
  const settle = c > 1.3 ? Math.sin((c - 1.3) * 9) * Math.max(0, 1.9 - c) * 10 : 0
  const sway = Math.sin(t * 1.2) * 1.5
  const dip = 30 + settle + sway
  const pts: P[] = [
    [54, 104],
    [88, 104 + dip * 0.75],
    [120, 104 + dip],
    [152, 104 + dip * 0.75],
    [186, 104]
  ]
  return (
    <g opacity={1 - out}>
      <Post x={52} k={span(c, 0, 0.5)} />
      <Post x={188} k={span(c, 0.15, 0.65)} />
      <R color={INK.rose} w={13} end="none" pts={pts} draw={span(c, 0.6, 1.4)} />
    </g>
  )
}

// One ribbon draws across and pulls tight, then snaps: the torn ends spring apart and droop.
const WHOLE_L: P[] = [
  [-4, 116],
  [40, 115],
  [80, 114],
  [120, 114]
]
const WHOLE_R: P[] = [
  [244, 112],
  [200, 112],
  [160, 113],
  [120, 114]
]
const TORN_L: P[] = [
  [-4, 118],
  [40, 117],
  [74, 122],
  [92, 134]
]
const TORN_R: P[] = [
  [244, 110],
  [200, 112],
  [166, 106],
  [150, 94]
]
const LostConnection = ({ motion = 'off' }: Props) => {
  const { c, t, out } = useMotion(motion, 4.8, 2.2, 4)
  if (c < 1.1) {
    const draw = span(c, 0, 0.8)
    const pull = c > 0.8 ? Math.sin((c - 0.8) * 40) * (1.1 - c) * 6 : 0
    const pts: P[] = [
      [-4, 116],
      [60, 114 + pull],
      [120, 114 - pull],
      [180, 113 + pull],
      [244, 112]
    ]
    return <R color={INK.rose} w={20} end="none" pts={pts} draw={draw} />
  }
  const k = span(c, 1.1, 1.8)
  const drift = Math.sin(t * 1.1) * 3 * k
  const l = lerp(WHOLE_L, TORN_L, k),
    r = lerp(WHOLE_R, TORN_R, k)
  l[3] = [l[3][0], l[3][1] + drift]
  r[3] = [r[3][0], r[3][1] - drift]
  return (
    <g opacity={1 - out}>
      <R color={INK.rose} w={20} end="torn" pts={l} />
      <R color={INK.rose} w={20} end="torn" pts={r} />
    </g>
  )
}

// ---------------------------------------------------------------- the set

type Props = { motion?: Motion }
type Piece = {
  label: string
  kind: 'person' | 'ribbon'
  where: string
  view: string
  Art: (p: Props) => ReactElement
}

export const ILLO = {
  'create-workspace': {
    label: 'Create your workspace',
    kind: 'ribbon',
    where: 'Onboarding',
    view: '64 53 161 179',
    Art: CreateWorkspace
  },
  'ws-i': { label: 'Create your workspace', kind: 'ribbon', where: 'mock', view: '40 72 164 120', Art: WsWork },
  'ws-j': { label: 'Create your workspace', kind: 'ribbon', where: 'mock', view: '22 48 202 160', Art: WsSeats },
  'ws-k': { label: 'Create your workspace', kind: 'ribbon', where: 'mock', view: '40 72 164 120', Art: WsSheet },
  join: {
    label: 'Join from an invite',
    kind: 'person',
    where: 'Join a workspace',
    view: '0 30 232 194',
    Art: Join
  },
  'meet-duet': {
    label: 'Meet your Bobbin',
    kind: 'person',
    where: 'Every new Bobbin chat, Decided for you',
    view: '10 13 131 212',
    Art: MeetDuet
  },
  'nothing-today': {
    label: 'Nothing for today',
    kind: 'person',
    where: 'Today, new workspace',
    view: '5 15 230 206',
    Art: NothingToday
  },
  'no-chats': {
    label: 'No chats yet',
    kind: 'person',
    where: 'Chats, a chat with no messages',
    view: '0 69 240 144',
    Art: NoChats
  },
  'caught-up': {
    label: 'All caught up',
    kind: 'person',
    where: 'Today and the overlay, all done',
    view: '2 80 177 128',
    Art: CaughtUp
  },
  'connect-tools': {
    label: 'Connect your AI tools',
    kind: 'ribbon',
    where: 'Settings, Connectors',
    view: '0 68 240 101',
    Art: ConnectTools
  },
  'no-projects': {
    label: 'No projects yet',
    kind: 'ribbon',
    where: 'All projects, Decisions, Search',
    view: '-6 76 252 76',
    Art: NoProjects
  },
  'first-project': {
    label: 'Start your first project',
    kind: 'ribbon',
    where: 'Today, before your first project',
    view: '40 40 160 166',
    Art: FirstProject
  },
  'new-project': {
    label: 'New project, nothing in it',
    kind: 'ribbon',
    where: "A project's first page, Tasks, Artifacts",
    view: '56 30 183 158',
    Art: NewProject
  },
  'went-wrong': {
    label: 'Something went wrong',
    kind: 'ribbon',
    where: 'Errors, gone threads and chats',
    view: '0 71 240 93',
    Art: WentWrong
  },
  'no-access': {
    label: 'No access',
    kind: 'ribbon',
    where: "A project you're not in",
    view: '16 76 208 124',
    Art: NoAccess
  },
  'lost-connection': {
    label: 'Lost connection',
    kind: 'ribbon',
    where: 'Strip at the top of the page',
    view: '0 77 240 72',
    Art: LostConnection
  }
} satisfies Record<string, Piece>

export type IlloName = keyof typeof ILLO

/** One piece of the set, cropped to its art and multiplied onto the paper. Size it by height. */
export function Illo({
  name,
  className,
  motion = 'once'
}: {
  name: IlloName
  className?: string
  motion?: Motion
}) {
  const p: Piece = ILLO[name]
  return (
    <Scene
      label={p.label}
      viewBox={p.view}
      intrinsic
      className={cn('w-auto shrink-0 mix-blend-multiply', className)}
    >
      <p.Art motion={motion} />
    </Scene>
  )
}
