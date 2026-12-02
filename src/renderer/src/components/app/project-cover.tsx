import { useState } from 'react'
import { PROJECTS } from '@/lib/workspace'
import { Ribbon, Scene, type P } from '@/components/brand/illo/kit'
import { PIGMENT } from '@/components/brand/hand'
import {
  MARK_COLORS,
  MARK_HEX,
  MARK_WASH,
  hashId,
  useProjectIcon,
  type MarkColor
} from './project-icon'

// Covers paint apricot yellower than its tile (Keller, Dec 2): the marker texture darkens a wide ribbon
// back toward the old orange.
const COVER_HEX: Partial<Record<MarkColor, string>> = { apricot: '#F3C14D' }
const COVER_WASH: Partial<Record<MarkColor, string>> = { apricot: '#FFF3D1' }
const coverHex = (c: MarkColor) => COVER_HEX[c] ?? MARK_HEX[c]

/* A project's cover on All projects. If the team uploaded a picture (Project settings) it shows that.
   Otherwise, or when the picture doesn't load, the default: a painted ribbon in the project's own
   color over its wash, with a thinner ribbon in a second pigment. */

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
  className = 'h-44'
}: {
  id: string
  name: string
  className?: string
}) {
  const { color } = useProjectIcon(id)
  const upload = PROJECTS.find((p) => p.id === id)?.cover
  // The link that didn't load, if one didn't: it ran out, or the picture was changed since.
  // The next load brings a new link, which gets its own try.
  const [broken, setBroken] = useState<string>()
  if (upload && upload !== broken)
    return (
      <img
        src={upload}
        alt={`${name} cover`}
        className={`${className} w-full object-cover`}
        onError={() => setBroken(upload)}
      />
    )
  const h = hashId(id)
  const pigments = MARK_COLORS.filter((c) => c !== 'gray')
  const main = color
  // A gray project's cover is painted in the brand's forest, as it was before forest left the colors.
  const mainHex = main === 'gray' ? PIGMENT.forest : coverHex(main)
  const wash = main === 'gray' ? '#E3EADB' : (COVER_WASH[main] ?? MARK_WASH[main])
  const second = pigments.filter((c) => c !== main)[h % (pigments.length - 1)]
  const curve = CURVES[h % CURVES.length],
    thin = CURVES[(h + 1) % CURVES.length].map(([x, y]) => [x, y + 12] as P)
  return (
    <Scene
      viewBox="0 0 240 88"
      className={`${className} w-full`}
      style={{ background: wash }}
      seed={(h % 7) + 2}
    >
      <Ribbon pts={curve} color={mainHex} w={26} start="cut" end="cut" opaque />
      <Ribbon pts={thin} color={coverHex(second)} w={10} start="cut" end="cut" opaque />
    </Scene>
  )
}
