import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { setNavVersion, useNavVersion, type NavVersion } from '@/app/nav-version'
import { cn } from '@/lib/utils'

// Settings › Navigation (Keller, Dec 5): the two versions of the navigation, side by side like Overlay's choices.
// It switches at once, for this computer.
const VERSIONS: { value: NavVersion; label: string }[] = [
  { value: 'active', label: 'Active projects' },
  { value: 'classic', label: 'Classic' }
]

export function NavSettings() {
  const version = useNavVersion()
  return (
    <RadioGroup
      value={version}
      onValueChange={(v) => setNavVersion(v as NavVersion)}
      aria-label="Navigation"
      className="grid grid-cols-2 gap-3"
    >
      {VERSIONS.map((v) => (
        <label
          key={v.value}
          htmlFor={`nav-${v.value}`}
          className="flex cursor-pointer flex-col gap-2.5 rounded-xl border p-2 pb-3 transition-colors hover:bg-muted/40 has-[[data-checked]]:border-primary has-[[data-checked]]:ring-1 has-[[data-checked]]:ring-primary"
        >
          <NavPreview version={v.value} />
          <span className="flex items-center gap-2 px-1">
            <RadioGroupItem id={`nav-${v.value}`} value={v.value} />
            <span className="type-body">{v.label}</span>
          </span>
        </label>
      ))}
    </RadioGroup>
  )
}

// A small window for each: the nav on the left, the page beside it. Active projects shows one project's page under
// the tray, with its page dots; Classic shows every project and its threads in one list.
function NavPreview({ version }: { version: NavVersion }) {
  const line = (w: string, key?: number) => (
    <span key={key} className={cn('block h-1.5 rounded-full bg-foreground/15', w)} />
  )
  return (
    <span aria-hidden className="flex h-28 gap-1.5 overflow-hidden rounded-sm bg-layer p-1.5">
      <span className="flex w-1/3 flex-col gap-1.5 py-1">
        {version === 'active' ? (
          <>
            <span className="flex flex-col gap-1.5 rounded-sm bg-paper p-1.5">
              {line('w-3/4')}
              {line('w-1/2')}
              {line('w-2/3')}
            </span>
            <span className="flex flex-col gap-1.5 px-1.5 pt-1">
              {line('w-2/3 bg-foreground/30')}
              {line('w-1/2')}
              {line('w-3/5')}
            </span>
            <span className="mt-auto flex justify-center gap-1">
              <span className="size-1.5 rounded-full bg-foreground/40" />
              <span className="size-1.5 rounded-full bg-foreground/15" />
              <span className="size-1.5 rounded-full bg-foreground/15" />
            </span>
          </>
        ) : (
          <span className="flex flex-col gap-1.5 px-1.5">
            {line('w-3/4')}
            {line('w-1/2')}
            <span className="h-1" />
            {[0, 1, 2, 3, 4].map((i) => line(i % 2 ? 'w-1/2 ml-2' : 'w-2/3', i))}
          </span>
        )}
      </span>
      <span className="flex-1 rounded-sm bg-paper" />
    </span>
  )
}
