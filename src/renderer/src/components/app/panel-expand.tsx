import { Maximize2, Minimize2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

// A side panel's expand button, beside its X (Keller, Nov 23): the panel takes the whole content section as a fuller
// view, and the shrink button in that view's top bar puts it back at the side. Done for you and the Decisions and
// artifacts panel use it.
export function PanelExpandButton({
  expanded = false,
  label,
  onClick
}: {
  expanded?: boolean
  // What it acts on, for screen readers: "Done for you", "decisions and artifacts".
  label: string
  onClick: () => void
}) {
  const tip = expanded ? 'Back to the side' : 'Expand'
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            aria-label={`${expanded ? 'Shrink' : 'Expand'} ${label}`}
            onClick={onClick}
          />
        }
      >
        {expanded ? <Minimize2 /> : <Maximize2 />}
      </TooltipTrigger>
      <TooltipContent side="bottom">{tip}</TooltipContent>
    </Tooltip>
  )
}
