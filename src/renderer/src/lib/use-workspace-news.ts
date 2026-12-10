import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { putOffInvites } from './invite-later'
import { navigate, showInstead, useRoute } from './router'
import {
  ME,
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
// took you out of a workspace, made you a member of it, limited your access or handed it to you,
// a teammate added you to a project or took you out of one, and someone invited you to another
// workspace. This is for when you're already here, so the app never changes under you without a
// word.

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
  const onToday = route[0] === 'today'
  // The workspaces you were in at the last look, the one that was showing, whether you owned it
  // or had limited access to it, and your projects in it.
  const before = useRef<{
    all: Workspace[]
    shown: string
    owned: boolean
    limited: boolean
    projects: Project[]
  } | null>(null)

  useEffect(() => {
    if (!ready) return
    const was = before.current
    const owned = !!ME.id && WORKSPACE.ownerId === ME.id
    before.current = {
      all: WORKSPACES,
      shown: WORKSPACE.id,
      owned,
      limited: WORKSPACE.limited,
      projects: PROJECTS
    }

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

    // The rest is about the workspace showing, as long as it's still the same one: another
    // workspace has its own access and its own projects.
    const prior = was && WORKSPACE.id && was.shown === WORKSPACE.id ? was : null
    // The owner handed it to you, made you a member or limited you to one project. Your projects
    // change with your access, so they aren't said one by one.
    const handed = !!prior && owned && !prior.owned
    const access = !!prior && (handed || prior.limited !== WORKSPACE.limited)
    if (access) {
      toast(
        handed
          ? `You now own ${WORKSPACE.name}`
          : WORKSPACE.limited
            ? `You now have limited access to ${WORKSPACE.name}`
            : `You’re now a member of ${WORKSPACE.name}`
      )
      // The project that was showing may not be yours to see anymore.
      if (inProject && !PROJECTS.some((p) => p.id === inProject)) showInstead('/projects')
    }

    // Your projects, with limited access. A member is in every project, so a project a teammate
    // starts isn't news about them.
    if (prior && !access && WORKSPACE.limited) {
      for (const p of prior.projects) {
        if (PROJECTS.some((now) => now.id === p.id) || leftOnPurpose(p.id)) continue
        // Someone in it took you out.
        toast(`You’re no longer in ${p.name}`)
        if (inProject === p.id) showInstead('/projects')
      }
      for (const p of PROJECTS) {
        if (prior.projects.some((then) => then.id === p.id) || madeMyself(p.id)) continue
        // A member added you.
        toast(`You were added to ${p.name}`, {
          action: { label: 'Open', onClick: () => navigate(`/p/${p.id}/home`) }
        })
      }
    }

    // An invite to another workspace. With no workspace yet it waits until you've created yours. On
    // Today it opens as "You’re invited" instead (InvitedDialog in screens/welcome.tsx), and one you
    // put off there stays quiet.
    if (WORKSPACE.id && !onLink) {
      const off = putOffInvites()
      for (const invite of newInvites()) {
        if (onToday || off.includes(invite.workspace_id)) continue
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
  }, [ready, version, inProject, onLink, onToday])
}
