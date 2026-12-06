import { useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { deleteViews, errorText, saveViews, type SavedViewRow, type ViewsPage } from './data'
import type { Json } from './database.types'
import {
  LOADED,
  SAVED_VIEWS,
  loadWorkspace,
  loadsStarted,
  subscribeData,
  useDataVersion
} from './workspace'

// Notion-style saved views for a table page. Each view keeps its own filters, sort and layout,
// and every change made while a view is open saves straight into it. Views are yours alone and
// live in the database (saved_views), so they follow you to every device.
//
// Until you change something, a page shows its built-in views and nothing is saved. Your first
// change saves all of them as your own, with that change in place.

export type SavedView<F> = {
  id: string
  name: string
  filters: F
  sort: { key: string; dir: 'asc' | 'desc' } | null
  locked?: boolean
}

// The built-in views' names while tasks were called knots, and their names now.
const KNOT_NAMES: Record<string, string> = { 'My open knots': 'My open tasks', Tied: 'Done' }

// Where a set of views belongs: a page of a project, or with no project, your tasks across projects.
export type ViewsPlace = { page: ViewsPage; projectId: string | null }

// What a view's filters can hold: anything the database can keep as JSON.
type Filters = { [key: string]: Json | undefined }

// The longest name the database takes.
const NAME_MAX = 60

// ---- Changes on their way to the database ----------------------------------------------
//
// A change shows at once and saves after. Until the loaded lists hold it, it waits here and
// goes on top of them: `row` is the view as it is now (null once it's deleted), and `saved` is
// how many loads had started when the database confirmed it (null while the save is on its
// way). Any load that started later has the change in it, so then the change can go.

const changes = new Map<string, { row: SavedViewRow | null; saved: number | null }>()
let changed = 0
const watchers = new Set<() => void>()
const watch = (watcher: () => void): (() => void) => {
  watchers.add(watcher)
  return () => watchers.delete(watcher)
}
const tell = (): void => {
  changed += 1
  watchers.forEach((watcher) => watcher())
}

subscribeData(() => {
  for (const [id, change] of changes)
    if (change.saved !== null && LOADED > change.saved) changes.delete(id)
})

// Your saved views for a place, in order, with the changes still on their way.
function rowsAt(place: ViewsPlace): SavedViewRow[] {
  const here = (r: SavedViewRow): boolean =>
    r.page === place.page && r.project_id === place.projectId
  const rows = SAVED_VIEWS.filter((r) => here(r) && !changes.has(r.id))
  for (const { row } of changes.values()) if (row && here(row)) rows.push(row)
  return rows.sort((a, b) => a.position - b.position)
}

// The "View deleted" toasts on screen, each with its Undo. When a save fails the page goes back
// to what the database holds, so a toast that says a view is gone may no longer be true.
const deletedToasts = new Set<string | number>()

let saving = false

// Sends what's waiting, one request at a time and in order, so a quick run of changes to one
// view ends with the last one saved.
async function save(): Promise<void> {
  if (saving) return
  saving = true
  try {
    for (;;) {
      const waiting = [...changes].filter(([, change]) => change.saved === null)
      if (!waiting.length) break
      await saveViews(waiting.flatMap(([, change]) => (change.row ? [change.row] : [])))
      await deleteViews(waiting.flatMap(([id, change]) => (change.row ? [] : [id])))
      const now = loadsStarted()
      // A view that changed again while this was saving goes in the next round.
      for (const [id, change] of waiting) if (changes.get(id) === change) change.saved = now
    }
  } catch (e) {
    // Nothing shows a change that didn't happen: back to what the database holds.
    changes.clear()
    deletedToasts.forEach((shown) => toast.dismiss(shown))
    deletedToasts.clear()
    tell()
    toast.error(errorText(e))
    await loadWorkspace().catch(() => undefined)
  } finally {
    saving = false
  }
}

function put(rows: SavedViewRow[], deleted: string[]): void {
  for (const row of rows) changes.set(row.id, { row, saved: null })
  for (const id of deleted) changes.set(id, { row: null, saved: null })
  tell()
  void save()
}

// ---- The hook --------------------------------------------------------------------------

function toView<F extends Filters>(row: SavedViewRow, blank: F): SavedView<F> {
  return {
    id: row.id,
    name: row.name,
    // Fill in filter fields added since the view was saved.
    filters: { ...blank, ...(row.filters as Partial<F>) },
    sort: row.sort_key ? { key: row.sort_key, dir: row.sort_desc ? 'desc' : 'asc' } : null,
    locked: row.locked
  }
}

function toRow<F extends Filters>(
  view: SavedView<F>,
  place: ViewsPlace,
  position: number
): SavedViewRow {
  return {
    id: view.id,
    project_id: place.projectId,
    page: place.page,
    name: view.name,
    filters: view.filters,
    sort_key: view.sort?.key ?? null,
    sort_desc: view.sort?.dir === 'desc',
    locked: !!view.locked,
    position
  }
}

const alike = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

// What a change leaves behind: the views, which of them it touched, and the one to open
// (the open one stays open when it names none).
type Change<F> = { views: SavedView<F>[]; touched: string[]; open?: string }

// `place` says where the views are kept. Without one they last for this visit only (the design
// system page). `builtIn` are the views the page starts everyone with, and `blank` is a view
// with no filters.
export function useSavedViews<F extends Filters>(
  place: ViewsPlace | null,
  builtIn: SavedView<F>[],
  blank: F
) {
  useDataVersion()
  useSyncExternalStore(watch, () => changed)
  // Without a place the views are kept here.
  const [visit, setVisit] = useState(builtIn)
  const [openId, setOpenId] = useState<string>()
  // Both as they stand right now, for a change that follows another before the page redraws.
  const latest = useRef({ visit, openId })

  const read = (kept: SavedView<F>[], open: string | undefined) => {
    const rows = place ? rowsAt(place) : []
    // Yours once you've saved any; the built-in ones until then.
    // The locked view saved under its old built-in name, "All", takes the page's name for it now (the Tasks views
    // call it "All tasks", Keller, Nov 21). Views saved under the knot names (Nov 14 to Dec 4) take the task names
    // back. A name you gave it yourself stays.
    const lockedName = builtIn.find((b) => b.locked)?.name
    const saved = rows.map((r) => {
      const v = toView(r, blank)
      if (v.locked && (v.name === 'All' || v.name === 'All knots') && lockedName)
        return { ...v, name: lockedName }
      const now = KNOT_NAMES[v.name]
      return now && builtIn.some((b) => b.name === now) ? { ...v, name: now } : v
    })
    const views = !place ? kept : rows.length ? saved : builtIn
    return { rows, views, active: views.find((v) => v.id === open) ?? views[0] }
  }
  // What a view filters before anything in it is changed: a built-in view's own filters (found
  // by its name once it's saved under a new id), and nothing for a view you made.
  const startOf = (view: SavedView<F>): F =>
    (builtIn.find((b) => b.id === view.id) ?? builtIn.find((b) => b.name === view.name))?.filters ??
    blank

  const { views, active } = read(visit, openId)

  const open = (id: string | undefined): void => {
    latest.current.openId = id
    setOpenId(id)
  }

  // Makes a change to the views as they are right now, and saves what it touched. Gives back
  // where each view sat before the change, or nothing when there was nothing to change.
  const change = (
    make: (
      views: SavedView<F>[],
      active: SavedView<F>,
      real: (id: string) => string
    ) => Change<F> | null
  ): Map<string, number> | null => {
    const now = read(latest.current.visit, latest.current.openId)
    // Before your first change the views are the built-in ones under their own ids, so they
    // all get saved, each under an id of its own. `real` turns the old id into the new one.
    const first = !!place && !now.rows.length
    const ids = new Map(first ? now.views.map((v) => [v.id, crypto.randomUUID()]) : [])
    const real = (id: string): string => ids.get(id) ?? id
    const own = now.views.map((v) => ({ ...v, id: real(v.id) }))
    const made = make(own, { ...now.active, id: real(now.active.id) }, real)
    if (!made) return null
    open(made.open ?? real(now.active.id))
    // A view's place is its position in the database once it's saved, and where it sits in the
    // row until then.
    const at = new Map(
      place && !first
        ? now.rows.map((r) => [r.id, r.position] as const)
        : own.map((v, i) => [v.id, i] as const)
    )
    if (!place) {
      latest.current.visit = made.views
      setVisit(made.views)
      return at
    }
    // A view keeps its place, and a new one goes at the end. A deleted view's place stays
    // free, so Undo can put it back there.
    let last = Math.max(-1, ...at.values())
    put(
      made.views
        .map((v) => toRow(v, place, at.get(v.id) ?? ++last))
        .filter((r) => first || made.touched.includes(r.id)),
      now.rows.filter((r) => !made.views.some((v) => v.id === r.id)).map((r) => r.id)
    )
    return at
  }

  // Undo for a deleted view: back where it sat, and open again.
  const restore = (view: SavedView<F>, at: number): void => {
    const now = read(latest.current.visit, latest.current.openId)
    if (now.views.some((v) => v.id === view.id)) return
    if (!place) {
      const visit = [...now.views.slice(0, at), view, ...now.views.slice(at)]
      latest.current.visit = visit
      setVisit(visit)
    } else {
      // With nothing saved here, the delete didn't save either: the view never left.
      if (!now.rows.length) return
      // Its old place, unless a view made since then took it.
      const taken = now.rows.some((r) => r.position === at)
      const end = Math.max(...now.rows.map((r) => r.position)) + 1
      put([toRow(view, place, taken ? end : at)], [])
    }
    open(view.id)
  }

  // Changes one view: the open one, or the one named. `edit` gives back nothing when there's
  // nothing to change, so picking what's already picked saves nothing.
  const patch = (
    id: string | null,
    edit: (view: SavedView<F>) => Partial<SavedView<F>> | null
  ): void => {
    change((all, open, real) => {
      const view = all.find((v) => v.id === (id === null ? open.id : real(id)))
      const edited = view && edit(view)
      if (!view || !edited) return null
      return { views: all.map((v) => (v === view ? { ...v, ...edited } : v)), touched: [view.id] }
    })
  }

  const copyOf = (from: SavedView<F>, name: string): SavedView<F> => ({
    ...from,
    id: crypto.randomUUID(),
    name: name.slice(0, NAME_MAX),
    locked: false
  })

  return {
    views,
    active,
    // The open view's filters before anything in it was changed.
    start: startOf(active),
    select: (id: string) => open(id),
    // Edits to filters or sort land in the open view.
    setFilters: (f: Partial<F>) =>
      patch(null, (view) => {
        const filters = { ...view.filters, ...f }
        return alike(filters, view.filters) ? null : { filters }
      }),
    // Back to the view's starting filters. `keep` holds on to what isn't a filter, like the layout.
    resetFilters: (keep?: Partial<F>) =>
      patch(null, (view) => {
        const filters = { ...startOf(view), ...keep }
        return alike(filters, view.filters) ? null : { filters }
      }),
    setSort: (sort: SavedView<F>['sort']) =>
      patch(null, (view) => (alike(sort, view.sort) ? null : { sort })),
    add: () => {
      const view = copyOf({ id: '', name: 'New view', filters: blank, sort: null }, 'New view')
      change((all) => ({ views: [...all, view], touched: [view.id], open: view.id }))
      return view.id
    },
    duplicate: (id: string) => {
      change((all, _open, real) => {
        const from = all.find((v) => v.id === real(id))
        if (!from) return null
        const view = copyOf(from, `${from.name} copy`)
        return { views: [...all, view], touched: [view.id], open: view.id }
      })
    },
    rename: (id: string, name: string) =>
      patch(id, (view) => {
        const next = name.trim().slice(0, NAME_MAX)
        return !next || next === view.name ? null : { name: next }
      }),
    // Deleting is for good, so the toast that says it's gone can take it back.
    remove: (id: string) => {
      let gone: SavedView<F> | undefined
      const at = change((all, open, real) => {
        gone = all.find((v) => v.id === real(id))
        if (!gone) return null
        const left = all.filter((v) => v !== gone)
        return { views: left, touched: [], open: gone.id === open.id ? left[0]?.id : open.id }
      })
      const view = gone
      if (!view || !at) return
      const forget = (): void => void deletedToasts.delete(shown)
      const shown = toast('View deleted', {
        action: {
          label: 'Undo',
          onClick: () => {
            forget()
            restore(view, at.get(view.id) ?? 0)
          }
        },
        onAutoClose: forget,
        onDismiss: forget
      })
      deletedToasts.add(shown)
    }
  }
}
