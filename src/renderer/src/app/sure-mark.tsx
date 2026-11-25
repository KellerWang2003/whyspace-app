import { cn } from '@/lib/utils'
import { SURE_LABEL, type Sure } from './duet'

// How sure your Duet was. meter: three short segments, as many filled as it was sure. words: the level in
// plain words, with "Not sure" in ink. (The decision marks were a third look until they became two, Nov 25.)
export type SureLook = 'meter' | 'words'
export const SURE_LOOK: SureLook = 'meter'

const FILLED: Record<Sure, number> = { sure: 3, fairly: 2, unsure: 1 }

export function SureMark({
  sure,
  look = SURE_LOOK,
  className
}: {
  sure: Sure
  look?: SureLook
  className?: string
}) {
  const label = SURE_LABEL[sure]
  if (look === 'words') {
    return (
      <span
        className={cn(
          'shrink-0 text-xs whitespace-nowrap',
          sure === 'unsure' ? 'font-medium text-foreground' : 'text-muted-foreground',
          className
        )}
      >
        {label}
      </span>
    )
  }
  return (
    <span
      role="img"
      aria-label={label}
      className={cn('inline-flex shrink-0 items-center gap-0.5', className)}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={cn(
            'h-1 w-2 rounded-full',
            i < FILLED[sure] ? 'bg-foreground/65' : 'bg-foreground/12'
          )}
        />
      ))}
    </span>
  )
}
