import { toast } from 'sonner'
import {
  archiveDecision,
  decideQuestion,
  editDecision,
  errorCode,
  restoreDecision,
  restoreDecisionVersion
} from '@/lib/data'
import { sentence } from '@/lib/format'
import { ME, change, previewRows, type Decision, type DecisionVersion } from '@/lib/workspace'

// What anyone in a project can do to one of its decisions, wherever it shows (Nov 25): decide an open
// question, edit what a decision says, bring back an earlier version, archive it and restore it. Each one
// shows at once and then saves. If it doesn't save, it comes back off and a toast says why, except an edit
// someone's newer version turned away, which the decision window shows itself.

// The database turns away a change made from an older version with this code.
const STALE = 'PT409'

// saved, or turned away because someone saved a newer version first (the newer one has loaded, and what you
// wrote is still yours to save again), or it failed and a toast said why.
export type SaveResult = 'saved' | 'stale' | 'failed'

// A title as it's saved: one line, starting with a capital.
export const tidyTitle = (text: string): string => {
  const t = text.trim().replace(/\s+/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}
// A why as it's saved: a sentence, or nothing.
export const tidyWhy = (text: string): string => (text.trim() ? sentence(text) : '')

type Shown = { title?: string; why?: string | null; state?: 'open' | 'confirmed' }
const showing = (id: string, patch: Shown) =>
  previewRows('decisions', (rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))

// `quietStale` leaves a stale save to the screen to explain; otherwise the toast says someone changed it.
async function saveFrom(
  work: () => Promise<unknown>,
  preview: ReturnType<typeof showing>,
  { done, quietStale = false }: { done?: string; quietStale?: boolean } = {}
): Promise<SaveResult> {
  let stale = false
  const saved = await change(
    () =>
      work().catch((e: unknown) => {
        stale = errorCode(e) === STALE
        throw e
      }),
    done,
    { preview, quiet: () => quietStale && stale }
  )
  return saved ? 'saved' : stale ? 'stale' : 'failed'
}

// Saves new words for a decision, from the version you were looking at. Words you didn't change stay
// exactly as they were.
export const saveDecisionEdit = (d: Decision, title: string, why: string): Promise<SaveResult> => {
  const t = title.trim() === d.title ? d.title : tidyTitle(title)
  const w = why.trim() === (d.why ?? '').trim() ? (d.why ?? '') : tidyWhy(why)
  return saveFrom(
    () => editDecision(d.id, t, w, d.version),
    showing(d.id, { title: t, why: w || null }),
    { quietStale: true }
  )
}

// Brings back an earlier version as the newest one.
export const bringBackVersion = (d: Decision, v: DecisionVersion): Promise<SaveResult> =>
  saveFrom(
    () => restoreDecisionVersion(d.id, v.number, d.version),
    showing(d.id, { title: v.title, why: v.why ?? null }),
    { done: `Brought back V${v.number}` }
  )

// Decides an open question: the answer becomes the decision, with its why when there is one.
export const decideOpenQuestion = (d: Decision, answer: string, why: string): Promise<boolean> => {
  const t = tidyTitle(answer)
  const w = tidyWhy(why)
  return change(() => decideQuestion(d.id, t, w || undefined), 'Decision saved', {
    preview: showing(d.id, { title: t, state: 'confirmed', ...(w ? { why: w } : {}) })
  })
}

// Archives a decision: it leaves every list at once, and nobody hears about it. The toast can undo it.
export async function archiveNow(d: Decision): Promise<boolean> {
  const shown = toast('Decision archived', {
    action: { label: 'Undo', onClick: () => void restoreNow(d, true) }
  })
  const saved = await change(() => archiveDecision(d.id), undefined, {
    preview: previewRows('decisions', (rows) =>
      rows.map((r) =>
        r.id === d.id ? { ...r, withdrawn_at: new Date().toISOString(), withdrawn_by: ME.id } : r
      )
    ),
    failed: 'Couldn’t archive the decision. Try again.'
  })
  if (!saved) toast.dismiss(shown)
  return saved
}

// Brings an archived decision back into every list. `quiet` for the archive toast's own Undo.
export const restoreNow = (d: Decision, quiet = false): Promise<boolean> =>
  change(() => restoreDecision(d.id), quiet ? undefined : 'Decision restored', {
    preview: previewRows('decisions', (rows) =>
      rows.map((r) => (r.id === d.id ? { ...r, withdrawn_at: null, withdrawn_by: null } : r))
    ),
    failed: 'Couldn’t restore the decision. Try again.'
  })
