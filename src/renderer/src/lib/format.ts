const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const weekdayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const shortWeekdayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short' })
const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
})

// A date column ("2026-10-30") is a day, not a moment: read it in local time.
export function fromDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

export function toDay(date: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

const startOfDay = (d: Date): number =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

// Whole days from today: 0 today, 1 yesterday, -1 tomorrow.
export function daysAgo(at: Date | string, now: Date = new Date()): number {
  const then = typeof at === 'string' ? new Date(at) : at
  return Math.round((startOfDay(now) - startOfDay(then)) / 86400000)
}

// "just now", "3 hours ago", "yesterday", "Tuesday", "Oct 23"
export function formatWhen(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const minutes = Math.round((now.getTime() - then.getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = daysAgo(then, now)
  if (days <= 1) return 'yesterday'
  if (days < 7) return weekdayFormat.format(then)
  return dayFormat.format(then)
}

export function formatDate(iso: string): string {
  return dayFormat.format(new Date(iso))
}

// "Today", "Yesterday", "Oct 22": when a decision was made.
export function dayLabel(iso: string, now: Date = new Date()): string {
  const days = daysAgo(iso, now)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return dayFormat.format(new Date(iso))
}

// "Fri Oct 30": a due date.
export function dueLabel(day: string): string {
  const date = fromDay(day)
  return `${shortWeekdayFormat.format(date)} ${dayFormat.format(date)}`
}

// "Oct 30": a milestone.
export function dayOnly(day: string): string {
  return dayFormat.format(fromDay(day))
}

// "25 min", "2 h", "Yesterday": how long someone has been on something.
export function sinceLabel(iso: string, now: Date = new Date()): string {
  const minutes = Math.max(1, Math.round((now.getTime() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h`
  return dayLabel(iso, now)
}

// "5m", "2h", "3d": how old a notice is.
export function ageLabel(iso: string, now: Date = new Date()): string {
  const minutes = Math.max(1, Math.round((now.getTime() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}

// "25 min ago", "1 hour ago", "2 days ago": when a project last changed.
export function agoLabel(iso: string, now: Date = new Date()): string {
  const minutes = Math.max(1, Math.round((now.getTime() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = daysAgo(iso, now)
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`
  const weeks = Math.round(days / 7)
  return `${weeks} week${weeks === 1 ? '' : 's'} ago`
}

// "Oct 22" for a meeting that happened, "Fri Oct 30, 10:00" for one coming up.
export function meetingLabel(startsAt: string, now: Date = new Date()): string {
  const at = new Date(startsAt)
  if (at.getTime() < now.getTime()) return dayFormat.format(at)
  return `${shortWeekdayFormat.format(at)} ${dayFormat.format(at)}, ${timeFormat.format(at)}`
}

// "40 min", "1 h 30 min"
export function lengthLabel(startsAt: string, endsAt: string): string {
  const minutes = Math.round((new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60000)
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

const clockFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h23'
})

// "9:05", "14:30": the time of day something was said.
export function clockLabel(iso: string): string {
  return clockFormat.format(new Date(iso))
}

// "9:42 PM" today, then "Yesterday", "Sat" within the week, "Nov 18" before: when a chat in the list last moved.
export function listWhen(iso: string, now: Date = new Date()): string {
  const days = daysAgo(iso, now)
  if (days <= 0) return clockLabel(iso)
  if (days === 1) return 'Yesterday'
  if (days < 7) return shortWeekdayFormat.format(new Date(iso))
  return dayFormat.format(new Date(iso))
}

// Words as a sentence: "students stop reading" becomes "Students stop reading." For what someone
// typed, and for a decision's title when a Duet says it.
export function sentence(text: string): string {
  const t = text.trim()
  return t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.')
}
