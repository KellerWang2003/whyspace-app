import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Check, MessageCircle, Plus, Search, Spline } from 'lucide-react'
import { MarkIcon, StatusLegend } from '@/components/app/status-badge'
import { PIGMENT } from '@/components/brand/hand'
import { MarksRow } from '@/app/card'
import { decisionsOf } from '@/app/card-model'
import { SURE_LABEL, SURE_LEVELS } from '@/app/duet'
import { SureMark } from '@/app/sure-mark'
import { MARKS, MARK_CHAR, MARK_LABEL } from '@/lib/marks'
import { cn } from '@/lib/utils'
import { ARTIFACTS, DECISIONS, TASKS, WEEK_SUMMARY } from '@/lib/workspace'
import { Code, Group, Specimen } from './kit'
import {
  cssVar,
  family,
  lengthPx,
  lightness,
  px,
  shadowOf,
  toHex,
  tracking,
  useComputed
} from './measure'
import { pilotProject } from './pilot'

/* ---------- Type ---------- */

// Each role with a line the product really shows in it, from the pilot workspace when it's there.
function roles(): { cls: string; text: string }[] {
  const project = pilotProject()
  const decision = DECISIONS.find((d) => d.project === project?.id && d.tool && d.when)
  const knot = TASKS.find((t) => t.project === project?.id)
  return [
    { cls: 'type-display', text: 'Welcome back' },
    { cls: 'type-title', text: decision?.title ?? 'Change the brand color from red to blue' },
    { cls: 'type-heading', text: 'Start with a thread' },
    { cls: 'type-subhead', text: 'Duet settings' },
    { cls: 'type-section', text: 'While you were away' },
    {
      cls: 'type-prose',
      text:
        (project && WEEK_SUMMARY[project.id]) ??
        'The brand color is now blue, but the posters are still red.'
    },
    { cls: 'type-body', text: knot?.title ?? 'Plan the 15-second promo video' },
    { cls: 'type-label', text: 'Waiting for you' },
    {
      cls: 'type-caption',
      text: decision
        ? [decision.by, decision.tool, decision.when].filter(Boolean).join(' · ')
        : 'Trevor · Claude · Oct 22'
    },
    { cls: 'type-code', text: '--hifi-row-height' }
  ]
}

const SPEC_COLS = 'md:grid-cols-[104px_minmax(0,1fr)_64px_64px_48px_112px]'

function Spec({ children }: { children: ReactNode }) {
  return <span className="type-caption text-muted-foreground tabular-nums">{children}</span>
}

function TypeRow({ cls, text }: { cls: string; text: string }) {
  const [ref, c] = useComputed<HTMLParagraphElement>()
  return (
    <div className={cn('grid items-baseline gap-x-6 gap-y-2 py-5', SPEC_COLS)}>
      <Code>{cls}</Code>
      <p ref={ref} className={cn(cls, 'min-w-0 text-pretty')}>
        {text}
      </p>
      <div className="flex gap-4 md:contents">
        <Spec>{c && `${px(c.fontSize)}/${px(c.lineHeight)}`}</Spec>
        <Spec>{c && tracking(c.letterSpacing, c.fontSize)}</Spec>
        <Spec>
          {c &&
            (parseFloat(c.webkitTextStrokeWidth) > 0
              ? `${c.fontWeight}, +${parseFloat(c.webkitTextStrokeWidth)}px stroke`
              : c.fontWeight)}
        </Spec>
        <Spec>{c && family(c.fontFamily)}</Spec>
      </div>
    </div>
  )
}

export function TypeSection() {
  return (
    <div>
      <div
        className={cn('hidden gap-x-6 pb-3 type-label text-muted-foreground md:grid', SPEC_COLS)}
        aria-hidden
      >
        <span>Role</span>
        <span />
        <span>Size</span>
        <span>Tracking</span>
        <span>Weight</span>
        <span>Font</span>
      </div>
      <div className="divide-y border-t">
        {roles().map((r) => (
          <TypeRow key={r.cls} {...r} />
        ))}
      </div>
    </div>
  )
}

