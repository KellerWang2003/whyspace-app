import { useId, type CSSProperties, type ReactNode } from 'react'
import { Shuffle } from 'lucide-react'
import { handPath } from '@/components/brand/hand'
import { Paint } from '@/components/brand/paint'
import { paintTint } from '@/components/brand/tint'
import { PersonAvatar } from '@/components/app/person'
import { Button } from '@/components/ui/button'
import { ME, PEOPLE } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import './duet-motion.css'
import {
  EYES,
  MOUTHS,
  PIGMENTS,
  PIGMENT_HEX,
  SHAPES,
  resetDuetFace,
  setDuetFace,
  shuffleFace,
  useDuetFace,
  type DuetFace
} from './duet-face'

// A person's Duet: its own face (never the person's photo), a painted pebble with a small ink face.
// A teammate's Duet carries its person's face as a small badge, so you can tell whose it is.
type Pt = [number, number]
const ring = (cx: number, cy: number, r: number, n = 8, ry = r): Pt[] =>
  Array.from({ length: n }, (_, i) => [
    cx + Math.cos((i / n) * Math.PI * 2) * r,
    cy + Math.sin((i / n) * Math.PI * 2) * ry
  ])

// With `hop` (only the main nav's Duet tab) it hops and grins when you hover it or its button. Every face blinks on its own now and then (duet-motion.css).
export function DuetAvatar({
  owner,
  face,
  badge,
  hop,
  className
}: {
  owner: string
  face?: DuetFace
  badge?: boolean
  hop?: boolean
  className?: string
}) {
  const live = useDuetFace(owner)
  const f = face ?? live
  const id = useId().replace(/:/g, '')
  const showBadge = badge ?? owner !== ME.id
  const name =
    owner === ME.id
      ? 'Your Bobbin'
      : `${PEOPLE[owner]?.name?.split(' ')[0] ?? 'A teammate'}’s Bobbin`
  return (
    <span
      role="img"
      aria-label={name}
      data-duet=""
      data-duet-hop={hop ? '' : undefined}
      style={{ '--duet-delay': `${-(f.seed % 6)}s` } as CSSProperties}
      className={cn('relative inline-flex size-6 shrink-0', className)}
    >
      <Pebble f={f} id={id} />
      {showBadge && (
        <PersonAvatar
          id={owner}
          className="absolute -right-[12%] -bottom-[12%] size-[48%] text-[0px] ring-[1.5px] ring-background"
        />
      )}
    </span>
  )
}

// Points around a center, one every 1/n of a turn from the top, at the distance r gives for each.
const around = (
  n: number,
  r: (i: number) => number,
  cx = 32,
  cy = 32,
  start = -Math.PI / 2
): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = start + (i / n) * Math.PI * 2
    return [cx + Math.cos(a) * r(i), cy + Math.sin(a) * r(i)]
  })

// The face's outline in its 64 box, and how far down the face sits so it stays inside a shape that narrows
// at the top (dy). Seven shapes that read apart even at the smallest size (Keller, Nov 24): round, a square
// note, a wide pebble, an arch, a triangle, a drop and a star. The rail's open tab grows it to the tab's size,
// so the paper follows the paint.
export function duetOutline(f: DuetFace): { d: string; transform?: string; dy: number } {
  const seed = f.seed
  switch (f.shape) {
    case 'note':
      return {
        d: handPath(
          [
            [8, 8],
            [56, 8],
            [56, 56],
            [8, 56]
          ],
          { seed, radius: 7, wobble: 1.1, unevenCorners: 0.5 }
        ),
        transform: 'rotate(-6 32 32)',
        dy: 0
      }
    case 'pebble':
      return {
        d: handPath(ring(32, 34, 31, 10, 22), {
          seed,
          radius: 12,
          wobble: 0.9,
          unevenCorners: 0.3
        }),
        transform: 'rotate(-8 32 32)',
        dy: 1
      }
    case 'arch': {
      // Straight sides and a flat foot under a round top.
      const top = Array.from({ length: 7 }, (_, i): Pt => {
        const a = Math.PI + ((i + 1) / 8) * Math.PI
        return [32 + Math.cos(a) * 23, 30 + Math.sin(a) * 25]
      })
      return {
        d: handPath([[9, 59], [9, 30], ...top, [55, 30], [55, 59]], {
          seed,
          radius: 6,
          wobble: 0.9,
          unevenCorners: 0.4
        }),
        dy: 4
      }
    }
    case 'triangle':
      return {
        d: handPath(
          [
            [32, 0],
            [64, 60],
            [0, 60]
          ],
          { seed, radius: 10, wobble: 1, unevenCorners: 0.4 }
        ),
        dy: 9
      }
    case 'drop':
      // A round belly with a point on top.
      return {
        d: handPath([[32, 1], ...around(14, () => 22, 32, 39, -Math.PI / 4).slice(0, 11)], {
          seed,
          radius: 4,
          wobble: 0.8,
          unevenCorners: 0.3
        }),
        dy: 6
      }
    case 'star':
      return {
        d: handPath(
          around(10, (i) => (i % 2 ? 20 : 33), 32, 35),
          { seed, radius: 8, wobble: 0.6, unevenCorners: 0.3 }
        ),
        dy: 3
      }
    default:
      return {
        d: handPath(ring(32, 32, 28), { seed, radius: 16, wobble: 1, unevenCorners: 0.3 }),
        dy: 0
      }
  }
}

// The color at MARK_STRENGTH (Nov 14), the same as the project tiles beside it.
export const duetTint = (f: DuetFace) => paintTint(PIGMENT_HEX[f.pigment])

