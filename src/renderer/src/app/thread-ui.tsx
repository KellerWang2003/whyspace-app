import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type RefObject
} from 'react'
import { toast } from 'sonner'
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calendar,
  Camera,
  ChartColumn,
  Clapperboard,
  Code,
  FlaskConical,
  Globe,
  Hash,
  Heart,
  Lightbulb,
  Megaphone,
  MessagesSquare,
  Mic,
  MoreHorizontal,
  Music,
  Palette,
  Pencil,
  PenTool,
  Presentation,
  Rocket,
  Smartphone,
  Sparkles,
  Target,
  Users,
  Wrench,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { pigmentOf } from './hifi-model'
import {
  addThread,
  iconOf,
  moveThread,
  nextColor,
  setShown,
  THREAD_COLORS,
  threadOf,
  threadsNow,
  updateThread,
  useHidden,
  useThreads,
  type Thread
} from './threads'

// A strand color as a small dot. Threads show their icon instead; see ThreadIcon.
export function ThreadDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2 shrink-0 rounded-full', className)}
      style={{ backgroundColor: color }}
    />
  )
}

// The icons a thread can wear, labelled by what they show.
const ICONS: { name: string; label: string; Icon: LucideIcon }[] = [
  { name: 'hash', label: 'Hash', Icon: Hash },
  { name: 'flask', label: 'Flask', Icon: FlaskConical },
  { name: 'messages', label: 'Chat', Icon: MessagesSquare },
  { name: 'bulb', label: 'Light bulb', Icon: Lightbulb },
  { name: 'palette', label: 'Palette', Icon: Palette },
  { name: 'pen', label: 'Pen', Icon: PenTool },
  { name: 'phone', label: 'Phone', Icon: Smartphone },
  { name: 'code', label: 'Code', Icon: Code },
  { name: 'wrench', label: 'Wrench', Icon: Wrench },
  { name: 'megaphone', label: 'Megaphone', Icon: Megaphone },
  { name: 'film', label: 'Clapperboard', Icon: Clapperboard },
  { name: 'camera', label: 'Camera', Icon: Camera },
  { name: 'music', label: 'Music', Icon: Music },
  { name: 'mic', label: 'Microphone', Icon: Mic },
  { name: 'presentation', label: 'Presentation', Icon: Presentation },
  { name: 'book', label: 'Book', Icon: BookOpen },
  { name: 'users', label: 'People', Icon: Users },
  { name: 'chart', label: 'Chart', Icon: ChartColumn },
  { name: 'target', label: 'Target', Icon: Target },
  { name: 'rocket', label: 'Rocket', Icon: Rocket },
  { name: 'calendar', label: 'Calendar', Icon: Calendar },
  { name: 'globe', label: 'Globe', Icon: Globe },
  { name: 'sparkles', label: 'Sparkles', Icon: Sparkles },
  { name: 'heart', label: 'Heart', Icon: Heart }
]
const ICON_OF: Record<string, LucideIcon> = Object.fromEntries(ICONS.map((i) => [i.name, i.Icon]))

// A thread's icon: how you spot the thread wherever it's named. It stays gray so color keeps
// meaning status (yellow is a possible misalignment), never which thread something is in.
export function ThreadIcon({
  thread,
  className,
  style
}: {
  thread: Pick<Thread, 'icon' | 'part'>
  className?: string
  style?: CSSProperties
}) {
  const Icon = ICON_OF[iconOf(thread)] ?? Hash
  return (
    <Icon
      aria-hidden
      className={cn('size-3.5 shrink-0 text-muted-foreground', className)}
      style={style}
    />
  )
}

// A thread's icon and name, for rows that span threads. Pass the data's `part`.
export function ThreadTag({
  projectId,
  part,
  className,
  link = false
}: {
  projectId: string
  part: string
  className?: string
  link?: boolean
}) {
  useThreads(projectId)
  const t = threadOf(projectId, part)
  const body = (
    <>
      <ThreadIcon thread={t} />
      <span className="truncate">{t.name}</span>
    </>
  )
  if (!link)
    return <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>{body}</span>
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        navigate(`/p/${projectId}/t/${t.id}`)
      }}
      className={cn(
        'inline-flex min-w-0 items-center gap-1.5 rounded-sm hover:underline',
        className
      )}
    >
      {body}
    </button>
  )
}

// The colors a thread can wear: the brand's four pigments. The eight strand colors share them (hifi-model), so the
// first four stand for all eight, and the one showing is picked.
const LOOK_COLORS = [
  { label: 'Apricot', value: THREAD_COLORS[0].value },
  { label: 'Sky', value: THREAD_COLORS[1].value },
  { label: 'Rose', value: THREAD_COLORS[2].value },
  { label: 'Leaf', value: THREAD_COLORS[3].value }
]
const pigment = (color: string) => pigmentOf({ color })

