import type { ComponentProps } from 'react'
import { cx } from '../lib/cx'

export type BadgeVariant = 'default' | 'secondary' | 'outline'

type Props = ComponentProps<'span'> & { variant?: BadgeVariant }

// The design system's Badge: <Badge variant="outline">Archived</Badge>.
export default function Badge({
  variant = 'default',
  className,
  ...props
}: Props): React.JSX.Element {
  return <span className={cx('badge', className)} data-variant={variant} {...props} />
}