/* ---------- Color ---------- */

// Every color variable the app reads (charts are left out: no screen draws one).
const APP_TOKENS = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--destructive',
  '--border',
  '--input',
  '--ring',
  '--sidebar',
  '--sidebar-foreground',
  '--sidebar-primary',
  '--sidebar-primary-foreground',
  '--sidebar-accent',
  '--sidebar-accent-foreground',
  '--sidebar-border',
  '--sidebar-ring',
  '--hifi-layer',
  '--hifi-badge'
]

// The brand colors globals.css puts on those variables, by their design system names. Every other one is a gray.
const BRAND: [string, string][] = [
  ['--color-paper', 'Paper'],
  ['--color-layer', 'Layer'],
  ['--color-leaf', 'Leaf'],
  ['--color-rose-ink', 'Rose ink'],
  ['--color-forest', 'Forest'],
  ['--color-badge', 'Ink']
]

// Variables that share a value share a swatch, lightest first, so the real palette shows.
function appPalette() {
  const byHex = new Map<string, string[]>()
  for (const name of APP_TOKENS) {
    const hex = toHex(cssVar(name))
    byHex.set(hex, [...(byHex.get(hex) ?? []), name])
  }
  const named = new Map(BRAND.map(([v, label]) => [toHex(cssVar(v)), label]))
  return [...byHex]
    .map(([hex, names]) => ({ hex, names, label: named.get(hex) }))
    .sort((a, b) => lightness(b.hex) - lightness(a.hex))
}

const words = (key: string) =>
  key
    .replace(/([A-Z])/g, ' $1')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase())

function Chip({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('block rounded-md border border-foreground/10', className)}
      style={{ background: color }}
    />
  )
}

