import type { Status } from '@/lib/workspace'

// Every decision shows one of four marks, the same marks the overlay uses:
// ● confirmed, ◉ from precedent, ○ guess (or open), ▲ clash. The shape carries the meaning.
// A changed decision is a confirmed one whose history sits on its sheet.
// The drawing lives in components/app/mark-shapes.tsx.
export type Mark = 'filled' | 'ringed' | 'empty' | 'triangle'
export const MARKS: Mark[] = ['filled', 'ringed', 'empty', 'triangle']
export const MARK_OF: Record<Status, Mark> = {
  conf: 'filled',
  chg: 'filled',
  prec: 'ringed',
  inf: 'empty',
  open: 'empty',
  flag: 'triangle'
}
export const MARK_LABEL: Record<Mark, string> = {
  filled: 'Confirmed',
  ringed: 'From precedent',
  empty: 'Guess',
  triangle: 'Clash'
}
export const MARK_CHAR: Record<Mark, string> = {
  filled: '●',
  ringed: '◉',
  empty: '○',
  triangle: '▲'
}
export const markOf = (status: Status): Mark => MARK_OF[status]

// The word next to a mark. An open question keeps its own word: nobody guessed it yet.
const WORD: Record<Status, string> = {
  conf: 'Confirmed',
  chg: 'Confirmed',
  prec: 'From precedent',
  inf: 'Guess',
  open: 'Open',
  flag: 'Clash'
}
export const stateLabel = (status: Status): string => WORD[status]
