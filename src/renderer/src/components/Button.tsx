import type { ComponentProps } from 'react'
import { cx } from '../lib/cx'

export type ButtonVariant = 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'link'
export type ButtonSize = 'xs' | 'sm' | 'default' | 'lg' | 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg'

type Props = ComponentProps<'button'> & { variant?: ButtonVariant; size?: ButtonSize }

// The design system's Button: <Button variant="outline" size="sm">. A Lucide icon goes first
// inside it. High-fi draws every labeled primary button at one size (see components.css).
// It's type="button" unless you say type="submit", so it never sends a form by accident.
export default function Button({
  variant = 'default',
  size = 'default',
  type = 'button',
  className,
  ...props
}: Props): React.JSX.Element {
  return (
    <button
      type={type}
      className={cx('button', className)}
      data-variant={variant}
      data-size={size}
      {...props}
    />
  )
}
