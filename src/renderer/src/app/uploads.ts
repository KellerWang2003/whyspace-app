import { useSyncExternalStore } from 'react'

// Videos on their way up (Keller, Dec 13): how far each upload is, by artifact, so its tile shows it while it goes, and
// the file on this computer, so its frame and player show at once instead of waiting for the store. The file stays
// for as long as the app is open; the share goes once the upload ends.

const shares = new Map<string, number>()
const local = new Map<string, string>()
const listeners = new Set<() => void>()
let version = 0
const tell = () => {
  version++
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export function startUpload(id: string, file: File) {
  shares.set(id, 0)
  local.set(id, URL.createObjectURL(file))
  tell()
}

export function uploadMoved(id: string, share: number) {
  if (!shares.has(id)) return
  shares.set(id, Math.max(0, Math.min(1, share)))
  tell()
}

// A failed upload takes its file back too, since its artifact is gone.
export function endUpload(id: string, failed = false) {
  shares.delete(id)
  if (failed) {
    const url = local.get(id)
    if (url) URL.revokeObjectURL(url)
    local.delete(id)
  }
  tell()
}

// How far it is, from 0 to 1, or undefined when it isn't uploading.
export function useUploadShare(id: string): number | undefined {
  useSyncExternalStore(subscribe, () => version)
  return shares.get(id)
}

// The file on this computer, for a video uploaded from here while the app has been open.
export function useLocalFile(id: string): string | undefined {
  useSyncExternalStore(subscribe, () => version)
  return local.get(id)
}
