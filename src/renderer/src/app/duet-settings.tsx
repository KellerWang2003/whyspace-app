import { useState } from 'react'
import { ChevronDown, Settings2, Smile } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { saveSettings } from '@/lib/data'
import { ME, change, useDataVersion } from '@/lib/workspace'
import { DuetAvatar, DuetFaceMaker } from './duet-avatar'
import { asksToLog, levelNow, type Level } from './duet-state'

export const LEVELS: { value: Level; label: string; detail: string }[] = [
  {
    value: 'answer',
    label: 'Answer from my decisions',
    detail: 'Answers from what you decided. Anything else waits for you.'
  },
  {
    value: 'draft',
    label: 'Draft for me',
    detail: 'Writes a reply from your decisions. You send it.'
  },
  { value: 'off', label: 'Off', detail: 'Questions come straight to you.' }
]

// How your Duet treats a teammate's question. The same choices show in Settings › Duet and beside
// the title of Decided for you. `legend`: show the question above them.
export function DuetSettings({ legend = true }: { legend?: boolean }) {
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
      <legend className={legend ? 'mb-3 text-sm font-medium' : 'sr-only'}>
        When teammates ask your Bobbin
      </legend>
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

// When you decide something in a chat, whether your Bobbin asks under your message to log it. Asking
// it with @Bobbin works either way.
const ASKS: { value: 'ask' | 'off'; label: string }[] = [
  { value: 'ask', label: 'Ask me to log it' },
  { value: 'off', label: 'Off' }
]
export function LogSettings() {
  useDataVersion()
  // Shows the pick at once while it saves.
  const [picked, setPicked] = useState<boolean | null>(null)
  const on = picked ?? asksToLog()
  const pick = (next: boolean) => {
    setPicked(next)
    void change(() => saveSettings(ME.id, { duet_asks_to_log: next })).then(() => setPicked(null))
  }
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-sm font-medium">When you decide something in a chat</legend>
      <RadioGroup
        value={on ? 'ask' : 'off'}
        onValueChange={(v) => pick(v === 'ask')}
        className="gap-2"
      >
        {ASKS.map((a) => (
          <label
            key={a.value}
            htmlFor={`duet-asks-${a.value}`}
            className="flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 transition-colors hover:bg-muted/40 has-[[data-checked]]:border-foreground/40 has-[[data-checked]]:bg-muted/40"
          >
            <RadioGroupItem id={`duet-asks-${a.value}`} value={a.value} />
            <span className="text-sm font-medium">{a.label}</span>
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  )
}

// Settings › Bobbin: your Bobbin's face on top, like your photo in Profile, then how it answers
// teammates and whether it asks to log what you decide in chats.
export function DuetSettingsPage() {
  return (
    <div className="flex max-w-xl flex-col gap-10">
      <DuetProfile />
      <DuetSettings />
      <LogSettings />
    </div>
  )
}

// Your Duet, as teammates see it. The face maker is a panel away, in a popover.
function DuetProfile() {
  return (
    <Popover>
      <div className="flex items-center gap-4">
        <DuetAvatar owner={ME.id} className="size-14" />
        <span className="min-w-0 flex-1 text-sm font-medium">Your Bobbin</span>
        <PopoverTrigger
          render={
            <Button variant="outline" size="sm">
              <Smile />
              Change face
            </Button>
          }
        />
      </div>
      <PopoverContent align="end" className="w-md p-5">
        <DuetFaceMaker />
      </PopoverContent>
    </Popover>
  )
}

// When teammates ask, beside the title of Decided for you: what it's set to, and the choices in a
// popover. Settings › Duet has the same choices.
export function TeammatesAsk({ align = 'end' }: { align?: 'start' | 'end' }) {
  useDataVersion()
  const level = levelNow()
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm" className="max-w-full text-muted-foreground">
            <Settings2 />
            When teammates ask:
            <span className="min-w-0 truncate text-foreground">
              {LEVELS.find((l) => l.value === level)?.label}
            </span>
            <ChevronDown />
          </Button>
        }
      />
      <PopoverContent align={align} className="w-sm p-3">
        <DuetSettings legend={false} />
      </PopoverContent>
    </Popover>
  )
}
