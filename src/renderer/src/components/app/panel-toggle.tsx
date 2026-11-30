import type { ReactNode } from 'react'
import { PanelRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

// The button at the right of a page's top bar that opens a panel docked at the page's right: Decisions and
// artifacts, Decided for you, a chat's Context (Keller, Nov 23). Closed, it's the panel's name, so you know what
// opens. Open, the panel says its own name, so the button shrinks to a sidebar icon (the bar on the right, like the
// panel) that closes it, like the X in the panel's own header (Keller kept both).
export function PanelToggle({
  open,
  onOpenChange,
  icon,
  label,
  badge,
  variant = 'secondary'
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  icon: ReactNode
  label: string
  // Shown after the name while it's closed, like Done for you's "3 new".
  badge?: ReactNode
  variant?: 'secondary' | 'outline'
}) {
  if (open)
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground"
              aria-label={`Close ${label}`}
              aria-expanded
              onClick={() => onOpenChange(false)}
            />
          }
        >
          <PanelRight />
        </TooltipTrigger>
        <TooltipContent side="bottom">Close {label}</TooltipContent>
      </Tooltip>
    )
  return (
    <Button
      variant={variant}
      size="sm"
      className="shrink-0"
      aria-expanded={false}
      onClick={() => onOpenChange(true)}
    >
      {icon}
      {label}
      {badge}
    </Button>
  )
}
