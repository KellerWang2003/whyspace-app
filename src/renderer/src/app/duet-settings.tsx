import { useState } from 'react'
import { Settings2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { saveSettings } from '@/lib/data'
import { ME, change, useDataVersion } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import { levelNow, type Level } from './duet-state'

export const LEVELS: { value: Level; label: string; detail: string }[] = [
  {
    value: 'answer',
    label: 'Answer from my decisions',
    detail: 'Answers from what you’ve confirmed. Anything else waits for you.'
  },
  {
    value: 'draft',
    label: 'Draft for me',
    detail: 'Writes a reply from your decisions. You send it.'
  },
  { value: 'off', label: 'Off', detail: 'Questions come straight to you.' }
]

// Duet settings: how your Duet treats a teammate's question. The same settings show in Settings › Duet
// and open from the bottom of the Duet tab's list.
export function DuetSettings() {
  useDataVersion()
  // Shows the pick at once while it saves.
  const [picked, setPicked] = useState<Level | null>(null)
  const level = picked ?? levelNow()
  const pick = (next: Level) => {
    setPicked(next)
    void change(() => saveSettings(ME.id, { duet_level: next })).then(() => setPicked(null))
  }
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-sm font-medium">When teammates ask your Duet</legend>
      <RadioGroup value={level} onValueChange={(v) => pick(v as Level)} className="gap-2">
        {LEVELS.map((l) => (
          <label
            key={l.value}
            htmlFor={`duet-level-${l.value}`}
            className="flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors hover:bg-muted/40 has-[[data-checked]]:border-foreground/40 has-[[data-checked]]:bg-muted/40"
          >
            <RadioGroupItem id={`duet-level-${l.value}`} value={l.value} className="mt-0.5" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium">{l.label}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{l.detail}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  )
}

// The setting at the bottom of the Duet tab's list: what it's set to now. The whole row opens the settings.
export function DuetSettingsRow({ className }: { className?: string }) {
  useDataVersion()
  const level = levelNow()
  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
            className={cn(
              'flex flex-col gap-0.5 rounded-lg border px-2.5 py-1.5 text-left outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring',
              className
            )}
          >
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="min-w-0 flex-1 truncate">When teammates ask</span>
              <Settings2 className="size-3.5 shrink-0" />
            </span>
            <span className="truncate text-sm">{LEVELS.find((l) => l.value === level)?.label}</span>
          </button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Duet settings</DialogTitle>
          <DialogDescription className="sr-only">
            Choose how your Duet answers teammates.
          </DialogDescription>
        </DialogHeader>
        <DuetSettings />
      </DialogContent>
    </Dialog>
  )
}
