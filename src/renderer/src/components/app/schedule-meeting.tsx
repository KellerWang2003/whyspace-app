import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { AlignLeft, Clock, Mail, Users, Video, X } from 'lucide-react'
import { PersonAvatar } from '@/components/app/person'
import { ProjectMark } from '@/components/app/project-mark'
import { ServiceMark, serviceOf, shortLink } from '@/components/app/event-extras'
import { cn } from '@/lib/utils'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { MY_PROJECTS, PEOPLE, PROJECTS, THREADS } from '@/lib/workspace'
import { todayNumber } from '@/lib/days'
import {
  addEvent,
  dateOfDay,
  fmtDay,
  pad,
  startOfDay,
  updateEvent,
  type CalEvent
} from '@/components/app/calendar/events'

// What the dialog starts from: a slot picked on the calendar, or an existing meeting to edit.
export type MeetingDraft = Partial<
  Pick<CalEvent, 'id' | 'project' | 'title' | 'start' | 'end' | 'people' | 'link' | 'thread'>
>

// Saving puts the meeting on the calendar. Without a project, the dialog asks which one. A meeting
// stays in the project it was scheduled in, so editing one doesn't ask.
export function ScheduleMeetingDialog({
  project,
  open,
  onOpenChange,
  draft
}: {
  project?: string
  open: boolean
  onOpenChange: (o: boolean) => void
  draft?: MeetingDraft
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-flush className="overflow-hidden sm:max-w-[36rem]">
        {open && <MeetingForm project={project} draft={draft} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

const toDateInput = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const toTimeInput = (ms: number) => {
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const fromInputs = (date: string, time: string) => {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h || 0, min || 0).getTime()
}

// MOCKUP: reads a time out of the title, like "User test Thu 3pm for 1h".
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
function readTime(text: string): { title: string; day?: number; minute?: number; length?: number } {
  let title = text
  let day: number | undefined
  let minute: number | undefined
  let length: number | undefined
  const now = new Date()
  const dm = title.match(/\b(today|tomorrow|(mon|tue|wed|thu|fri|sat|sun)[a-z]*)\b/i)
  if (dm) {
    const w = dm[1].toLowerCase()
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    if (w === 'today') day = base
    else if (w === 'tomorrow') day = base + 86_400_000
    else {
      const target = DAYS.indexOf(w.slice(0, 3))
      const ahead = (target - now.getDay() + 7) % 7 || 7
      day = base + ahead * 86_400_000
    }
    title = title.replace(dm[0], '')
  }
  const tm = title.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i)
  if (tm) {
    let h = Number(tm[1]) % 12
    if (tm[3].toLowerCase() === 'pm') h += 12
    minute = h * 60 + Number(tm[2] ?? 0)
    title = title.replace(tm[0], '')
  }
  const lm = title.match(/\bfor\s+(\d+)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)\b/i)
  if (lm) {
    length = Number(lm[1]) * (lm[2].toLowerCase().startsWith('h') ? 60 : 1)
    title = title.replace(lm[0], '')
  }
  return { title: title.replace(/\s+/g, ' ').trim(), day, minute, length }
}

// A chip that shows the date or time in words and opens the browser's own picker.
function PickerChip({
  type,
  value,
  onChange,
  label,
  className
}: {
  type: 'date' | 'time'
  value: string
  onChange: (v: string) => void
  label: string
  className: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <span className="relative">
      <button
        type="button"
        onClick={() => ref.current?.showPicker?.()}
        className={cn('inline-flex items-center text-sm tabular-nums', className)}
      >
        {label}
      </button>
      <input
        ref={ref}
        type={type}
        step={type === 'time' ? 900 : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0"
      />
    </span>
  )
}

// One line of the form: an icon in the left column, its value beside it, like a calendar's event page.
function Line({
  icon,
  tall,
  children
}: {
  icon: React.ReactNode
  tall?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[1.25rem_1fr] items-start gap-x-4">
      <span
        className={cn(
          'flex items-center justify-center text-muted-foreground',
          tall ? 'h-10' : 'h-8'
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function MeetingForm({
  project: fixed,
  draft,
  close
}: {
  project?: string
  draft?: MeetingDraft
  close: () => void
}) {
  const editing = !!draft?.id
  const start = draft?.start ?? dateOfDay(todayNumber() + 1, 10 * 60)
  const end = draft?.end ?? start + 60 * 60_000
  const [project, setProject] = useState(draft?.project ?? fixed ?? MY_PROJECTS[0]?.id ?? '')
  const [thread, setThread] = useState<string>(draft?.thread ?? '')
  const [title, setTitle] = useState(draft?.title ?? '')
  const [date, setDate] = useState(toDateInput(start))
  const [from, setFrom] = useState(toTimeInput(start))
  const [to, setTo] = useState(toTimeInput(end))
  const [link, setLink] = useState(draft?.link ?? '')
  const [notes, setNotes] = useState('')
  const members = PROJECTS.find((p) => p.id === project)?.members ?? []
  const [people, setPeople] = useState<string[]>(draft?.people ?? members)
  const [guests, setGuests] = useState<string[]>([])
  const [adding, setAdding] = useState('')
  const service = serviceOf(link)
  const threads = (THREADS[project] ?? []).filter((t) => !t.archived)

  const typeTitle = (text: string) => {
    setTitle(text)
    const r = readTime(text)
    const d = r.day ?? fromInputs(date, '00:00')
    if (r.day !== undefined) setDate(toDateInput(d))
    if (r.minute !== undefined) {
      const s = d + r.minute * 60_000
      setFrom(toTimeInput(s))
      setTo(toTimeInput(s + (r.length ?? 60) * 60_000))
    } else if (r.length !== undefined) {
      setTo(toTimeInput(fromInputs(date, from) + r.length * 60_000))
    }
  }

  const save = () => {
    const s = fromInputs(date, from)
    let e = fromInputs(date, to)
    if (e <= s) e = s + 30 * 60_000
    const fields = { title: readTime(title).title || 'Untitled event', start: s, end: e }
    if (editing) {
      void updateEvent(draft!.id!, fields, 'Event updated')
    } else {
      void addEvent(
        { ...fields, project, people },
        `Event scheduled · ${new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(startOfDay(s))}, ${from}`
      )
    }
    close()
  }

  const addPerson = () => {
    const v = adding.trim()
    if (!v) return
    const match = members.find((m) => PEOPLE[m]?.name.toLowerCase().startsWith(v.toLowerCase()))
    if (match) setPeople((p) => (p.includes(match) ? p : [...p, match]))
    else if (v.includes('@')) setGuests((g) => [...g, v])
    setAdding('')
  }

  const field = 'h-7 rounded-md px-1.5 hover:bg-muted'
  const plain = 'h-7 w-auto gap-1 border-0 bg-transparent px-1.5 shadow-none hover:bg-muted'
  const startMs = fromInputs(date, from)

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault()
        save()
      }}
      className="flex flex-col"
    >
      <DialogTitle className="sr-only">{editing ? 'Edit event' : 'New event'}</DialogTitle>
      <div className="flex flex-col gap-5 p-7 pb-6">
        <Line icon={null} tall>
          <input
            aria-label="Title"
            placeholder="Design review Thu 3pm"
            value={title}
            onChange={(e) => typeTitle(e.target.value)}
            onBlur={() => setTitle((t) => readTime(t).title)}
            className="h-10 w-full bg-transparent type-title outline-none placeholder:text-muted-foreground/60"
            autoFocus
          />
        </Line>

        <Line icon={<Clock className="size-4" />}>
          <div className="-ml-1.5 flex flex-wrap items-center text-base">
            <PickerChip
              type="date"
              value={date}
              onChange={setDate}
              label={fmtDay(startMs, { weekday: 'long', month: 'long', day: 'numeric' })}
              className={field}
            />
            <span className="px-0.5 text-muted-foreground">·</span>
            <PickerChip
              type="time"
              value={from}
              onChange={setFrom}
              label={from}
              className={field}
            />
            <span className="text-muted-foreground">–</span>
            <PickerChip type="time" value={to} onChange={setTo} label={to} className={field} />
          </div>
          <div className="-ml-1.5">
            <Select
              items={[
                { value: 'no', label: "Doesn't repeat" },
                { value: 'week', label: 'Every week' }
              ]}
              defaultValue="no"
            >
              <SelectTrigger className={cn(plain, 'text-sm text-muted-foreground')} size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="no">Doesn&apos;t repeat</SelectItem>
                <SelectItem value="week">Every week</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </Line>

        <Line icon={<ProjectMark project={project} className="size-4" />}>
          <div className="-ml-1.5 flex items-center text-sm">
            <Select
              items={MY_PROJECTS.map((p) => ({ value: p.id, label: p.name }))}
              value={project}
              onValueChange={(v) => v !== null && (setProject(v), setThread(''))}
              disabled={editing}
            >
              <SelectTrigger className={plain} size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MY_PROJECTS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-muted-foreground">›</span>
            <Select
              items={[
                { value: '', label: 'Pick a thread' },
                ...threads.map((t) => ({ value: t.id, label: t.name }))
              ]}
              value={thread}
              onValueChange={(v) => setThread(v ?? '')}
            >
              <SelectTrigger className={cn(plain, !thread && 'text-muted-foreground')} size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">No thread</SelectItem>
                {threads.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </Line>

        <Line icon={<Users className="size-4" />}>
          <input
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addPerson()
              }
            }}
            placeholder="Add people or an email"
            className="h-8 w-full rounded-md bg-muted/70 px-2.5 text-sm outline-none placeholder:text-muted-foreground"
          />
          <ul className="mt-2 flex flex-col gap-1">
            {people.map((p, i) => (
              <li
                key={p}
                className="group -ml-1.5 flex h-8 items-center gap-2.5 rounded-md px-1.5 text-sm hover:bg-muted/60"
              >
                <PersonAvatar id={p} className="size-6" />
                <span className="min-w-0 flex-1 truncate">
                  {PEOPLE[p]?.name.split(' ')[0]}
                  {i === 0 && <span className="ml-1.5 text-muted-foreground">Host</span>}
                </span>
                <RemoveButton onClick={() => setPeople((x) => x.filter((y) => y !== p))} />
              </li>
            ))}
            {guests.map((g) => (
              <li
                key={g}
                className="group -ml-1.5 flex h-8 items-center gap-2.5 rounded-md px-1.5 text-sm hover:bg-muted/60"
              >
                <span className="flex size-6 items-center justify-center rounded-full bg-muted">
                  <Mail className="size-3.5 text-muted-foreground" />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {g}
                  <span className="ml-1.5 text-muted-foreground">Guest</span>
                </span>
                <RemoveButton onClick={() => setGuests((x) => x.filter((y) => y !== g))} />
              </li>
            ))}
          </ul>
        </Line>

        <Line icon={<Video className="size-4" />}>
          {service && link ? (
            <div className="group -ml-1.5 flex h-8 items-center gap-2.5 rounded-md px-1.5 text-sm hover:bg-muted/60">
              <ServiceMark service={service} className="size-5" />
              <span>{service.name}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {shortLink(link)}
              </span>
              <RemoveButton onClick={() => setLink('')} />
            </div>
          ) : (
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Add a Zoom, Meet or Teams link"
              className="h-8 w-full rounded-md bg-muted/70 px-2.5 text-sm outline-none placeholder:text-muted-foreground"
            />
          )}
        </Line>

        <Line icon={<AlignLeft className="size-4" />}>
          <textarea
            value={notes ?? ''}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add notes"
            rows={notes ? 3 : 1}
            className="min-h-7 w-full resize-none bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground"
          />
        </Line>
      </div>
      <div className="flex justify-end gap-2 border-t px-7 py-4">
        <Button type="button" variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button type="submit">{editing ? 'Save' : 'Schedule'}</Button>
      </div>
    </form>
  )
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Remove"
      onClick={onClick}
      className="rounded p-1 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground"
    >
      <X className="size-3.5" />
    </button>
  )
}
