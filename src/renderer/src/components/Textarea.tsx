import type { ComponentProps } from 'react'
import { cx } from '../lib/cx'

// A text field for a few sentences. It starts two lines tall and grows as someone types.
export default function Textarea({
  className,
  ...props
}: ComponentProps<'textarea'>): React.JSX.Element {
  return <textarea className={cx('input', 'textarea', className)} {...props} />
}
