// Stands in for tailwind-merge until Keller answers (see README.md). When two classes set the same
// thing (size-10 from a component, size-4 from the screen), the later one wins and the earlier one is
// dropped, the way the real package does it. It knows the class groups this app uses; the real
// package knows every Tailwind class.
type ClassNameValue = string | null | undefined | 0 | 0n | false | ClassNameValue[]

const TEXT_ALIGN = /^text-(left|center|right|justify|start|end)$/
const TEXT_WRAP = /^text-(wrap|nowrap|balance|pretty)$/
const TEXT_OVERFLOW = /^text-(ellipsis|clip)$/
const TEXT_SIZE = /^text-(xs|sm|base|lg|xl|[2-9]xl|\[[\d.]+(px|rem|em|%)?\]|\(length:.*\))$/
const BORDER_STYLE = /^border-(solid|dashed|dotted|double|hidden|none)$/
const OUTLINE_STYLE = /^outline(-(solid|dashed|dotted|double|hidden|none))$/
const SIDES = ['x', 'y', 's', 'e', 't', 'r', 'b', 'l']

// The group a class belongs to, without its variants. Classes outside every group never conflict.
function groupOf(base: string): string | null {
  const arbitrary = base.match(/^\[([a-z-]+):/)
  if (arbitrary) return `prop:${arbitrary[1]}`
  const b = base.replace(/^-/, '')
  if (
    /^(block|inline-block|inline|flex|inline-flex|grid|inline-grid|hidden|contents|table|flow-root|list-item)$/.test(
      b
    )
  )
    return 'display'
  if (/^(static|fixed|absolute|relative|sticky)$/.test(b)) return 'position'
  if (/^(visible|invisible|collapse)$/.test(b)) return 'visibility'
  if (/^size-/.test(b)) return 'size'
  for (const g of ['min-w', 'min-h', 'max-w', 'max-h', 'w', 'h'])
    if (b.startsWith(`${g}-`)) return g
  const space = b.match(/^([pm])([xysetrbl]?)-/)
  if (space) return space[1] + space[2]
  const gap = b.match(/^gap-([xy]-)?/)
  if (gap) return gap[1] ? `gap-${gap[1][0]}` : 'gap'
  const inset = b.match(/^(inset-x|inset-y|inset|top|right|bottom|left|start|end)-/)
  if (inset) return inset[1]
  if (/^z-/.test(b)) return 'z'
  const rounded = b.match(/^rounded(-(?:t|r|b|l|s|e|tl|tr|br|bl|ss|se|es|ee))?(-|$)/)
  if (rounded) return `rounded${rounded[1] ?? ''}`
  if (TEXT_ALIGN.test(b)) return 'text-align'
  if (TEXT_WRAP.test(b)) return 'text-wrap'
  if (TEXT_OVERFLOW.test(b)) return 'text-overflow'
  if (TEXT_SIZE.test(b)) return 'text-size'
  if (/^text-/.test(b)) return 'text-color'
  if (/^font-(sans|serif|mono)$/.test(b)) return 'font-family'
  if (/^font-/.test(b)) return 'font-weight'
  if (/^leading-/.test(b)) return 'leading'
  if (/^tracking-/.test(b)) return 'tracking'
  if (
    /^bg-(clip|origin|no-repeat|repeat|cover|contain|fixed|local|scroll|blend|gradient|linear|radial|conic)/.test(
      b
    )
  )
    return null
  if (/^bg-/.test(b)) return 'bg'
  if (BORDER_STYLE.test(b)) return 'border-style'
  const border = b.match(/^border(?:-([xysetrbl]))?(?:-(\d+|\[[\d.]+px\]))?$/)
  if (border) return `border-w${border[1] ? `-${border[1]}` : ''}`
  const borderColor = b.match(/^border-(?:([xysetrbl])-)?(.+)$/)
  if (borderColor && !/^(collapse|separate|spacing)/.test(borderColor[2]))
    return `border-color${borderColor[1] ? `-${borderColor[1]}` : ''}`
  if (/^ring-offset-/.test(b))
    return /^ring-offset-(\d+|\[)/.test(b) ? 'ring-offset-w' : 'ring-offset-color'
  if (/^ring(-\d+|-\[[\d.]+px\])?$/.test(b)) return 'ring-w'
  if (/^ring-/.test(b) && !/^ring-inset$/.test(b)) return 'ring-color'
  if (OUTLINE_STYLE.test(b)) return 'outline-style'
  if (/^outline-offset-/.test(b)) return 'outline-offset'
  if (/^outline(-\d+)?$/.test(b)) return 'outline-w'
  if (/^outline-/.test(b)) return 'outline-color'
  if (/^shadow(-|$)/.test(b)) return 'shadow'
  if (/^opacity-/.test(b)) return 'opacity'
  if (/^overflow-[xy]-/.test(b)) return `overflow-${b[9]}`
  if (/^overflow-/.test(b)) return 'overflow'
  const align = b.match(
    /^(justify-items|justify-self|place-items|place-content|place-self|items|justify|self|content)-/
  )
  if (align) return align[1]
  if (/^flex-(row|col)(-reverse)?$/.test(b)) return 'flex-direction'
  if (/^flex-(wrap|nowrap|wrap-reverse)$/.test(b)) return 'flex-wrap'
  if (/^flex-/.test(b)) return 'flex'
  if (/^(grow|shrink|basis)(-|$)/.test(b)) return b.match(/^(grow|shrink|basis)/)![1]
  const grid = b.match(
    /^(grid-cols|grid-rows|col-span|row-span|col-start|col-end|row-start|row-end|order)-/
  )
  if (grid) return grid[1]
  if (
    /^(cursor|whitespace|break|aspect|object|fill|stroke|duration|ease|delay|animate|select|pointer-events|mix-blend|decoration|underline-offset|line-clamp|list|scroll-m|scroll-p|origin)-/.test(
      b
    )
  )
    return b.match(/^[a-z]+(-[a-z]+)?(?=-)/)?.[0] ?? null
  if (/^transition(-|$)/.test(b)) return 'transition'
  if (/^(translate-x|translate-y|scale-x|scale-y|scale|rotate|skew-x|skew-y)-/.test(b))
    return b.match(/^(translate-x|translate-y|scale-x|scale-y|scale|rotate|skew-x|skew-y)/)![1]
  if (/^type-/.test(b)) return 'type'
  return null
}

// Groups a later class also clears: p-4 after px-2 wins on every side.
const CLEARS: Record<string, string[]> = {
  p: SIDES.map((s) => `p${s}`),
  px: ['pr', 'pl', 'ps', 'pe'],
  py: ['pt', 'pb'],
  m: SIDES.map((s) => `m${s}`),
  mx: ['mr', 'ml', 'ms', 'me'],
  my: ['mt', 'mb'],
  size: ['w', 'h'],
  gap: ['gap-x', 'gap-y'],
  inset: ['inset-x', 'inset-y', 'top', 'right', 'bottom', 'left', 'start', 'end'],
  'inset-x': ['left', 'right', 'start', 'end'],
  'inset-y': ['top', 'bottom'],
  rounded: ['t', 'r', 'b', 'l', 's', 'e', 'tl', 'tr', 'br', 'bl', 'ss', 'se', 'es', 'ee'].map(
    (c) => `rounded-${c}`
  ),
  'border-w': SIDES.map((s) => `border-w-${s}`),
  'border-color': SIDES.map((s) => `border-color-${s}`),
  overflow: ['overflow-x', 'overflow-y']
}

// "hover:sm:px-2!" → variants "hover:sm:", base "px-2", important. Colons inside brackets don't split.
function parse(cls: string): { variants: string; base: string; important: boolean } {
  let depth = 0
  let cut = -1
  for (let i = 0; i < cls.length; i++) {
    const c = cls[i]
    if (c === '[' || c === '(') depth++
    else if (c === ']' || c === ')') depth--
    else if (c === ':' && depth === 0) cut = i
  }
  const variants = cls.slice(0, cut + 1)
  let base = cls.slice(cut + 1)
  let important = false
  if (base.startsWith('!')) {
    important = true
    base = base.slice(1)
  } else if (base.endsWith('!')) {
    important = true
    base = base.slice(0, -1)
  }
  // An opacity or line-height modifier doesn't change the group: bg-muted/60 is still bg.
  return {
    variants,
    base: base.replace(/\/[\w.[\]%-]+$/, (m) => (base.startsWith('[') ? m : '')),
    important
  }
}

function merge(classes: string[]): string {
  const kept: string[] = []
  const seen = new Set<string>()
  // From the end: the last class of a group wins; earlier ones in the same group (or a group it clears) drop.
  for (let i = classes.length - 1; i >= 0; i--) {
    const cls = classes[i]
    const { variants, base, important } = parse(cls)
    const group = groupOf(base)
    if (!group) {
      kept.push(cls)
      continue
    }
    const key = `${variants}|${important ? '!' : ''}|${group}`
    if (seen.has(key)) continue
    seen.add(key)
    for (const sub of CLEARS[group] ?? []) seen.add(`${variants}|${important ? '!' : ''}|${sub}`)
    kept.push(cls)
  }
  return kept.reverse().join(' ')
}

function twJoin(...classLists: ClassNameValue[]): string {
  return classLists
    .flat(Infinity as 1)
    .filter(Boolean)
    .join(' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
}

export function twMerge(...classLists: ClassNameValue[]): string {
  const joined = twJoin(...classLists)
  return joined ? merge(joined.split(' ')) : ''
}

// The real one takes extra class groups to merge; the stand-in already knows the app's, so it ignores them.
export function extendTailwindMerge<ClassGroupIds extends string = never>(config?: {
  extend?: { classGroups?: Record<ClassGroupIds, unknown>; [key: string]: unknown }
}): typeof twMerge {
  void config
  return twMerge
}
