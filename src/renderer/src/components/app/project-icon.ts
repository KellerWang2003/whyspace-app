import {
  BookOpen,
  Briefcase,
  Camera,
  Cat,
  Coffee,
  Code,
  FlaskConical,
  Gift,
  Globe,
  GraduationCap,
  Heart,
  Leaf,
  Lightbulb,
  Megaphone,
  Music,
  Palette,
  PenTool,
  Rocket,
  Smartphone,
  Sprout,
  Star,
  Target,
  Users,
  type LucideIcon
} from 'lucide-react'
import { PIGMENT } from '@/components/brand/hand'
import { PROJECTS, saveProject, useDataVersion } from '@/lib/workspace'

// Project icons (Nov 11): each project's icon is drawn in one pigment, with no tile (Plain; Wash and Painted are kept in MarkTile),
// Anyone can change it from the mark in the project header. Every project has an icon: the letter option is gone (Keller, Nov 14: "so ugly").
export const PROJECT_ICONS: [string, LucideIcon][] = [
  ['cat', Cat],
  ['graduation', GraduationCap],
  ['gift', Gift],
  ['sprout', Sprout],
  ['users', Users],
  ['phone', Smartphone],
  ['rocket', Rocket],
  ['megaphone', Megaphone],
  ['palette', Palette],
  ['flask', FlaskConical],
  ['briefcase', Briefcase],
  ['book', BookOpen],
  ['camera', Camera],
  ['music', Music],
  ['heart', Heart],
  ['star', Star],
  ['leaf', Leaf],
  ['globe', Globe],
  ['coffee', Coffee],
  ['code', Code],
  ['pen', PenTool],
  ['bulb', Lightbulb],
  ['target', Target]
]
export const ICON_OF = Object.fromEntries(PROJECT_ICONS) as Record<string, LucideIcon>

// Lavender took the dark green's place (Keller, Nov 24): leaf and forest looked the same side by side,
// and forest stays for primary actions. A project saved as forest shows in lavender (useProjectIcon).
export const MARK_COLORS = ['apricot', 'rose', 'sky', 'leaf', 'lavender', 'gray'] as const
export type MarkColor = (typeof MARK_COLORS)[number]
export const MARK_HEX: Record<MarkColor, string> = {
  apricot: PIGMENT.apricot,
  rose: PIGMENT.rose,
  sky: PIGMENT.sky,
  leaf: PIGMENT.leaf,
  lavender: PIGMENT.lavender,
  gray: '#8A8A83'
}
// Ink reads on the light pigments; the deeper ones take a white icon.
export const MARK_INK: Record<MarkColor, string> = {
  apricot: '#2B2B27',
  rose: '#2B2B27',
  sky: PIGMENT.paper,
  leaf: PIGMENT.paper,
  lavender: PIGMENT.paper,
  gray: PIGMENT.paper
}

// Wash look: a pale tile of the pigment, with the icon in the pigment itself.
export const MARK_WASH: Record<MarkColor, string> = {
  apricot: PIGMENT.apricotWash,
  rose: PIGMENT.roseWash,
  sky: PIGMENT.skyWash,
  leaf: PIGMENT.leafWash,
  lavender: PIGMENT.lavenderWash,
  gray: '#EDEDE8'
}
export const MARK_WASH_INK: Record<MarkColor, string> = {
  apricot: '#CF9420',
  rose: '#D45A83',
  sky: '#4E87AB',
  leaf: PIGMENT.leaf,
  lavender: '#7A64B3',
  gray: '#6B6B64'
}

// A project's theme (Keller, Dec 3): its icon's color, painted on its cover and washed behind Latest
// updates on its Home. Apricot paints yellower than its tile (Dec 2): the marker texture darkens a wide
// ribbon back toward the old orange.
export const projectHex = (c: MarkColor): string => (c === 'apricot' ? '#F3C14D' : MARK_HEX[c])
export const projectWash = (c: MarkColor): string => (c === 'apricot' ? '#FFF3D1' : MARK_WASH[c])
// Each color's hue in oklch, for tinting gray toward it (the Active projects nav's backdrop, Keller, Dec 5). Gray has
// none.
export const MARK_HUE: Record<MarkColor, number | null> = {
  apricot: 85,
  rose: 5,
  sky: 235,
  leaf: 135,
  lavender: 295,
  gray: null
}

export type ProjectIcon = { icon?: string; color: MarkColor }

export function hashId(s: string) {
  let h = 7
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

// A new project: an icon and a pigment picked from its name, so new projects differ before anyone changes them.
const DEFAULT_ICONS = ['star', 'rocket', 'target', 'bulb', 'globe', 'book', 'leaf', 'heart']
const pickIcon = (id: string) => DEFAULT_ICONS[(hashId(id) >> 3) % DEFAULT_ICONS.length]
export const defaultIcon = (id: string): ProjectIcon => ({
  icon: pickIcon(id),
  color: (['apricot', 'sky', 'rose', 'leaf'] as const)[hashId(id) % 4]
})
// The icon to draw: the chosen one, or one picked from the id for a name the app doesn't know.
export const iconOf = (icon: ProjectIcon, id: string): LucideIcon =>
  ICON_OF[icon.icon ?? ''] ?? ICON_OF[pickIcon(id)]

export const isMarkColor = (c: string): c is MarkColor =>
  (MARK_COLORS as readonly string[]).includes(c)

// A project's icon and color, as the team picked them. Anyone in the project can change them.
export function useProjectIcon(id: string): ProjectIcon {
  useDataVersion()
  return projectIcon(id)
}

// The same, outside a component: what's loaded now.
export function projectIcon(id: string): ProjectIcon {
  const p = PROJECTS.find((x) => x.id === id)
  if (!p) return defaultIcon(id)
  const color = p.color === 'forest' ? 'lavender' : p.color
  return { icon: p.icon, color: isMarkColor(color) ? color : 'gray' }
}

// A project's mark as the folded pill draws it. The pill has a window of its own that loads nothing, so the
// overlay's other window sends it the marks to draw (pillMarks).
export type PillMark = { id: string; name: string; icon: ProjectIcon }
export const pillMarks = (ids: string[]): PillMark[] =>
  ids.map((id) => ({
    id,
    name: PROJECTS.find((p) => p.id === id)?.name ?? id,
    icon: projectIcon(id)
  }))

export const setProjectIcon = (id: string, next: ProjectIcon) =>
  saveProject(
    id,
    { icon: next.icon ?? pickIcon(id), color: next.color },
    undefined,
    'The new icon didn’t save. Try again.'
  )
