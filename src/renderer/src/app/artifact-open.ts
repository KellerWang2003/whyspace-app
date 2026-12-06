import { useSyncExternalStore } from 'react'

// Opening an artifact, from anywhere (Keller, Dec 6): its overlay opens over the page you're on and leaves that
// page as it was, so closing it puts you back exactly where you were. Like the decision window, it remembers the
// page it opened on, and moving to another page closes it. A pasted link to an artifact
// (#/p/<project>/artifacts/<id>) still opens it, over the project's Artifacts page (ArtifactOverlayHost).
type Opened = { id: string; at: string } | null

let opened: Opened = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((cb) => cb())

export function openArtifact(id: string) {
  opened = { id, at: window.location.hash }
  tell()
}

export function closeArtifact() {
  if (!opened) return
  opened = null
  tell()
}

// Another page closes it.
window.addEventListener('hashchange', () => {
  if (opened && opened.at !== window.location.hash) closeArtifact()
})

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

// The artifact open over this page, if any.
export function useOpenedArtifact(): string | undefined {
  return useSyncExternalStore(subscribe, () => opened)?.id
}
