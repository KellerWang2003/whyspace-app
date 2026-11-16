import { setProjectPinned } from '@/lib/data'
import { ME, PROJECTS, change, useDataVersion } from '@/lib/workspace'

// Which projects sit in the rail. Only pinned projects show there; All projects lists every one with a
// pin to switch it. A new project starts pinned. Your pins are yours alone (project_members.pinned).
export function setPinned(id: string, pinned: boolean) {
  return change(() => setProjectPinned(id, ME.id, pinned))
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