function Swatches({ colors }: { colors: ReturnType<typeof appPalette> }) {
  return (
    <ul className="divide-y border-y">
      {colors.map(({ hex, names, label }) => (
        <li key={hex} className="flex items-center gap-4 py-2.5">
          <Chip color={`var(${names[0]})`} className="h-8 w-14 shrink-0" />
          <span className="flex w-18 shrink-0 flex-col">
            {label && <span className="type-label">{label}</span>}
            <Code className="text-foreground">{hex}</Code>
          </span>
          <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5">
            {names.map((n) => (
              <Code key={n}>{n}</Code>
            ))}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function ColorSection() {
  const app = appPalette()
  const inApp = new Set(app.map((c) => c.hex))
  const pigments = (Object.entries(PIGMENT) as [string, string][]).filter(
    ([, hex]) => !inApp.has(hex.toUpperCase())
  )
  return (
    <>
      <Group title="Brand">
        <Swatches colors={app.filter((c) => c.label)} />
      </Group>
      <Group title="Grays" note="Text and secondary actions">
        <Swatches colors={app.filter((c) => !c.label)} />
      </Group>
      <Group title="Pigments" note="Project tiles, thread icons and illustrations">
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
          {pigments.map(([key, hex]) => (
            <div key={key} className="flex flex-col gap-2">
              <Chip color={hex} className="h-16" />
              <span className="type-label">{words(key)}</span>
              <Code>{hex.toUpperCase()}</Code>
            </div>
          ))}
        </div>
      </Group>
      <Group
        title="Focus"
        note="One look for everything you can click: 2px in --ring, inside the edge (focus-ring). Fields keep a leaf border."
      >
        <div className="flex flex-wrap items-center gap-4">
          {[
            ['Button', 'h-9 rounded-md bg-primary px-4 text-sm text-primary-foreground'],
            ['Tab', 'h-9 rounded-lg px-2 text-sm'],
            ['Row', 'h-9 w-44 rounded-lg bg-background px-2.5 text-sm'],
            ['Card', 'h-24 w-40 rounded-card border bg-paper p-3 text-sm']
          ].map(([label, look]) => (
            <span
              key={label}
              className={cn('flex items-center outline-2 -outline-offset-2 outline-ring', look)}
            >
              {label}
            </span>
          ))}
        </div>
      </Group>
    </>
  )
}

/* ---------- Marks ---------- */

export function MarksSection() {
  const project = pilotProject()
  const promo = ARTIFACTS.find((a) => a.project === project?.id && decisionsOf(a, TASKS).length > 1)
  return (
    <>
      <Group title="Shapes" note="Shape first, color backs it">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          {MARKS.map((m) => (
            <div key={m} className="flex flex-col gap-3">
              <span className="flex items-end gap-3">
                <MarkIcon mark={m} className="size-8" />
                <MarkIcon mark={m} className="size-4" />
                <MarkIcon mark={m} className="size-3" />
              </span>
              <span className="flex items-baseline gap-2 type-label">
                {MARK_LABEL[m]}
                <Code>{MARK_CHAR[m]}</Code>
              </span>
            </div>
          ))}
        </div>
      </Group>
      <Group title="Legend">
        <StatusLegend />
      </Group>
      {promo && (
        <Group title="In a row" note={promo.name}>
          <MarksRow decisions={decisionsOf(promo, TASKS)} />
        </Group>
      )}
      <Group title="How sure" note="What your Duet decided">
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          {SURE_LEVELS.map((s) => (
            <span key={s} className="flex items-center gap-2 type-label">
              <SureMark sure={s} />
              {SURE_LABEL[s]}
            </span>
          ))}
        </div>
      </Group>
    </>
  )
}

/* ---------- Icons ---------- */

// The sizes the app draws Lucide icons at, and what draws them there.
const ICON_SIZES: { cls: string; n: number; where: string }[] = [
  { cls: 'size-3', n: 3, where: 'Small buttons, badges' },
  { cls: 'size-3.5', n: 3.5, where: 'Thread icons, rows' },
  { cls: 'size-4', n: 4, where: 'Buttons, menus' },
  { cls: 'size-5', n: 5, where: 'Thread page, the rail' }
]
const ICONS = [Plus, Check, Search, MessageCircle, Spline]

export function IconsSection() {
  const unit = lengthPx(cssVar('--spacing'))
  return (
    <Group title="Sizes" note="Lucide, every stroke at 1.5px">
      <ul className="divide-y border-y">
        {ICON_SIZES.map((s) => (
          <li
            key={s.cls}
            className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-4 py-3 sm:grid-cols-[72px_160px_minmax(0,1fr)]"
          >
            <Code className="text-foreground">{s.cls}</Code>
            <span className="flex items-center gap-3">
              {ICONS.map((Icon, i) => (
                <Icon key={i} aria-hidden className={s.cls} />
              ))}
            </span>
            <span className="col-start-2 type-caption text-muted-foreground sm:col-start-auto">
              <span className="tabular-nums">{s.n * unit}px</span>, {s.where.toLowerCase()}
            </span>
          </li>
        ))}
      </ul>
    </Group>
  )
}

/* ---------- Spacing ---------- */

// Steps of the 4px scale the app's paddings and gaps use most.
const STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 6, 8, 12, 16]

export function SpacingSection() {
  const unit = lengthPx(cssVar('--spacing'))
  const row = `${lengthPx(cssVar('--hifi-row-height'))}px tall, ${lengthPx(cssVar('--hifi-row-x'))}px at the sides`
  const tile = `${lengthPx(cssVar('--hifi-tile-y'))}px top and bottom, ${lengthPx(cssVar('--hifi-tile-x'))}px at the sides`
  return (
    <>
      <Group
        title="Scale"
        note={
          <>
            One step is <Code>--spacing</Code>
          </>
        }
      >
        <ul className="flex flex-col gap-2.5">
          {STEPS.map((n) => (
            <li key={n} className="grid grid-cols-[40px_48px_minmax(0,1fr)] items-center gap-4">
              <Code className="text-foreground">{n}</Code>
              <span className="type-caption text-muted-foreground tabular-nums">{n * unit}px</span>
              <span
                aria-hidden
                className="h-2 rounded-[1px] bg-foreground"
                style={{ width: `calc(var(--spacing) * ${n})` }}
              />
            </li>
          ))}
        </ul>
      </Group>
      <Group title="Padding" note="Rows and tiles get more room">
        <div className="flex flex-wrap gap-x-10 gap-y-6">
          <Specimen name="Row" note={`${row}; project navigation`}>
            <div
              className="flex w-56 items-center justify-between rounded-md bg-muted text-sm"
              style={{ height: 'var(--hifi-row-height)', paddingInline: 'var(--hifi-row-x)' }}
            >
              Home<span className="text-xs text-muted-foreground tabular-nums">6</span>
            </div>
          </Specimen>
          <Specimen name="Tile" note={`${tile}; a project's threads`}>
            <div data-tile className="flex w-72 flex-col gap-1 bg-muted/60 text-sm">
              <span className="font-medium">Brand</span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                Give Whiskr a look that cats can see and owners like.
              </span>
            </div>
          </Specimen>
        </div>
      </Group>
    </>
  )
}

/* ---------- Radius ---------- */

// The radii the screens actually use, from the small menu items to the round avatars.
const RADII: { cls: string; where: string }[] = [
  { cls: 'rounded-sm', where: 'Menu items, keys' },
  { cls: 'rounded-md', where: 'Inputs, menus' },
  { cls: 'rounded-2xl', where: 'Panels inside a card, list rows' },
  { cls: 'rounded-xl', where: 'Project marks, artifact cards' },
  { cls: 'rounded-card', where: 'Cards' },
  { cls: 'rounded-sheet', where: 'The page sheet, a project’s panel, the sign-in art' },
  { cls: 'rounded-dialog', where: 'Dialogs, Settings, a drawer as an overlay' },
  { cls: 'rounded-[var(--hifi-button-radius)]', where: 'Buttons, segmented controls' },
  { cls: 'rounded-full', where: 'Badges, avatars' }
]

// Corners inside corners (Keller, Nov 16): the inner radius is the outer radius minus the space between them, so
// the gap is the same width all the way round. Each pair the screens draw, measured.
const CONCENTRIC: { name: string; where: string; outer: string; inner: string }[] = [
  {
    name: 'rounded-window › rounded-sheet',
    where: 'The window and the paper sheet',
    outer: 'rounded-window bg-sidebar p-(--sheet-gap)',
    inner: 'rounded-sheet bg-background'
  },
  {
    name: 'rounded-tray › rounded-tray-inner',
    where: 'A tray and its paper rows',
    outer: 'rounded-tray bg-sidebar p-(--tray-pad)',
    inner: 'rounded-tray-inner bg-background'
  },
  {
    name: 'rounded-card › rounded-card-inner',
    where: 'A Working now card and what they’re doing',
    outer: 'rounded-card border bg-card p-3.5',
    inner: 'rounded-card-inner bg-muted'
  },
  {
    name: 'rounded-xl › rounded-picture',
    where: 'An artifact card and its picture',
    outer: 'rounded-xl bg-muted p-3',
    inner: 'rounded-picture bg-background'
  },
  {
    name: '--menu-radius › --menu-item-radius',
    where: 'A menu and its items',
    outer: 'rounded-(--menu-radius) bg-background p-(--menu-pad) ring-1 ring-border',
    inner: 'rounded-(--menu-item-radius) bg-muted'
  },
  {
    name: 'rounded-overlay › rounded-overlay-card',
    where: 'The overlay and its card',
    outer: 'rounded-overlay bg-sidebar p-(--overlay-pad)',
    inner: 'rounded-overlay-card bg-card'
  },
  {
    name: 'rounded-composer › rounded-composer-inner',
    where: 'A chat’s message box and the message you’re replying to',
    outer: 'rounded-composer bg-muted p-(--composer-pad)',
    inner: 'rounded-composer-inner bg-background'
  },
  {
    name: 'rounded-dialog › rounded-settings-close',
    where: 'Settings and its close button',
    outer: 'rounded-dialog bg-background p-(--settings-close-inset) ring-1 ring-border',
    inner: 'rounded-settings-close bg-muted'
  }
]

function ConcentricTile({ name, where, outer, inner }: (typeof CONCENTRIC)[number]) {
  const [outerRef, o] = useComputed<HTMLDivElement>()
  const [innerRef, i] = useComputed<HTMLDivElement>()
  const [gap, setGap] = useState<number | null>(null)
  useLayoutEffect(() => {
    const a = outerRef.current?.getBoundingClientRect()
    const b = innerRef.current?.getBoundingClientRect()
    if (a && b) setGap(Math.round(b.left - a.left))
  }, [o, i, outerRef, innerRef])
  return (
    <Specimen
      name={name}
      note={
        o &&
        i &&
        gap !== null && (
          <>
            {px(o.borderTopLeftRadius)}px − {gap}px = {px(i.borderTopLeftRadius)}px,{' '}
            {where.toLowerCase()}
          </>
        )
      }
    >
      <div ref={outerRef} className={cn('flex h-24 w-40', outer)}>
        <div ref={innerRef} className={cn('flex-1', inner)} />
      </div>
    </Specimen>
  )
}

function RadiusTile({ cls, where }: { cls: string; where: string }) {
  const [ref, c] = useComputed<HTMLDivElement>()
  const r = c ? parseFloat(c.borderTopLeftRadius) : 0
  return (
    <Specimen
      name={cls}
      note={
        c && (
          <>
            {r > 999 ? 'Full' : `${px(c.borderTopLeftRadius)}px`}, {where.toLowerCase()}
          </>
        )
      }
    >
      <div ref={ref} className={cn('size-20 bg-muted', cls)} />
    </Specimen>
  )
}

export function RadiusSection() {
  const base = lengthPx(cssVar('--radius'))
  return (
    <>
      <Group
        title="Scale"
        note={
          <>
            <Code>--radius</Code> is {base}px
          </>
        }
      >
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 xl:grid-cols-4">
          {RADII.map((r) => (
            <RadiusTile key={r.cls} {...r} />
          ))}
        </div>
      </Group>
      <Group
        title="Concentric"
        note={
          <>
            A corner inside a corner: the outer radius minus the space between them. It starts from{' '}
            <Code>--window-radius</Code>, the window’s own corners.
          </>
        }
      >
        <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
          {CONCENTRIC.map((c) => (
            <ConcentricTile key={c.name} {...c} />
          ))}
        </div>
      </Group>
    </>
  )
}

/* ---------- Elevation ---------- */

const SHADOWS: { cls: string; where: string }[] = [
  { cls: 'shadow-none', where: 'Everything: fills and hairlines instead' },
  { cls: 'shadow-xs', where: 'Inputs and outline buttons ask for it; the theme takes it off' },
  { cls: 'shadow-sm', where: 'Menus, popovers and dialogs ask for it; the theme takes it off' }
]

function ShadowTile({ cls, where }: { cls: string; where: string }) {
  const [ref, c] = useComputed<HTMLDivElement>()
  return (
    <Specimen
      name={cls}
      note={
        c && (
          <>
            {shadowOf(c.boxShadow)}
            <br />
            {where}
          </>
        )
      }
    >
      <div ref={ref} className={cn('h-20 w-40 rounded-lg border bg-background', cls)} />
    </Specimen>
  )
}

export function ElevationSection() {
  return (
    <Group title="Shadows" note="No shadows">
      <div className="grid gap-x-8 gap-y-8 sm:grid-cols-3">
        {SHADOWS.map((s) => (
          <ShadowTile key={s.cls} {...s} />
        ))}
      </div>
    </Group>
  )
}
