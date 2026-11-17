import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { navigate, showInstead, useRoute } from './router'
import {
  PROJECTS,
  WORKSPACE,
  WORKSPACES,
  chosenWorkspace,
  leftOnPurpose,
  madeMyself,
  switchWorkspace,
  useDataVersion,
  type Project,
  type Workspace
} from './workspace'

// What other people did about where you are while the app was open, said once in a toast: an owner
// took you out of a workspace, and a teammate added you to a project or took you out of one. This
// is for when you're already here, so the app never changes under you without a word.

// Opens a page in one of your workspaces, switching to it first when it isn't the one showing.
function open(workspaceId: string, path: string): void {
  switchWorkspace(workspaceId)
  navigate(path)
}

/** Call once, where the signed-in app draws. `ready` is true once everything has loaded. */
export function useWorkspaceNews(ready: boolean): void {
  const version = useDataVersion()
  const route = useRoute()
  // The project whose page is showing, if one is.
  const inProject = route[0] === 'p' ? route[1] : undefined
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
  }, [ready, version, inProject])
}
