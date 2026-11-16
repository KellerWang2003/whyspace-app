// Stands in for class-variance-authority until Keller answers (see README.md). Same API for what
// the components use: a base class, variants, default variants and compound variants.
import { clsx, type ClassValue } from './clsx'

type Variants = Record<string, Record<string, ClassValue>>
type StringToBoolean<T> = T extends 'true' | 'false' ? boolean : T
type Selection<V extends Variants> = { [K in keyof V]?: StringToBoolean<keyof V[K]> | null }
type Props<V extends Variants> = Selection<V> & { class?: ClassValue; className?: ClassValue }

type Config<V extends Variants> = {
  variants?: V
  defaultVariants?: Selection<V>
  compoundVariants?: (Selection<V> & { class?: ClassValue; className?: ClassValue })[]
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type VariantProps<T extends (...args: any) => any> = Omit<
  Exclude<Parameters<T>[0], undefined>,
  'class' | 'className'
>

export function cva<V extends Variants>(base?: ClassValue, config?: Config<V>) {
  return (props?: Props<V>): string => {
    if (!config?.variants) return clsx(base, props?.class, props?.className)
    const variants = config.variants
    const defaultVariants: Selection<V> = config.defaultVariants ?? {}
    const compoundVariants = config.compoundVariants ?? []
    const picked: Record<string, unknown> = {}
    const chosen = Object.keys(variants).map((name) => {
      const asked = props?.[name as keyof V]
      const value = asked ?? defaultVariants[name as keyof V]
      picked[name] = value
      return value == null ? undefined : variants[name][String(value)]
    })
    const compound = compoundVariants
      .filter((rule) =>
        Object.entries(rule)
          .filter(([name]) => name !== 'class' && name !== 'className')
          .every(([name, value]) => picked[name] === value)
      )
      .map((rule) => clsx(rule.class, rule.className))
    return clsx(base, chosen, compound, props?.class, props?.className)
  }
}
