import { toast } from 'sonner'
import { navigate } from '@/lib/router'
import { saveProject, type Project } from '@/lib/workspace'
import { onDay, savedByOf } from './artifact-model'
import { toastUndo } from './undo'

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

// Archives it and goes to All projects, where it's under Archived. Undo brings it back and opens it again.
export function archiveProject(id: string, name: string) {
  const from = window.location.hash.replace(/^#/, '') || `/p/${id}`
  navigate('/projects')
  const shown = toastUndo(`${name} archived`, () => {
    bringBackProject(id, name, true)
    navigate(from)
  })
  void saveProject(
    id,
    { archived_at: new Date().toISOString() },
    undefined,
    `Couldn’t archive ${name}. Try again.`
  ).then((saved) => {
    if (!saved) toast.dismiss(shown)
  })
}

// `quiet` when an Undo brings it back: the archive's toast already said what happened.
export function bringBackProject(id: string, name: string, quiet = false) {
  void saveProject(
    id,
    { archived_at: null },
    quiet ? undefined : `${name} is back`,
    `Couldn’t bring ${name} back. Try again.`
  )
}
