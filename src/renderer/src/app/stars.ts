import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { addStar, errorText, loadStars, removeStar, type StarRow } from '@/lib/data'

// Your stars (Keller, Dec 6): a star on a tile's top right puts that artifact or repo first in its
// thread's row. They're yours alone, like pinned projects, so they load beside the workspace and
// change at once, saved after.

export type Starred = { artifact: (id: string) => boolean; repo: (id: string) => boolean }

let rows: StarRow[] = []
let loaded = false
let version = 0
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

const bump = (): void => {
  version += 1
  listeners.forEach((l) => l())
}

function reloadStars(): Promise<void> {
  loading ??= loadStars()
    .then((next) => {
      rows = next
      loaded = true
      bump()
    })
    .finally(() => {
      loading = null
    })
  return loading
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  if (!loaded) void reloadStars()
  return () => listeners.delete(l)
}

const starred: Starred = {
  artifact: (id) => rows.some((r) => r.artifact_id === id),
  repo: (id) => rows.some((r) => r.project_repo_id === id)
}

/** What you starred. Redraws when it changes. */
export function useStars(): Starred {
  useSyncExternalStore(subscribe, () => version)
  return starred
}

/** Stars it, or takes the star off. */
export async function toggleStar(on: { artifactId?: string; repoId?: string }): Promise<void> {
  const before = rows
  const was = on.artifactId ? starred.artifact(on.artifactId) : starred.repo(on.repoId ?? '')
  rows = was
    ? rows.filter((r) =>
        on.artifactId ? r.artifact_id !== on.artifactId : r.project_repo_id !== on.repoId
      )
    : [
        ...rows,
        {
          id: `new-${Date.now()}`,
          artifact_id: on.artifactId ?? null,
          project_repo_id: on.repoId ?? null
        }
      ]
  bump()
  try {
    await (was ? removeStar(on) : addStar(on))
  } catch (e) {
    rows = before
    bump()
    toast.error(errorText(e))
  }
}
