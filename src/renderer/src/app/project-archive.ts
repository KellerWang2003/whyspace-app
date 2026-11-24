import { navigate } from '@/lib/router'
import { saveProject, type Project } from '@/lib/workspace'
import { onDay, savedByOf } from './artifact-model'

// Archiving a project takes it out of everyone's sidebar and lists, and keeps everything in it. Only members of the
// workspace archive a project or bring it back: with limited access you see that it's archived, without the buttons.
// The database holds to that, and to who did it, for the app and for AI tools alike.

// Who archived it and when, as a sentence (Keller, Nov 24): "Keller’s Claude archived it yesterday", "You archived
// this project on Thursday". A project archived before Whyspace kept who: "Archived on Nov 12".
export function archivedLine(
  project: Pick<Project, 'archivedAt' | 'archivedBy' | 'archivedTool'>,
  it: 'it' | 'this project' = 'it',
  now = new Date()
): string {
  const when = project.archivedAt ? ` ${onDay(project.archivedAt, now)}` : ''
  if (!project.archivedBy) return `Archived${when}`
  return `${savedByOf({ by: project.archivedBy, tool: project.archivedTool })} archived ${it}${when}`
}

// Archives it and goes to All projects, where it's under Archived.
export function archiveProject(id: string, name: string) {
  navigate('/projects')
  void saveProject(
    id,
    { archived_at: new Date().toISOString() },
    `${name} archived`,
    `Couldn’t archive ${name}. Try again.`
  )
}

export function bringBackProject(id: string, name: string) {
  void saveProject(
    id,
    { archived_at: null },
    `${name} is back`,
    `Couldn’t bring ${name} back. Try again.`
  )
}
