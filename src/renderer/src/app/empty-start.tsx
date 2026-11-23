import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

// What a page shows before a project has anything in it. Knots, decisions and artifacts can sit on the project
// itself (Keller, Nov 23), so a project starts with its first knot or artifact, with New thread beside it.

// `art`: the illustration a project's very first page gets under High-fi, in place of the icon.
export function EmptyStart({
  icon: Icon,
  title,
  action,
  art
}: {
  icon: LucideIcon
  title: string
  action?: ReactNode
  art?: ReactNode
}) {
  const hifi = true
  return (
    <Empty className="flex-none border border-dashed py-16">
      <EmptyHeader>
        {art && hifi ? (
          art
        ) : (
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}