// The paint and each moving part of the face are their own layer (an svg in the same 64 box, stacked), so the
// blink, hop and grin move whole elements. Moving groups inside one svg left Electron's paint stale: an eye or
// the mouth could stay missing until a hover repainted it (Keller, Nov 17).
const LAYER = 'pointer-events-none absolute inset-0 size-full overflow-visible'
function Layer({
  className,
  style,
  children
}: {
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn(LAYER, className)} style={style}>
      {children}
    </svg>
  )
}

function Pebble({ f, id }: { f: DuetFace; id: string }) {
  const o = duetOutline(f)
  const shape = <path d={o.d} transform={o.transform} />
  const { bg, ink } = duetTint(f)
  const L = 23.5
  const R = 40.5
  const dy = o.dy
  const y = 30 + dy
  const dot = (x: number) => <circle cx={x} cy={y} r={3.6} fill={ink} />
  const arc = (x: number) => (
    <path
      d={`M${x - 3.6} ${y + 1} Q${x} ${y - 4} ${x + 3.6} ${y + 1}`}
      fill="none"
      stroke={ink}
      strokeWidth={3}
      strokeLinecap="round"
    />
  )
  const tall = (x: number) => <ellipse cx={x} cy={y} rx={2.8} ry={4.4} fill={ink} />
  return (
    <span className="duet-all absolute inset-0">
      <Layer>
        <defs>
          <Paint id={`d${id}`} level="soft" seed={f.seed} />
        </defs>
        {/* A flat base under the paint fills its lighter blooms, so the color stays deep. */}
        <g fill={bg} opacity={0.55} transform="translate(32 32) scale(0.9) translate(-32 -32)">
          {shape}
        </g>
        <g fill={bg} filter={`url(#d${id})`}>
          {shape}
        </g>
      </Layer>
      <span className="duet-calm absolute inset-0">
        {/* The blink and the grin squash around the eyes, which sit lower in some shapes. */}
        <Layer className="duet-eyes" style={{ transformOrigin: `50% ${((30 + dy) / 64) * 100}%` }}>
          {f.eyes === 'dots' && (
            <>
              {dot(L)}
              {dot(R)}
            </>
          )}
          {f.eyes === 'happy' && (
            <>
              {arc(L)}
              {arc(R)}
            </>
          )}
          {f.eyes === 'wide' && (
            <>
              {tall(L)}
              {tall(R)}
            </>
          )}
          {f.eyes === 'wink' && (
            <>
              {dot(L)}
              {arc(R)}
            </>
          )}
        </Layer>
        {f.mouth !== 'none' && (
          <Layer>
            {f.mouth === 'smile' && (
              <path
                d={`M27 ${39 + dy} Q32 ${44.5 + dy} 37 ${39 + dy}`}
                fill="none"
                stroke={ink}
                strokeWidth={3}
                strokeLinecap="round"
              />
            )}
            {f.mouth === 'flat' && (
              <path d={`M28 ${41 + dy} H36`} stroke={ink} strokeWidth={3} strokeLinecap="round" />
            )}
          </Layer>
        )}
      </span>
      {/* The grin it shows on hover: happy eyes and an open smile. A face with no mouth only gets the happy eyes. */}
      <Layer className="duet-joy" style={{ transformOrigin: `50% ${((36 + dy) / 64) * 100}%` }}>
        {arc(L)}
        {arc(R)}
        {f.mouth !== 'none' && (
          <path
            d="M26 38 Q32 39.5 38 38 Q37 46 32 46 Q27 46 26 38 Z"
            transform={`translate(0 ${dy})`}
            fill={ink}
            stroke={ink}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
        )}
      </Layer>
    </span>
  )
}

// Make your Duet’s face: color, shape, eyes and mouth, each a row of small previews. Opens from your Duet’s face at the top of the Duet list.
const PARTS: [string, keyof DuetFace, readonly string[]][] = [
  ['Color', 'pigment', PIGMENTS],
  ['Shape', 'shape', SHAPES],
  ['Eyes', 'eyes', EYES],
  ['Mouth', 'mouth', MOUTHS]
]

export function DuetFaceMaker({ className }: { className?: string }) {
  const f = useDuetFace(ME.id)
  return (
    <div className={cn('flex items-start gap-5', className)}>
      <div className="flex flex-col items-center gap-2">
        <DuetAvatar owner={ME.id} className="size-20" />
        <Button variant="ghost" size="sm" onClick={() => setDuetFace(ME.id, shuffleFace())}>
          <Shuffle />
          Shuffle
        </Button>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {PARTS.map(([label, key, values]) => (
          <div key={key} role="radiogroup" aria-label={label} className="flex items-center gap-2">
            <span className="w-12 shrink-0 text-xs text-muted-foreground">{label}</span>
            <div className="flex flex-wrap gap-1">
              {values.map((v) => {
                const on = f[key] === v
                return (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${label}: ${v}`}
                    onClick={() => setDuetFace(ME.id, { [key]: v })}
                    className={cn(
                      'flex size-8 cursor-pointer items-center justify-center rounded-full outline-none transition focus-ring',
                      on ? 'ring-2 ring-foreground/60' : 'hover:ring-2 hover:ring-foreground/15'
                    )}
                  >
                    {key === 'pigment' ? (
                      <span
                        className="size-5 rounded-full"
                        style={{ background: paintTint(PIGMENT_HEX[v as DuetFace['pigment']]).bg }}
                      />
                    ) : (
                      <DuetAvatar
                        owner={ME.id}
                        face={{ ...f, [key]: v }}
                        badge={false}
                        className="size-6"
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => resetDuetFace(ME.id)}
          className="cursor-pointer self-start pl-14 text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          Reset
        </button>
      </div>
    </div>
  )
}
