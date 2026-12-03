import type { ReactElement } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PROJECTS } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import {
  MARK_COLORS,
  MARK_HEX,
  MARK_WASH_INK,
  PROJECT_ICONS,
  projectHex,
  projectWash,
  setProjectIcon,
  useProjectIcon,
  type ProjectIcon
} from './project-icon'
import { MarkTile } from './project-mark'

// One row of same-size cells: the colors, a hairline, then the icons (Keller, Dec 3: the color picker in
// line with the icons). The picked icon sits on the picked color's wash. Every project has an icon; there
// is no letter option (Nov 14).
export function ProjectIconPicker({
  value,
  onChange
}: {
  value: ProjectIcon
  onChange: (next: ProjectIcon) => void
}) {
  const cell = 'flex size-8 items-center justify-center rounded-lg outline-none focus-ring'
  return (
    <div className="flex flex-wrap items-center gap-1">
      <div role="radiogroup" aria-label="Color" className="contents">
        {MARK_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value.color === c}
            aria-label={c}
            onClick={() => onChange({ ...value, color: c })}
            className={cn(cell, 'hover:bg-foreground/[0.05]')}
          >
            <span
              className={cn(
                'size-5 rounded-full ring-offset-2 ring-offset-popover',
                value.color === c && 'ring-2 ring-foreground/70'
              )}
              style={{ background: c === 'gray' ? MARK_HEX.gray : projectHex(c) }}
            />
          </button>
        ))}
      </div>
      <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
      <div role="radiogroup" aria-label="Icon" className="contents">
        {PROJECT_ICONS.map(([k, Icon]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value.icon === k}
            aria-label={k}
            onClick={() => onChange({ ...value, icon: k })}
            className={cn(
              cell,
              value.icon !== k && 'text-muted-foreground hover:bg-foreground/[0.05]'
            )}
            style={
              value.icon === k
                ? { background: projectWash(value.color), color: MARK_WASH_INK[value.color] }
                : undefined
            }
          >
            <Icon className="size-4" strokeWidth={1.5} />
          </button>
        ))}
      </div>
    </div>
  )
}

function PickerPopover({
  trigger,
  value,
  onChange
}: {
  trigger: ReactElement
  value: ProjectIcon
  onChange: (next: ProjectIcon) => void
}) {
  return (
    <Popover>
      <PopoverTrigger render={trigger} />
      <PopoverContent data-icon-picker align="start" className="w-80 rounded-2xl p-2">
        <ProjectIconPicker value={value} onChange={onChange} />
      </PopoverContent>
    </Popover>
  )
}

// The project's mark as a button: click it to change the icon.
export function ProjectIconButton({ id, className }: { id: string; className?: string }) {
  const icon = useProjectIcon(id)
  const name = PROJECTS.find((p) => p.id === id)?.name ?? id
  return (
    <PickerPopover
      value={icon}
      onChange={(next) => setProjectIcon(id, next)}
      trigger={
        <button
          type="button"
          aria-label="Change icon"
          className="shrink-0 rounded-xl outline-none transition-transform hover:scale-105 focus-ring"
        >
          <MarkTile id={id} name={name} icon={icon} look="tile" className={className} />
        </button>
      }
    />
  )
}

// For a project that doesn't exist yet: the icon follows the name as you type, until you pick one.
export function NewProjectIconButton({
  name,
  value,
  onChange,
  className
}: {
  name: string
  value: ProjectIcon
  onChange: (next: ProjectIcon) => void
  className?: string
}) {
  return (
    <PickerPopover
      value={value}
      onChange={onChange}
      trigger={
        <button
          type="button"
          aria-label="Choose icon"
          className="shrink-0 rounded-xl outline-none transition-transform hover:scale-105 focus-ring"
        >
          <MarkTile id="new" name={name || 'P'} icon={value} look="tile" className={className} />
        </button>
      }
    />
  )
}
