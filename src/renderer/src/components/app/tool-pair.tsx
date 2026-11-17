import { ToolLogo } from '@/components/app/tool-logo'
import { WhyspaceIcon } from '@/components/brand/logo'
import { cn } from '@/lib/utils'

// An AI tool's mark on a tile.
export function ProviderTile({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background',
        className
      )}
    >
      <ToolLogo tool={name} className="size-5" />
    </span>
  )
}

// The two marks with a thread between them: the tool on one end, Whyspace on the other.
export function Pair({ name, className }: { name: string; className?: string }) {
  return (
    <div className={cn('flex items-center', className)}>
      <ProviderTile name={name} />
      <span aria-hidden className="mx-2 w-10 border-t-2 border-dotted border-muted-foreground/40" />
      <WhyspaceIcon className="size-10" />
    </div>
  )
}
