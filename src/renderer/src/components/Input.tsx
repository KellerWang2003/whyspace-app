import type { ComponentProps } from 'react'
import { cx } from '../lib/cx'

// A one-line text field. Put it in a Field with a FieldLabel.
export default function Input({ className, ...props }: ComponentProps<'input'>): React.JSX.Element {
  return <input className={cx('input', className)} {...props} />
}
