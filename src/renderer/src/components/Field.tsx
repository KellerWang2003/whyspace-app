import type { ComponentProps } from 'react'
import { cx } from '../lib/cx'

// A label, its control and an optional note or error, stacked:
// <Field><FieldLabel htmlFor="name">Name</FieldLabel><Input id="name" /></Field>
export default function Field({ className, ...props }: ComponentProps<'div'>): React.JSX.Element {
  return <div role="group" className={cx('field', className)} {...props} />
}

export function FieldLabel({ className, ...props }: ComponentProps<'label'>): React.JSX.Element {
  return <label className={cx('field-label', className)} {...props} />
}

// A short note under the control, like "At least 8 characters."
export function FieldDescription({ className, ...props }: ComponentProps<'p'>): React.JSX.Element {
  return <p className={cx('field-description', className)} {...props} />
}

// What's wrong, read out as soon as it shows. Nothing renders when there's no error.
export function FieldError({
  className,
  children,
  ...props
}: ComponentProps<'p'>): React.JSX.Element | null {
  if (!children) return null
  return (
    <p role="alert" className={cx('field-error', className)} {...props}>
      {children}
    </p>
  )
}