// A thread's look: its colors, a hairline, then the icon grid. The picked icon wears the picked color.
export function ThreadLookPicker({
  icon,
  color,
  onIcon,
  onColor
}: {
  icon: string
  color: string
  onIcon: (icon: string) => void
  onColor: (color: string) => void
}) {
  const cell =
    'flex size-8 items-center justify-center rounded-md p-0 outline-none transition-colors focus-ring'
  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Color" className="flex gap-1">
        {LOOK_COLORS.map((c) => {
          const on = pigment(color) === pigment(c.value)
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={c.label}
              onClick={() => onColor(c.value)}
              className={cn(cell, 'hover:bg-muted')}
            >
              <span
                className={cn(
                  'size-5 rounded-full ring-offset-2 ring-offset-popover',
                  on && 'ring-2 ring-foreground/70'
                )}
                style={{ background: pigment(c.value) }}
              />
            </button>
          )
        })}
      </div>
      <span aria-hidden className="h-px bg-border" />
      <div role="radiogroup" aria-label="Icon" className="grid grid-cols-8 gap-1">
        {ICONS.map(({ name, label, Icon }) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={icon === name}
            aria-label={label}
            title={label}
            onClick={() => onIcon(name)}
            className={cn(
              cell,
              icon === name ? 'bg-muted ring-1 ring-foreground/25' : 'hover:bg-muted'
            )}
          >
            <Icon
              className="size-4 text-foreground"
              style={icon === name ? { color: pigment(color) } : undefined}
            />
          </button>
        ))}
      </div>
    </div>
  )
}

