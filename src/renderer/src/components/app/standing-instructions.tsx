import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { MY_PROJECTS, projectName, useDataVersion } from '@/lib/workspace'

// Standing instructions: the line a member pastes into their AI tool, so it checks Whyspace and logs
// decisions without being asked. Account-wide by default, so a decision is caught in any chat. The line
// for one project names it, so the AI never has to guess which project a chat is about.
function standingInstructions(project?: string): string {
  const where = project
    ? `This project is ${project} in Whyspace. Check Whyspace before changing anything in it`
    : 'Check Whyspace before changing anything in my Whyspace projects'
  return `${where}, and log decisions as we go. Stop and ask only when one has no why or might clash.`
}

const EVERY_CHAT = 'all'

export function StandingInstructions({ className }: { className?: string }) {
  useDataVersion()
  const [scope, setScope] = useState(EVERY_CHAT)
  const [copied, setCopied] = useState(false)
  const project = scope === EVERY_CHAT ? undefined : projectName(scope) || undefined
  const text = standingInstructions(project)
  const copy = () => {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true)
        toast('Instructions copied')
      },
      () => toast.error('Copying didn’t work. Select the text and copy it yourself.')
    )
  }
  return (
    <Field className={className}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FieldLabel htmlFor="standing-scope">Standing instructions</FieldLabel>
        <Select
          items={[
            { value: EVERY_CHAT, label: 'Every chat' },
            ...MY_PROJECTS.map((p) => ({ value: p.id, label: `Only ${p.name}` }))
          ]}
          value={scope}
          onValueChange={(v) => {
            if (v === null) return
            setScope(v)
            setCopied(false)
          }}
        >
          <SelectTrigger id="standing-scope" size="sm" className="w-auto">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} align="end">
            <SelectItem value={EVERY_CHAT}>Every chat</SelectItem>
            {MY_PROJECTS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                Only {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <FieldDescription>
        Your AI tool checks Whyspace and logs decisions without being asked once you paste this in.
      </FieldDescription>
      <div className="flex items-start gap-2 rounded-lg border bg-muted/40 py-2 pr-1.5 pl-3">
        <p className="min-w-0 flex-1 py-0.5 text-sm leading-relaxed select-all">{text}</p>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 shrink-0"
          aria-label="Copy instructions"
          onClick={copy}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        </Button>
      </div>
      <FieldDescription>
        {project
          ? `Paste it into the instructions of your ${project} project in Claude or ChatGPT.`
          : 'Paste it into your personal preferences in Claude’s settings, or your custom instructions in ChatGPT.'}
      </FieldDescription>
    </Field>
  )
}
