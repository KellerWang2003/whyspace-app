// What someone can do with a Drive file in Drive (Keller, Dec 11 2026): edit, comment, view or nothing.
// For someone who picked the file, Google says exactly, through their own sign-in. For a teammate who
// didn't, Whyspace reads it from who the file is shared with, through a sign-in that can see that list,
// and only says what it's sure of: shared with a group they might be in is left unknown.

export type Access = 'edit' | 'comment' | 'view' | 'none'

/** From Google's own answer for someone's sign-in (a file's capabilities). */
export function fromCapabilities(
  c: { canEdit?: unknown; canComment?: unknown } | undefined
): Access {
  if (c?.canEdit === true) return 'edit'
  if (c?.canComment === true) return 'comment'
  return 'view'
}

export type Permission = {
  type?: string
  role?: string
  emailAddress?: string
  domain?: string
  deleted?: boolean
}

const RANK: Record<string, number> = {
  owner: 3,
  organizer: 3,
  fileOrganizer: 3,
  writer: 3,
  commenter: 2,
  reader: 1
}
const ACCESS: Access[] = ['none', 'view', 'comment', 'edit']

/**
 * From who a file is shared with, for someone with these addresses (their Whyspace email and the Google
 * account they connected): the most any of those lets them do, 'none' when nothing does, or null when it
 * can't be sure (it's shared with a group they might be in).
 */
export function fromPermissions(
  permissions: Permission[],
  emails: (string | null | undefined)[]
): Access | null {
  const mine = emails
    .filter((e): e is string => typeof e === 'string' && e.includes('@'))
    .map((e) => e.toLowerCase())
  const domains = mine.map((e) => e.slice(e.lastIndexOf('@') + 1))
  let best = 0
  let group = false
  for (const p of permissions) {
    if (p.deleted) continue
    const rank = RANK[p.role ?? ''] ?? 0
    if (p.type === 'anyone') best = Math.max(best, rank)
    else if (p.type === 'user' && p.emailAddress && mine.includes(p.emailAddress.toLowerCase()))
      best = Math.max(best, rank)
    else if (p.type === 'domain' && p.domain && domains.includes(p.domain.toLowerCase()))
      best = Math.max(best, rank)
    else if (p.type === 'group') group = true
  }
  if (best > 0) return ACCESS[best]
  return group ? null : 'none'
}
