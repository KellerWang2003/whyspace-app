// Invites put off with "Not now" on "You’re invited" (screens/welcome.tsx), by workspace, for each
// account on this computer (Keller, Dec 10). They stay in the account menu under your name.
import { ACCOUNT_EMAIL } from './workspace'

const key = (): string => `whyspace.invites.not-now.${ACCOUNT_EMAIL.toLowerCase()}`

export function putOffInvites(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key()) ?? '[]')
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function save(list: string[]): void {
  try {
    localStorage.setItem(key(), JSON.stringify(list))
  } catch {
    // Without storage it asks again next time, which is fine.
  }
}

export function putOffInvite(workspaceId: string): void {
  const list = putOffInvites()
  if (!list.includes(workspaceId)) save([...list, workspaceId])
}

/** Asks again about an invite you put off, as opening its link does. */
export function askAgainAboutInvite(workspaceId: string): void {
  const list = putOffInvites()
  if (list.includes(workspaceId)) save(list.filter((id) => id !== workspaceId))
}
