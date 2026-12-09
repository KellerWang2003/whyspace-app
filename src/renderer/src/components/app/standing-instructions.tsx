import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PROVIDERS } from '@/lib/tools'
import { cn } from '@/lib/utils'

// The standing line: what a member pastes into their AI tool's instructions, so Claude or ChatGPT
// checks Whyspace and logs decisions in every chat without being asked (Keller picked option B,
// Nov 23). One line for every project: the connector tells the tool which projects there are. Docs
// came in with AI tools saving them (Nov 23): Whyspace holds their newest version, and the
// connector tells the tool to read it from there and save each change back.
// It says artifacts and asks the tool to save what you make (Keller, Dec 8): with many connectors on,
// Claude looks in Whyspace first only when this line names it. It names tasks too (Keller, Dec 9): told "we're done
// with the landing page", a tool left its task open, since nothing said Whyspace keeps the task list.
export const STANDING_LINE =
  'My team keeps its decisions, artifacts and tasks in Whyspace. Check it before you advise on my projects or work on our artifacts, and as we go, log what I decide, save what we make, and keep our tasks up to date.'
// What Connect's second step says to say to the tool, so the tool adds the line to its own instructions, with no
// settings to find (Keller, Dec 8).
export const SAY_LINE = `Add this to your instructions: ${STANDING_LINE}`

// The line in its box, with Copy beside it. Manage and Settings share it, and Connect shows it as the prompt to say
// to the tool (`say`).
export function StandingLine({ className, say = false }: { className?: string; say?: boolean }) {
  const [copied, setCopied] = useState(false)
  const line = say ? SAY_LINE : STANDING_LINE
  const what = say ? 'prompt' : 'line'
  const copy = () => {
    navigator.clipboard?.writeText(line).then(
      () => {
        setCopied(true)
        toast(say ? 'Prompt copied' : 'Line copied')
      },
      () => toast.error(`Copying didn’t work. Select the ${what} and copy it yourself.`)
    )
  }
  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-lg border bg-muted/40 py-2 pr-1.5 pl-3',
        className
      )}
    >
      <p className="min-w-0 flex-1 py-0.5 text-sm leading-relaxed select-all">{line}</p>
      <Button
        size="icon"
        variant="ghost"
        className="size-7 shrink-0"
        aria-label={`Copy ${what}`}
        onClick={copy}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </Button>
    </div>
  )
}

// The line with where each tool keeps its instructions: Settings › Connectors, once a tool is
// connected, and the testing page. A company's app that keeps its own (Codex, Grok Build) gets a
// line of its own under the company's.
const WHERE = PROVIDERS.flatMap((p) => [
  {
    name: p.name,
    instructions: p.projectsReplace
      ? `${p.instructions}, and in any project with its own instructions`
      : p.instructions
  },
  ...(p.places ?? [])
    .filter((place) => place.instructions && place.instructions !== p.instructions)
    .filter((place, i, all) => all.findIndex((other) => other.app === place.app) === i)
    .map((place) => ({ name: place.app, instructions: place.instructions! }))
])

export function StandingInstructions({ className }: { className?: string }) {
  return (
    <div className={cn('grid gap-2', className)}>
      <p className="text-sm font-medium">Paste this in your AI tool’s instructions</p>
      <StandingLine />
      <div className="grid gap-1 text-sm text-muted-foreground">
        {WHERE.map((w) => (
          <p key={w.name}>
            {w.name}: {w.instructions}
          </p>
        ))}
      </div>
    </div>
  )
}
