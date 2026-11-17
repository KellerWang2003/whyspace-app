import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { navigate, showInstead, useRoute } from './router'
import {
  MY_INVITES,
  PROJECTS,
  WORKSPACE,
  WORKSPACES,
  chosenWorkspace,
  joinWorkspace,
  leftOnPurpose,
  madeMyself,
  switchWorkspace,
  useDataVersion,
  type Project,
  type Workspace
} from './workspace'

// What other people did about where you are while the app was open, said once in a toast: an owner
// took you out of a workspace, a teammate added you to a project or took you out of one, and
// someone invited you to another workspace. This is for when you're already here, so the app never
// changes under you without a word.

// Opens a page in one of your workspaces, switching to it first when it isn't the one showing.
function open(workspaceId: string, path: string): void {
  switchWorkspace(workspaceId)
  navigate(path)
}

// The invites this device has said already, so each is said once. They stay in the account menu.
const TOLD = 'whyspace.invites-told'
const told = new Set<string>()
try {
  for (const id of JSON.parse(localStorage.getItem(TOLD) ?? '[]')) told.add(String(id))
} catch {
  // Without storage each invite is said once every time the app opens.
}
const inviteToast = (id: string): string => `invite-${id}`
// The invites not said yet. Remembers them, and forgets the ones that are used or gone: a toast
// still offering one of those goes away.
function newInvites(): typeof MY_INVITES {
  const fresh = MY_INVITES.filter((i) => !told.has(i.id))
  for (const id of told) if (!MY_INVITES.some((i) => i.id === id)) toast.dismiss(inviteToast(id))
  told.clear()
  for (const i of MY_INVITES) told.add(i.id)
  try {
    localStorage.setItem(TOLD, JSON.stringify([...told]))
  } catch {
    // See above.
  }
  return fresh
}

/** Call once, where the signed-in app draws. `ready` is true once everything has loaded. */
export function useWorkspaceNews(ready: boolean): void {
  const version = useDataVersion()
  const route = useRoute()
  // The project whose page is showing, if one is.
  const inProject = route[0] === 'p' ? route[1] : undefined
  // An invite's own link is being taken. It says "You’re in" itself.
  const onLink = route[0] === 'invite'
  // The workspaces you were in at the last look, the one that was showing and your projects in it.
  const before = useRef<{ all: Workspace[]; shown: string; projects: Project[] } | null>(null)

  useEffect(() => {
    if (!ready) return
    const was = before.current
    before.current = { all: WORKSPACES, shown: WORKSPACE.id, projects: PROJECTS }

    if (was) {
      for (const w of was.all) {
        if (WORKSPACES.some((now) => now.id === w.id) || leftOnPurpose(w.id)) continue
        // Its owner removed you, or deleted it.
        toast(`You’re no longer in ${w.name}`)
        if (w.id === was.shown) showInstead('/today')
      }
      for (const w of WORKSPACES) {
        // One you created or joined yourself already said so.
        if (was.all.some((then) => then.id === w.id) || w.id === chosenWorkspace()) continue
        toast(
          `You’re in ${w.name}`,
          w.id === WORKSPACE.id
            ? undefined
            : { action: { label: 'Open', onClick: () => open(w.id, '/today') } }
        )
      }
    }

    // Your projects, as long as the same workspace is still showing: another workspace has its own.
    if (was && was.shown === WORKSPACE.id) {
      for (const p of was.projects) {
        if (PROJECTS.some((now) => now.id === p.id) || leftOnPurpose(p.id)) continue
        // Someone in it took you out.
        toast(`You’re no longer in ${p.name}`)
        if (inProject === p.id) showInstead('/projects')
      }
      for (const p of PROJECTS) {
        if (was.projects.some((then) => then.id === p.id) || madeMyself(p.id)) continue
        // A teammate added you, or its only member left the workspace and it came to you.
        toast(`You were added to ${p.name}`, {
          action: { label: 'Open', onClick: () => navigate(`/p/${p.id}/home`) }
        })
      }
    }

    // An invite to another workspace. With no workspace yet, "Your workspace" lists them instead.
    if (WORKSPACE.id && !onLink) {
      for (const invite of newInvites()) {
        toast(
          invite.invited_by_name
            ? `${invite.invited_by_name} invited you to ${invite.workspace_name}`
            : `You’re invited to ${invite.workspace_name}`,
          {
            id: inviteToast(invite.id),
            action: {
              label: 'Join',
              onClick: () => void joinWorkspace(invite).then((ok) => ok && navigate('/today'))
            }
          }
        )
      }
    }
  }, [ready, version, inProject, onLink])
}
