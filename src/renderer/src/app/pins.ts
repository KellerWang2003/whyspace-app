import { setPinPositions, setProjectPinned } from '@/lib/data'
import {
  ME,
  PROJECTS,
  change,
  previewRows,
  projectName,
  useDataVersion,
  type Project
} from '@/lib/workspace'

// Which projects sit in the rail. Only pinned projects show there; All projects lists every one with a
// pin to switch it. A new project starts pinned. Your pins are yours alone (project_members.pinned).
export function setPinned(id: string, pinned: boolean) {
  // Shown at once; the save follows (Keller, Nov 21: optimistic UX).
  return change(() => setProjectPinned(id, ME.id, pinned), undefined, {
    preview: previewRows('members', (ms) =>
      ms.map((m) =>
        m.project_id === id && m.profile_id === ME.id
          ? { ...m, pinned, pin_position: pinned ? null : m.pin_position }
          : m
      )
    ),
    failed: `Couldn’t ${pinned ? 'pin' : 'unpin'} ${projectName(id)}. Try again.`
  })
}

export function usePinned(id: string) {
  useDataVersion()
  return PROJECTS.find((p) => p.id === id)?.pinned ?? true
}

export function usePinnedFilter() {
  useDataVersion()
  return <T extends { id: string }>(list: T[]) =>
    list.filter((x) => PROJECTS.find((p) => p.id === x.id)?.pinned ?? true)
}

// Your pinned projects in your own order: the ones you've placed by dragging first, then the rest, oldest first
// (Keller, Nov 23).
export function inPinOrder(list: Project[]): Project[] {
  const place = (p: Project) => p.pinPosition ?? Number.MAX_SAFE_INTEGER
  return [...list].sort((a, b) => place(a) - place(b))
}

// Put the pinned projects in this order. Shown at once; only the projects whose place changed are saved.
export function orderPinned(ids: string[]) {
  const was = new Map(PROJECTS.map((p) => [p.id, p.pinPosition]))
  const places = ids.flatMap((projectId, position) =>
    was.get(projectId) === position ? [] : [{ projectId, position }]
  )
  if (!places.length) return
  const moves = new Map(places.map((m) => [m.projectId, m.position]))
  return change(() => setPinPositions(ME.id, places), undefined, {
    preview: previewRows('members', (ms) =>
      ms.map((m) =>
        m.profile_id === ME.id && moves.has(m.project_id)
          ? { ...m, pin_position: moves.get(m.project_id)! }
          : m
      )
    ),
    failed: 'Your pinned projects’ new order didn’t save. Try again.'
  })
}
