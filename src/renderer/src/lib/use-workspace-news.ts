import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { navigate, showInstead, useRoute } from './router'
import {
  ALL_ASKS,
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
// let you into a workspace or took you out of one, a teammate added you to a project or took you
// out of one, and someone asked to join a workspace you own. This is for when you're already here,
// so the app never changes under you without a word.

// The asks this device already told you about.
const TOLD = 'whyspace.asks-told'
let told: Set<string> | null = null
function toldAlready(): Set<string> {
  if (told) return told
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(TOLD) ?? '[]')
    told = new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [])
  } catch {
    told = new Set()
  }
  return told
}
// Keeps only the asks still waiting, so the list stays as short as they are.
function remember(waiting: string[]): void {
  told = new Set(waiting)
  try {
    localStorage.setItem(TOLD, JSON.stringify(waiting))
  } catch {
    // Without storage it holds until the app closes.
  }
}

// Opens a page in one of your workspaces, switching to it first when it isn't the one showing.
function open(workspaceId: string, path: string): void {
  switchWorkspace(workspaceId)
  navigate(path)
}

/** Call once, where the signed-in app draws. `ready` is true once everything has loaded. */
export function useWorkspaceNews(ready: boolean): void {
  const version = useDataVersion()
  const route = useRoute()
  const onMembers = route[0] === 'settings' && route[1] === 'members'
  // The project whose page is showing, if one is.
  const inProject = route[0] === 'p' ? route[1] : undefined
  // The workspaces you were in at the last look, the one that was showing and your projects in it.
  const before = useRef<{ all: Workspace[]; shown: string; projects: Project[] } | null>(null)
  // The workspaces whose toast about people asking may still be up.
  const saying = useRef(new Set<string>())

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

    const seen = toldAlready()
    const fresh = ALL_ASKS.filter((a) => !seen.has(a.id))
    remember(ALL_ASKS.map((a) => a.id))
    // On Members in that workspace the people who asked are already in front of you.
    const inFront = (id: string): boolean => onMembers && id === WORKSPACE.id
    for (const id of [...saying.current]) {
      // Once they're all answered there's nobody left to see.
      if (ALL_ASKS.some((a) => a.workspace === id) && !inFront(id)) continue
      saying.current.delete(id)
      toast.dismiss(`asked-${id}`)
    }
    for (const w of WORKSPACES) {
      const asks = fresh.filter((a) => a.workspace === w.id)
      if (!asks.length || inFront(w.id)) continue
      saying.current.add(w.id)
      toast(
        asks.length === 1
          ? `${asks[0].name} asked to join ${w.name}`
          : `${asks.length} people asked to join ${w.name}`,
        {
          id: `asked-${w.id}`,
          duration: 10_000,
          action: { label: 'See who asked', onClick: () => open(w.id, '/settings/members') }
        }
      )
    }
  }, [ready, version, onMembers, inProject])
}
