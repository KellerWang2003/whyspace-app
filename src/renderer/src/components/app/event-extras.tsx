import { Video } from 'lucide-react'
import { THREADS } from '@/lib/workspace'
import { cn } from '@/lib/utils'

// MOCKUP ONLY (Dec 8 events plan): the database has no link or thread on a meeting yet, so these stand
// in for them by title, to show the design with the seed's meetings.
const MOCK: Record<string, { link?: string; thread?: string }> = {
  'Weekly sync': { link: 'https://zoom.us/j/88213460021' },
  'Poster and video review': { link: 'https://meet.google.com/xpa-qtrk-bnm', thread: 'Marketing' },
  'Print proof call': { link: 'https://zoom.us/j/81145907733', thread: 'Marketing' },
  'App store screenshots': { thread: 'App' },
  'Vet call about the purr': { link: 'https://teams.microsoft.com/l/meetup-join/19%3a', thread: 'Research' },
  'Recall prototype check-in': { link: 'https://meet.google.com/rcl-prto-chk', thread: 'Prototype' },
  'Final crit': { thread: 'Final crit' }
}

export function extrasOf(title: string, project: string): { link?: string; thread?: string } {
  const m = MOCK[title]
  if (!m) return {}
  const thread = m.thread
    ? (THREADS[project] ?? []).find((t) => t.name === m.thread)?.id
    : undefined
  return { link: m.link, thread }
}

// The meeting service a link goes to, by its address.
export type Service = { name: string; color: string }
export function serviceOf(link?: string): Service | undefined {
  if (!link) return undefined
  if (/zoom\.us/.test(link)) return { name: 'Zoom', color: '#2d8cff' }
  if (/meet\.google\.com/.test(link)) return { name: 'Google Meet', color: '#188038' }
  if (/teams\.(microsoft|live)\.com/.test(link)) return { name: 'Teams', color: '#5059c9' }
  return { name: 'Link', color: '#6b6b66' }
}

export function ServiceMark({ service, className }: { service: Service; className?: string }) {
  return (
    <span
      className={cn('inline-flex size-4 shrink-0 items-center justify-center rounded-[4px]', className)}
      style={{ background: service.color }}
    >
      <Video className="size-2.5 text-white" strokeWidth={2} />
    </span>
  )
}

export const shortLink = (link: string) => link.replace(/^https?:\/\//, '').slice(0, 28)