// The look in a popover off the thread's icon. Picking an icon closes it; picking a color keeps it open so the icon
// can follow. `finalFocus` is where focus goes back to (the name field, where there is one).
function ThreadLookPopover({
  icon,
  color,
  onIcon,
  onColor,
  onOpenChange,
  finalFocus,
  children
}: {
  icon: string
  color: string
  onIcon: (icon: string) => void
  onColor: (color: string) => void
  onOpenChange?: (open: boolean) => void
  finalFocus?: RefObject<HTMLElement | null>
  children: ReactElement
}) {
  const [open, setOpen] = useState(false)
  const show = (o: boolean) => {
    setOpen(o)
    onOpenChange?.(o)
  }
  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger render={children} />
      <PopoverContent
        data-thread-look=""
        align="start"
        className="w-auto p-2"
        finalFocus={finalFocus}
      >
        <ThreadLookPicker
          icon={icon}
          color={color}
          onColor={onColor}
          onIcon={(i) => {
            onIcon(i)
            show(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

// The thread's icon at the head of its page. Click it to pick another.
export function ThreadIconButton({
  projectId,
  thread,
  className
}: {
  projectId: string
  thread: Thread
  className?: string
}) {
  return (
    <ThreadLookPopover
      icon={iconOf(thread)}
      color={thread.color}
      onIcon={(icon) => updateThread(projectId, thread.id, { icon })}
      onColor={(color) => updateThread(projectId, thread.id, { color })}
    >
      <button
        type="button"
        aria-label="Icon and color"
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-muted data-popup-open:bg-muted',
          className
        )}
      >
        <ThreadIcon thread={thread} className="size-5" style={{ color: pigmentOf(thread) }} />
      </button>
    </ThreadLookPopover>
  )
}

// The threads the New thread pop-up suggests, each with its icon and color (Keller, Dec 6).
export const SUGGESTED_THREADS = [
  { name: 'Research', icon: 'flask', color: THREAD_COLORS[0].value },
  { name: 'Design', icon: 'palette', color: THREAD_COLORS[1].value },
  { name: 'Launch', icon: 'megaphone', color: THREAD_COLORS[2].value }
]

// New thread: its look and a name. Creating it opens the thread. Its color comes free (the next one unused) until
// you pick one.
export function NewThreadDialog({
  projectId,
  open,
  onOpenChange
}: {
  projectId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('hash')
  const [picked, setPicked] = useState<string | null>(null)
  const color = picked ?? nextColor(projectId)
  const nameRef = useRef<HTMLInputElement>(null)
  // Suggested threads (Keller, Dec 6): a tap fills in the name, icon and color. The ones the project already has
  // aren't suggested again.
  const taken = new Set(threadsNow(projectId).map((t) => t.name.trim().toLowerCase()))
  const ideas = SUGGESTED_THREADS.filter((t) => !taken.has(t.name.toLowerCase()))
  const close = () => {
    setName('')
    setIcon('hash')
    setPicked(null)
    onOpenChange(false)
  }
  const create = async () => {
    close()
    const t = await addThread(projectId, name.trim() || 'Untitled thread', color, icon)
    if (t) navigate(`/p/${projectId}/t/${t.id}`)
  }
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New thread</DialogTitle>
          <DialogDescription className="sr-only">
            Pick an icon and a color, and name the thread.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            create()
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="new-thread-name">Name</FieldLabel>
              <div className="flex gap-2">
                <ThreadLookPopover icon={icon} color={color} onIcon={setIcon} onColor={setPicked}>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Icon and color"
                    className="shrink-0"
                  >
                    <ThreadIcon
                      thread={{ icon, part: '' }}
                      className="size-4"
                      style={{ color: pigment(color) }}
                    />
                  </Button>
                </ThreadLookPopover>
                <Input
                  ref={nameRef}
                  id="new-thread-name"
                  placeholder="Untitled thread"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>
              {ideas.length > 0 && (
                <>
                  <p className="pt-2 text-xs text-muted-foreground">Suggested threads</p>
                  <div className="flex flex-wrap gap-1.5">
                    {ideas.map((t) => (
                      <Button
                        key={t.name}
                        type="button"
                        variant="outline"
                        size="xs"
                        className="h-7 gap-1.5 px-2 text-sm has-[>svg]:px-1.5"
                        onClick={() => {
                          setName(t.name)
                          setIcon(t.icon)
                          setPicked(t.color)
                          nameRef.current?.focus()
                        }}
                      >
                        <ThreadIcon
                          thread={{ icon: t.icon, part: '' }}
                          className="size-3.5"
                          style={{ color: pigment(t.color) }}
                        />
                        {t.name}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit">Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// What a rename changed: only the parts that differ, so an unchanged thread saves nothing.
function renamePatch(thread: Thread, name: string, icon: string, color: string) {
  return {
    ...(name.trim() && name.trim() !== thread.name && { name: name.trim() }),
    ...(icon !== iconOf(thread) && { icon }),
    ...(pigment(color) !== pigmentOf(thread) && { color })
  }
}

// Renaming a thread in its nav row (Keller, Dec 6): the row becomes the editor, its icon on the left (click it for
// the colors and icons) and its name on the right. Enter or a click elsewhere saves; Esc leaves it as it was.
export function ThreadRenameRow({
  projectId,
  thread,
  onDone,
  className
}: {
  projectId: string
  thread: Thread
  onDone: () => void
  className?: string
}) {
  const [name, setName] = useState(thread.name)
  const [icon, setIcon] = useState(iconOf(thread))
  const [color, setColor] = useState(thread.color)
  const picking = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const finished = useRef(false)
  const finish = (keep: boolean) => {
    if (finished.current) return
    finished.current = true
    const patch = renamePatch(thread, name, icon, color)
    if (keep && Object.keys(patch).length) updateThread(projectId, thread.id, patch)
    onDone()
  }
  const inside = (node: EventTarget | null) =>
    node instanceof Node &&
    (!!form.current?.contains(node) ||
      (node instanceof Element && !!node.closest('[data-thread-look]')))
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  // A click outside the row and its picker saves. `finish` reads this render's values, so it's listened for anew
  // each render.
  useEffect(() => {
    const down = (e: PointerEvent) => !inside(e.target) && finish(true)
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  })
  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault()
        finish(true)
      }}
      // Tabbing away saves too; focus going into the picker doesn't.
      onBlur={(e) => !picking.current && !inside(e.relatedTarget) && finish(true)}
      className={className}
    >
      <ThreadLookPopover
        icon={icon}
        color={color}
        onIcon={setIcon}
        onColor={setColor}
        onOpenChange={(open) => (picking.current = open)}
        finalFocus={field}
      >
        <button
          type="button"
          aria-label="Icon and color"
          className="flex size-6 shrink-0 items-center justify-center rounded-md outline-none hover:bg-foreground/5 focus-ring data-popup-open:bg-foreground/5"
        >
          <ThreadIcon
            thread={{ icon, part: '' }}
            className="size-4"
            style={{ color: pigment(color) }}
          />
        </button>
      </ThreadLookPopover>
      <input
        ref={field}
        aria-label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && finish(false)}
        className="min-w-0 flex-1 bg-transparent outline-none selection:bg-primary selection:text-primary-foreground"
      />
    </form>
  )
}

// Rename where there's no nav row to edit in (the thread page's ⋯): the same pair, icon left and name right, in a
// dialog.
function RenameDialog({
  projectId,
  thread,
  open,
  onOpenChange
}: {
  projectId: string
  thread: Thread
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [name, setName] = useState(thread.name)
  const [icon, setIcon] = useState(iconOf(thread))
  const [color, setColor] = useState(thread.color)
  const field = useRef<HTMLInputElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Rename thread</DialogTitle>
          <DialogDescription className="sr-only">
            Give the thread a new name, icon or color.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const patch = renamePatch(thread, name, icon, color)
            if (Object.keys(patch).length) updateThread(projectId, thread.id, patch)
            onOpenChange(false)
          }}
        >
          <div className="flex gap-2">
            <ThreadLookPopover
              icon={icon}
              color={color}
              onIcon={setIcon}
              onColor={setColor}
              finalFocus={field}
            >
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Icon and color"
                className="shrink-0"
              >
                <ThreadIcon
                  thread={{ icon, part: '' }}
                  className="size-4"
                  style={{ color: pigment(color) }}
                />
              </Button>
            </ThreadLookPopover>
            <Input
              ref={field}
              aria-label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
            />
          </div>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// A thread's ⋯ menu: rename (its name, icon and color in one place, Keller, Dec 6), move (the keyboard way to
// reorder), archive or restore. `onRename` renames in place (the nav's row); without it Rename opens a dialog.
// `move={false}` leaves Move up and Move down out where the threads are dragged into order instead (the nav, Keller,
// Dec 4).
export function ThreadMenu({
  projectId,
  thread,
  trigger,
  align = 'start',
  side,
  move = true,
  onRename
}: {
  projectId: string
  thread: Thread
  trigger?: ReactElement
  align?: 'start' | 'end'
  side?: 'right' | 'bottom'
  move?: boolean
  onRename?: () => void
}) {
  const [renaming, setRenaming] = useState(false)
  const threads = useThreads(projectId)
  const at = threads.findIndex((t) => t.id === thread.id)
  const archive = () => {
    updateThread(projectId, thread.id, { archived: true })
    navigate(`/p/${projectId}/home`)
    toast(`${thread.name} archived`, {
      action: {
        label: 'Undo',
        onClick: () => updateThread(projectId, thread.id, { archived: false })
      }
    })
  }
  const restore = () => {
    updateThread(projectId, thread.id, { archived: false })
    toast(`${thread.name} restored`)
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            trigger ?? (
              <Button variant="ghost" size="icon-sm" aria-label={`${thread.name} options`}>
                <MoreHorizontal />
              </Button>
            )
          }
        />
        <DropdownMenuContent align={align} side={side} className="w-44">
          <DropdownMenuItem onClick={() => (onRename ? onRename() : setRenaming(true))}>
            <Pencil />
            Rename
          </DropdownMenuItem>
          {move && at >= 0 && threads.length > 1 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={at === 0}
                onClick={() => moveThread(projectId, thread.id, threads[at - 1]?.id)}
              >
                <ArrowUp />
                Move up
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={at === threads.length - 1}
                onClick={() => moveThread(projectId, thread.id, threads[at + 2]?.id)}
              >
                <ArrowDown />
                Move down
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          {thread.archived ? (
            <DropdownMenuItem onClick={restore}>
              <ArchiveRestore />
              Restore
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem variant="destructive" onClick={archive}>
              <Archive />
              Archive
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {renaming && (
        <RenameDialog
          projectId={projectId}
          thread={thread}
          open={renaming}
          onOpenChange={setRenaming}
        />
      )}
    </>
  )
}

// An archived thread says so at the top of its page, with Restore beside it (its ⋯ has Restore too).
export function ArchivedThreadNote({ projectId, thread }: { projectId: string; thread: Thread }) {
  if (!thread.archived) return null
  return (
    <div className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-2.5 text-sm">
      <Archive className="size-4 text-muted-foreground" />
      <span className="flex-1">Archived</span>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          updateThread(projectId, thread.id, { archived: false })
          toast(`${thread.name} restored`)
        }}
      >
        Restore
      </Button>
    </div>
  )
}

// Pick which of a project's threads you see. Hidden ones leave your sidebar and Home's list; their work stays in the rollups.
export function ShowThreadsMenu({
  projectId,
  trigger,
  side,
  align = 'end'
}: {
  projectId: string
  trigger: ReactElement
  side?: 'right' | 'bottom'
  align?: 'start' | 'end'
}) {
  const threads = useThreads(projectId)
  const off = useHidden(projectId)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent side={side} align={align} className="w-52">
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          Show threads
        </DropdownMenuLabel>
        {threads.map((t) => (
          <DropdownMenuCheckboxItem
            key={t.id}
            checked={!off.includes(t.id)}
            onCheckedChange={(c) => setShown(projectId, t.id, !!c)}
            closeOnClick={false}
          >
            <ThreadIcon thread={t} />
            <span className="truncate">{t.name}</span>
          </DropdownMenuCheckboxItem>
        ))}
        {off.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => off.forEach((id) => setShown(projectId, id, true))}>
              Show all
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
