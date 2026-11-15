import type { ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from '../lib/cx'

type Props = Omit<ComponentProps<'select'>, 'onChange'> & {
  onValueChange?: (value: string) => void
}

// A list to pick one option from, with <option> children:
// <Select value={v} onValueChange={setV}><option value="a">A</option></Select>.
// It's the browser's own select, so the keyboard and screen readers work as they expect.
export default function Select({
  className,
  onValueChange,
  children,
  ...props
}: Props): React.JSX.Element {
  return (
    <span className={cx('select', className)}>
      <select
        className="select-control"
        onChange={(e) => onValueChange?.(e.target.value)}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="select-icon" aria-hidden="true" />
    </span>
  )
}
