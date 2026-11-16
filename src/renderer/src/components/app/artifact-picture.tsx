import { Code, Play } from 'lucide-react'
import type { Artifact } from '@/lib/workspace'
import { cn } from '@/lib/utils'

// Grayscale stand-in for what an artifact looks like, drawn from its kind. Pasted text shows itself, on a page
// whose corners are concentric with the card it sits 12px inside (rounded-picture).
export function ArtifactPicture({
  artifact: a,
  className
}: {
  artifact: Artifact
  className?: string
}) {
  const bar = 'rounded-sm bg-muted-foreground/20'
  if (a.content)
    return (
      <article
        className={cn('h-full overflow-y-auto rounded-picture bg-background p-5', className)}
      >
        <h3 className="mb-4 text-sm font-semibold">{a.content.heading}</h3>
        <div className="space-y-3">
          {a.content.paragraphs.map((paragraph, index) => (
            <p key={index} className="text-sm leading-6 text-muted-foreground">
              {paragraph}
            </p>
          ))}
        </div>
      </article>
    )
  if (a.kind === 'Prototype')
    return (
      <div className={cn('flex h-full items-center justify-center gap-3', className)}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex aspect-[9/19] h-[88%] flex-col gap-1.5 rounded-[14%/7%] border-2 border-foreground/30 bg-background p-[6%]"
          >
            <div className={cn(bar, 'h-[4%] w-1/2')} />
            <div
              className={cn('rounded-md bg-muted-foreground/15', i === 0 ? 'h-[38%]' : 'h-[20%]')}
            />
            <div className={cn(bar, 'h-[4%] w-3/4')} />
            <div className={cn(bar, 'h-[4%] w-2/3')} />
            {i === 1 && (
              <div className="mt-1 grid flex-1 grid-cols-7 gap-0.5">
                {Array.from({ length: 21 }, (_, k) => (
                  <div key={k} className={cn(bar, k % 5 === 0 && 'bg-foreground/40')} />
                ))}
              </div>
            )}
            <div className="mt-auto h-[7%] rounded-full bg-foreground/70" />
          </div>
        ))}
      </div>
    )
  if (a.kind === 'Figma')
    return (
      <div className={cn('grid h-full grid-cols-4 content-center gap-2 p-3', className)}>
        {Array.from({ length: 8 }, (_, i) => (
          <div
            key={i}
            className="flex aspect-[3/4] flex-col gap-1 rounded border bg-background p-1.5"
          >
            <div className={cn(bar, 'h-1.5 w-1/2')} />
            <div className="flex-1 rounded-sm bg-muted-foreground/15" />
            <div className={cn(bar, 'h-1.5 w-3/4')} />
          </div>
        ))}
      </div>
    )
  if (a.kind === 'Repo')
    return (
      <div
        className={cn(
          'flex h-full flex-col justify-center gap-1.5 p-4 font-mono text-[10px] text-muted-foreground',
          className
        )}
      >
        {['src/index.ts', 'src/app.ts', 'README.md'].map((f) => (
          <div key={f} className="flex items-center gap-2 truncate">
            <Code className="size-3 shrink-0" />
            {f}
          </div>
        ))}
      </div>
    )
  if (a.kind === 'Sheet')
    return (
      <div className={cn('grid h-full grid-cols-5 content-center gap-px p-4', className)}>
        {Array.from({ length: 30 }, (_, i) => (
          <div
            key={i}
            className={cn('h-3', i < 5 ? 'bg-muted-foreground/35' : 'bg-muted-foreground/12')}
          />
        ))}
      </div>
    )
  if (a.kind === 'Video')
    return (
      <div className={cn('flex h-full flex-col justify-center gap-2 p-4', className)}>
        <div className="relative flex flex-1 items-center justify-center rounded-md bg-muted-foreground/15">
          <div className="flex size-8 items-center justify-center rounded-full bg-background">
            <Play className="size-3.5" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-3 rounded-sm bg-muted-foreground/20" />
          ))}
        </div>
      </div>
    )
  if (a.kind === 'AI output')
    return (
      <div className={cn('flex h-full flex-col justify-center gap-2 p-4', className)}>
        <div className="ml-auto h-4 w-1/2 rounded-full bg-muted-foreground/20" />
        <div className="h-10 w-4/5 rounded-xl bg-muted-foreground/12" />
        <div className="ml-auto h-4 w-1/3 rounded-full bg-muted-foreground/20" />
        <div className="h-7 w-3/4 rounded-xl bg-muted-foreground/12" />
      </div>
    )
  // Doc
  return (
    <div className={cn('flex h-full flex-col justify-center gap-1.5 p-5', className)}>
      <div className={cn(bar, 'mb-1 h-2.5 w-1/2 bg-muted-foreground/35')} />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className={cn(bar, 'h-1.5', i % 4 === 3 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  )
}
