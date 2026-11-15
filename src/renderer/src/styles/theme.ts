// Turns tokens.ts into CSS variables on <html>, so the stylesheet never holds a
// raw color, font size, spacing or radius. Change a value in tokens.ts and the
// whole app follows.
import { colors, fonts, type, space, padding, radius, layout, icon } from '@tokens'

const kebab = (name: string): string =>
  name
    .replace(/([a-z])([A-Z0-9])/g, '$1-$2')
    .replace(/\./g, '_')
    .toLowerCase()

const fontStacks: Record<keyof typeof fonts, string> = {
  serif: `'${fonts.serif}', Georgia, serif`,
  sans: `'${fonts.sans}', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`,
  mono: `'${fonts.mono}', ui-monospace, Menlo, monospace`
}

const stackFor = (font: string): string =>
  font === fonts.serif ? fontStacks.serif : font === fonts.mono ? fontStacks.mono : fontStacks.sans

export function themeVariables(): Record<string, string> {
  const vars: Record<string, string> = {}

  for (const [name, value] of Object.entries(colors)) vars[`--color-${kebab(name)}`] = value
  for (const [name, value] of Object.entries(fontStacks)) vars[`--font-${name}`] = value

  for (const [name, t] of Object.entries(type)) {
    const role = kebab(name)
    vars[`--type-${role}-font`] = stackFor(t.font)
    vars[`--type-${role}-size`] = `${t.size}px`
    vars[`--type-${role}-line`] = `${t.lineHeight}px`
    vars[`--type-${role}-tracking`] = `${t.letterSpacing}px`
    vars[`--type-${role}-weight`] = String(t.weight)
    // Geist Serif has one weight, so titles get a hairline stroke to read a step heavier.
    vars[`--type-${role}-stroke`] = 'stroke' in t ? `${t.stroke}px` : '0px'
  }

  for (const [step, value] of Object.entries(space)) vars[`--space-${kebab(step)}`] = `${value}px`
  for (const [name, value] of Object.entries(padding))
    vars[`--padding-${kebab(name)}`] = `${value}px`
  for (const [name, value] of Object.entries(radius)) vars[`--radius-${kebab(name)}`] = `${value}px`
  for (const [name, value] of Object.entries(layout)) vars[`--layout-${kebab(name)}`] = `${value}px`
  vars['--icon-stroke-width'] = `${icon.strokeWidth}px`

  return vars
}

export function applyTheme(root: HTMLElement = document.documentElement): void {
  for (const [name, value] of Object.entries(themeVariables())) root.style.setProperty(name, value)
}
