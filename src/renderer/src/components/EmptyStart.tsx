import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

type Props = {
  icon: LucideIcon
  title: string
  // What to do first, like a "New thread" button.
  action?: ReactNode
}

// What a page shows before it has anything in it: an icon, a short title and maybe a way to
// start. <EmptyStart icon={Split} title="No decisions yet" />
export default function EmptyStart({ icon: Icon, title, action }: Props): React.JSX.Element {
  return (
    <div className="empty-start">
      <div className="empty-start-head">
        <span className="empty-start-icon">
          <Icon aria-hidden="true" />
        </span>
        <p className="empty-start-title">{title}</p>
      </div>
      {action && <div className="empty-start-action">{action}</div>}
    </div>
  )
}
