import { toast } from 'sonner'
import { ARTIFACTS, change, type Preview } from '@/lib/workspace'
import { moveArtifact, UNDO_MS } from './work'

// Undo on a toast (Keller, Dec 6): anything easy to do by mistake says so in a toast with Undo, for the same few
// seconds everywhere.

// A change that's already saved: Undo puts it back.
export function toastUndo(said: string, undo: () => void): string | number {
  return toast(said, { action: { label: 'Undo', onClick: undo }, duration: UNDO_MS })
}

// A change that can't be put back once saved, like removing a picture: it shows at once, and saves only once the
// toast's Undo has gone. Undo drops it before anything is saved.
const UNDONE = new Error('undone')
export function changeLater(
  said: string,
  work: () => Promise<unknown>,
  { preview, failed }: { preview: Preview; failed?: string }
): Promise<boolean> {
  let undo = (): void => undefined
  const waited = new Promise<void>((done, stop) => {
    const later = window.setTimeout(done, UNDO_MS)
    undo = () => {
      window.clearTimeout(later)
      stop(UNDONE)
    }
  })
  toast(said, { action: { label: 'Undo', onClick: () => undo() }, duration: UNDO_MS })
  return change(
    async () => {
      await waited
      await work()
    },
    undefined,
    { preview, failed, quiet: (e) => e === UNDONE }
  )
}

// Moves an artifact to another thread, and Undo moves it back to the one it was in.
export function moveArtifactUndo(id: string, threadId: string, said: string): void {
  const from = ARTIFACTS.find((a) => a.id === id)?.part ?? ''
  void moveArtifact(id, threadId).then((moved) => {
    if (moved) toastUndo(said, () => void moveArtifact(id, from))
  })
}
