import type { ComponentProps, ReactNode } from 'react'
import { cx } from '../lib/cx'

type Props = {
  // What leads the row, like a mark or a face. Optional.
  face?: ReactNode
  text: ReactNode
  // Sits right after the text, like a decision's StatusBadge.
  mark?: ReactNode
  // The faint line under the text, joined with dots: ['Trevor', 'Brand', 'Oct 23'].
  sub: string[]
  // A small button at the end of the row.
  action?: ReactNode
  // Makes the row open something. Without it the row is just text.
  onOpen?: () => void
  // Shows the whole text instead of cutting it off at one line.
  wrap?: boolean
}

// One row in a list: <Item text="…" sub={[…]} onOpen={…} />. Rows sit in a Rows tray.
export default function Item({
  face,
  text,
  mark,
  sub,
  action,
  onOpen,
  wrap
}: Props): React.JSX.Element {
  return (
    <li className="item">
      {face}
      <button type="button" className="item-open" disabled={!onOpen} onClick={onOpen}>
        <span className="item-line">
          <span className={cx('item-text', !wrap && 'item-text-cut')}>{text}</span>
          {mark}
        </span>
        {sub.length > 0 && <span className="item-sub">{sub.join(' · ')}</span>}
      </button>
      {action}
    </li>
  )
}

// The gray tray that holds a list of Items, with paper rows on it.
export function Rows({ className, ...props }: ComponentProps<'ul'>): React.JSX.Element {
  return <ul className={cx('rows', className)} {...props} />
}
