const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long' })

// "just now", "3 hours ago", "yesterday", "Tuesday", "Oct 23"
export function formatWhen(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const minutes = Math.round((now.getTime() - then.getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.floor(hours / 24)
  if (days <= 1) return 'yesterday'
  if (days < 7) return weekdayFormat.format(then)
  return dayFormat.format(then)
}

export function formatDate(iso: string): string {
  return dayFormat.format(new Date(iso))
}

// "840 KB", "2.4 MB"
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
