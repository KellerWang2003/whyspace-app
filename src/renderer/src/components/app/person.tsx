import { useState } from 'react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { PEOPLE, initials } from '@/lib/workspace'
import { DuetAvatar } from '@/app/duet-avatar'

// People who share initials get two letters each: the first by name keeps its first two letters, the
// next takes the first letter of its name not taken yet. Keller and Kelly are "Ke" and "Kl".
function lettersOf(id: string): string {
  const name = PEOPLE[id]?.name ?? ''
  const mine = initials(name)
  const same = Object.values(PEOPLE)
    .filter((p) => initials(p.name) === mine)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  if (same.length < 2) return mine
  const taken = new Set<string>()
  for (const p of same) {
    const rest = [...p.name.slice(1).toLowerCase()].filter((c) => /[a-z]/.test(c))
    const second = rest.find((c) => !taken.has(c)) ?? rest[0] ?? ''
    taken.add(second)
    if (p.id === id) return p.name[0] + second
  }
  return mine
}

// A member's photo, or their initials until they add one (Settings › Profile) and whenever the
// photo doesn't load. `agent` draws their Duet instead: its own painted face
// (app/duet-avatar.tsx), never the person's photo. `name` is for someone who isn't in the
// workspace yet (they asked to join): their initials come from it.
export function PersonAvatar({
  id,
  className,
  agent,
  name
}: {
  id: string
  className?: string
  agent?: boolean
  name?: string
}) {
  const p = PEOPLE[id]
  // The link that didn't load, if one didn't: it ran out, or the photo was changed since.
  // The next load brings a new link, which gets its own try.
  const [broken, setBroken] = useState<string>()
  if (agent) return <DuetAvatar owner={id} className={className} />
  if (p?.photo && p.photo !== broken) {
    const photo = p.photo
    return (
      <Avatar className={cn('size-6 bg-muted', className)}>
        <img
          src={photo}
          alt={p.name}
          draggable={false}
          className="size-full object-cover"
          onError={() => setBroken(photo)}
        />
      </Avatar>
    )
  }
  return (
    <Avatar className={cn('size-6', className)}>
      <AvatarFallback className="text-[10px]" aria-label={p?.name ?? name}>
        {lettersOf(id) || initials(name ?? '') || '?'}
      </AvatarFallback>
    </Avatar>
  )
}
