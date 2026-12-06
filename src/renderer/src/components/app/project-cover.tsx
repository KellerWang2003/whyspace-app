import { useState } from 'react'
import { PROJECTS } from '@/lib/workspace'
import { Ribbon, Scene, type P } from '@/components/brand/illo/kit'
import { PIGMENT } from '@/components/brand/hand'
import { BloomImage } from '@/components/brand/bloom'
import {
  MARK_COLORS,
  projectHex,
  projectWash,
  useProjectIcon,
  type MarkColor
} from './project-icon'

/* A project's cover on All projects. If the team uploaded a picture (Project settings) it shows that, developing
   through a bloom as it arrives (components/brand/bloom.tsx).
   Otherwise, or when the picture doesn't load, the placeholder: a painted ribbon in the project's own
   color over its wash, with a thinner ribbon in a second pigment. There's one placeholder per color,
   the same for every project of that color, so picking a color picks the cover (Keller, Dec 3). */

// The thinner ribbon's pigment, for each color.
const SECOND: Record<MarkColor, MarkColor> = {
  apricot: 'sky',
  rose: 'lavender',
  sky: 'apricot',
  leaf: 'apricot',
  lavender: 'rose',
  gray: 'apricot'
}

const CURVES: P[][] = [
  [
    [-10, 62],
    [60, 32],
    [130, 62],
    [190, 24],
    [260, 44]
  ],
  [
    [-10, 26],
    [70, 60],
    [140, 30],
    [200, 56],
    [260, 24]
  ],
  [
    [-10, 50],
    [50, 22],
    [120, 58],
    [180, 36],
    [260, 64]
  ],
  [
    [-10, 40],
    [55, 66],
    [120, 28],
    [185, 58],
    [260, 34]
  ]
]

export function ProjectCover({
  id,
  name,
  className = 'h-44',
  color: shown
}: {
  id: string
  name: string
  className?: string
  // A color's placeholder whatever the project's color is (the Components page).
  color?: MarkColor
}) {
  const own = useProjectIcon(id).color
  const color = shown ?? own
  const upload = shown ? undefined : PROJECTS.find((p) => p.id === id)?.cover
  // The link that didn't load, if one didn't: it ran out, or the picture was changed since.
  // The next load brings a new link, which gets its own try.
  const [broken, setBroken] = useState<string>()
  if (upload && upload !== broken)
    return (
      <BloomImage
        src={upload}
        alt={`${name} cover`}
        className={`${className} w-full`}
        onError={() => setBroken(upload)}
      />
    )
  const k = MARK_COLORS.indexOf(color)
  // A gray project's cover is painted in the brand's forest, as it was before forest left the colors.
  const mainHex = color === 'gray' ? PIGMENT.forest : projectHex(color)
  const wash = color === 'gray' ? '#E3EADB' : projectWash(color)
  const curve = CURVES[k % CURVES.length],
    thin = CURVES[(k + 1) % CURVES.length].map(([x, y]) => [x, y + 12] as P)
  return (
    <Scene
      viewBox="0 0 240 88"
      className={`${className} w-full`}
      style={{ background: wash }}
      seed={k + 2}
    >
      <Ribbon pts={curve} color={mainHex} w={26} start="cut" end="cut" opaque />
      <Ribbon pts={thin} color={projectHex(SECOND[color])} w={10} start="cut" end="cut" opaque />
    </Scene>
  )
}
