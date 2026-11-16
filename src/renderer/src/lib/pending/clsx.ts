// Stands in for clsx until Keller answers (see README.md). Same API: joins class names, skipping
// falsy values, flattening arrays and keeping the keys of an object whose values are truthy.
export type ClassDictionary = Record<string, unknown>
export type ClassArray = ClassValue[]
export type ClassValue =
  ClassArray | ClassDictionary | string | number | bigint | null | boolean | undefined

function toValue(input: ClassValue): string {
  if (!input) return ''
  if (typeof input === 'string' || typeof input === 'number' || typeof input === 'bigint')
    return String(input)
  if (input === true) return ''
  if (Array.isArray(input)) return input.map(toValue).filter(Boolean).join(' ')
  return Object.keys(input)
    .filter((key) => input[key])
    .join(' ')
}

export function clsx(...inputs: ClassValue[]): string {
  return inputs.map(toValue).filter(Boolean).join(' ')
}

export default clsx
