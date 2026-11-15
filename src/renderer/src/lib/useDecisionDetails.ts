import { useCallback, useEffect, useState } from 'react'
import { decisionExists, errorText, fileLink, listFiles, type StoredFile } from './data'
import { platform } from './platform'

type Details = { id: string; files: StoredFile[] | null; fileError: string | null; gone: boolean }

export type DecisionDetails = Omit<Details, 'id'> & { openFile: (path: string) => void }

// What a decision's sheet loads when it opens: its files, and whether it still exists (someone
// may have deleted it after the list loaded; then onGone reloads the list).
export function useDecisionDetails(
  projectId: string,
  decisionId: string | null,
  onGone: () => void
): DecisionDetails {
  const [details, setDetails] = useState<Details | null>(null)

  // Changes one decision's details, starting fresh when it's a different decision.
  const patch = useCallback((id: string, change: Partial<Details>) => {
    setDetails((d) => ({
      ...(d?.id === id ? d : { id, files: null, fileError: null, gone: false }),
      ...change
    }))
  }, [])

  useEffect(() => {
    if (!decisionId) return
    let live = true
    decisionExists(decisionId)
      .then((exists) => {
        if (live && !exists) {
          patch(decisionId, { gone: true })
          onGone()
        }
      })
      // Offline, the sheet keeps showing what the list loaded, and Files says what failed.
      .catch(() => {})
    listFiles(projectId, decisionId)
      .then((files) => live && patch(decisionId, { files }))
      .catch((e) => live && patch(decisionId, { fileError: errorText(e) }))
    return () => {
      live = false
    }
  }, [projectId, decisionId, onGone, patch])

  const openFile = useCallback(
    async (path: string) => {
      try {
        platform.openExternal(await fileLink(path))
      } catch (e) {
        if (decisionId) patch(decisionId, { fileError: errorText(e) })
      }
    },
    [decisionId, patch]
  )

  // Until the new decision's details arrive, its files are loading.
  const current = details?.id === decisionId ? details : null
  return {
    files: current?.files ?? null,
    fileError: current?.fileError ?? null,
    gone: current?.gone ?? false,
    openFile: (path) => void openFile(path)
  }
}
