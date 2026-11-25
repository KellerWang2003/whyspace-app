import type { Status } from '@/lib/workspace'

// Every decision shows one of two marks, the same marks the overlay uses: ● decided, ○ open.
// The shape carries the meaning. A decision is decided the moment it's logged; an open question
// stays open until someone decides it. The drawing lives in components/app/mark-shapes.tsx.
export type Mark = 'filled' | 'empty'
export const MARKS: Mark[] = ['filled', 'empty']
export const MARK_OF: Record<Status, Mark> = {
  decided: 'filled',
  open: 'empty'
}
export const MARK_LABEL: Record<Mark, string> = {
  filled: 'Decided',
  empty: 'Open'
}
export const MARK_CHAR: Record<Mark, string> = {
  filled: '●',
  empty: '○'
}
export const markOf = (status: Status): Mark => MARK_OF[status]

// The word next to a mark.
export const stateLabel = (status: Status): string => MARK_LABEL[MARK_OF[status]]
