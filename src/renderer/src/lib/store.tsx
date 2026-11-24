import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import {
  addDecisionReply,
  addKnotComment,
  answerClash,
  answerMeeting,
  confirmDecision,
  confirmDecisions,
  dismissClash,
  markNotice,
  seeClash,
  setKnotAssignees,
  unconfirmDecision,
  unconfirmDecisions,
  updateKnot,
  type KnotPatch
} from '@/lib/data'
import {
  CLASHES,
  DECISIONS,
  INBOX,
  ME,
  TASKS,
  WORKSPACE,
  WORKSPACES,
  change,
  useDataVersion,
  type Reply,
  type Task,
  type Workspace
} from '@/lib/workspace'

type InboxState = Record<
  string,
  { read?: boolean; done?: boolean; response?: 'accepted' | 'declined' }
>
type ClashChoice = { choice: 'theirs' | 'mine'; reason?: string }

type Store = {
  // Changes show at once everywhere (a knot tied in one list leaves Today too), then save.
  // If a save fails, the change comes back off and a toast says why.
  taskPatches: Record<string, Partial<Task>>
  patchTask: (id: string, patch: Partial<Task>) => void
  confirmed: Record<string, boolean>
  // Confirming takes the why when the decision has none yet.
  confirmDecision: (id: string, why?: string) => void
  unconfirmDecision: (id: string) => void
  // Several at once, with any why you typed for one of them (Confirm all), and its Undo.
  confirmDecisions: (ids: string[], whys?: Record<string, string>) => void
  unconfirmDecisions: (ids: string[]) => void
  // How you settled a clash of yours. "theirs" withdraws your decision; "mine" keeps it, with your reason.
  clashes: Record<string, ClashChoice>
  settleClash: (id: string, choice: 'theirs' | 'mine', reason?: string) => void
  // Clashes you just closed, by clash id, while that saves. "Not a clash" closes it for both
  // people as a wrong alarm. "Got it" only takes its card out of your Needs you.
  closedClashes: Record<string, 'dismissed' | 'done'>
  dismissClash: (clashId: string) => void
  doneWithClash: (clashId: string) => void
  replies: Record<string, Reply[]>
  addReply: (decisionId: string, reply: Reply) => void
  // Notices to bring back in the overlay when you open the file they touch. Nothing sets one
  // yet: Today's "Remind me when I open it" waits for the floating overlay, and a reminder
  // has to be saved in the database before it can outlast a reload.
  reminders: Record<string, boolean>
  setReminder: (id: string, on: boolean) => void
  // The decision sheet, opened from anywhere. It remembers the page it was opened on,
  // so moving to another page closes it.
  sheet: { id: string; at: string } | null
  openDecision: (id: string | null) => void
  inboxState: InboxState
  setInboxRead: (id: string, read: boolean) => void
  setInboxDone: (id: string, done: boolean) => void
  setInviteResponse: (id: string, response: 'accepted' | 'declined') => void
  // The workspace the app is showing, and every workspace you're in. Switching is
  // switchWorkspace (lib/workspace.ts).
  current: Workspace | null
  workspaces: Workspace[]
  // The dialog that creates a workspace.
  workspaceOpen: boolean
  setWorkspaceOpen: (open: boolean) => void
  // The Invite dialog. It starts on the whole workspace, or on one project when it's opened
  // from that project (inviteToProject).
  inviteOpen: boolean
  setInviteOpen: (open: boolean) => void
  inviteProject: string | null
  inviteToProject: (projectId: string) => void
  newProjectOpen: boolean
  setNewProjectOpen: (open: boolean) => void
  searchOpen: boolean
  setSearchOpen: (open: boolean) => void
}

const StoreContext = createContext<Store | null>(null)

const KNOT_STATE = { todo: 'open', prog: 'in_progress', done: 'tied' } as const
const KNOT_PRIORITY = {
  urgent: 'urgent',
  high: 'high',
  med: 'medium',
  low: 'low',
  none: 'none'
} as const

// A knot change in the screens' words, as the database stores it.
function knotPatch(patch: Partial<Task>): KnotPatch {
  const out: KnotPatch = {}
  if (patch.title !== undefined) out.title = patch.title
  if (patch.description !== undefined) out.description = patch.description || null
  if (patch.status !== undefined) out.state = KNOT_STATE[patch.status]
  if (patch.priority !== undefined) out.priority = KNOT_PRIORITY[patch.priority]
  if (patch.owner !== undefined) out.assignee_id = patch.owner || null
  if (patch.dueOn !== undefined) out.due_on = patch.dueOn || null
  if (patch.part !== undefined) out.thread_id = patch.part || null
  if (patch.tool !== undefined) out.tool = patch.tool || null
  if (patch.prompt !== undefined) out.prompt = patch.prompt || null
  return out
}

// Saves a knot change: its own fields, everyone else on it, and a new comment.
async function saveKnot(id: string, patch: Partial<Task>) {
  const fields = knotPatch(patch)
  if (Object.keys(fields).length) await updateKnot(id, fields)
  const knot = TASKS.find((t) => t.id === id)
  if (patch.assignees && knot)
    await setKnotAssignees(
      id,
      knot.project,
      patch.assignees.filter((p) => p !== (patch.owner ?? knot.owner))
    )
  const added = patch.comments?.slice(knot?.comments?.length ?? 0) ?? []
  for (const c of added) await addKnotComment(id, c.text)
}

const without = <T,>(all: Record<string, T>, id: string): Record<string, T> => {
  const next = { ...all }
  delete next[id]
  return next
}
const withoutAll = <T,>(all: Record<string, T>, ids: string[]): Record<string, T> => {
  const next = { ...all }
  for (const id of ids) delete next[id]
  return next
}

export function StoreProvider({ children }: { children: ReactNode }) {
  // The workspace's name and the list of workspaces come from the loaded data, so the store is
  // read again whenever that changes.
  useDataVersion()
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteProject, setInviteProject] = useState<string | null>(null)
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [inboxState, setInboxState] = useState<InboxState>({})
  const [taskPatches, setTaskPatches] = useState<Record<string, Partial<Task>>>({})
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({})
  const [clashes, setClashes] = useState<Record<string, ClashChoice>>({})
  const [closedClashes, setClosedClashes] = useState<Record<string, 'dismissed' | 'done'>>({})
  const [replies, setReplies] = useState<Record<string, Reply[]>>({})
  const [reminders, setReminders] = useState<Record<string, boolean>>({})
  const [sheet, setSheet] = useState<{ id: string; at: string } | null>(null)

  // Shows a change at once, saves it, then drops the stand-in once the saved data is back.
  async function optimistic(apply: () => void, undo: () => void, work: () => Promise<unknown>) {
    apply()
    await change(work)
    undo()
  }

  // A knot's changes that are still saving, oldest first, and the save they wait behind. One
  // knot's changes go out one at a time, in the order they were made, so a card dragged twice
  // in a row ends up where it was dropped last. What shows is the loaded knot with these on top.
  const knotChanges = useRef<Record<string, Partial<Task>[]>>({})
  const knotSaves = useRef<Record<string, Promise<unknown>>>({})
  function showKnot(id: string) {
    const waiting = knotChanges.current[id] ?? []
    setTaskPatches((all) =>
      waiting.length ? { ...all, [id]: Object.assign({}, ...waiting) } : without(all, id)
    )
  }
  // A change comes off once it is saved and loaded again. One that fails comes off at once,
  // before the reload, so the knot goes straight back to what the database holds.
  function changeKnot(id: string, patch: Partial<Task>) {
    const drop = (): void => {
      knotChanges.current[id] = (knotChanges.current[id] ?? []).filter((p) => p !== patch)
      showKnot(id)
    }
    knotChanges.current[id] = [...(knotChanges.current[id] ?? []), patch]
    showKnot(id)
    knotSaves.current[id] = (knotSaves.current[id] ?? Promise.resolve()).then(async () => {
      let failed = false
      await change(() =>
        saveKnot(id, patch).catch((e) => {
          failed = true
          drop()
          throw e
        })
      )
      if (!failed) drop()
    })
  }

  function updateInbox(id: string, patch: InboxState[string]) {
    setInboxState((all) => ({ ...all, [id]: { ...all[id], ...patch } }))
  }

  const store: Store = {
    taskPatches,
    patchTask: changeKnot,
    confirmed,
    confirmDecision: (id, why) =>
      void optimistic(
        () => setConfirmed((all) => ({ ...all, [id]: true })),
        () => setConfirmed((all) => without(all, id)),
        () => confirmDecision(id, why)
      ),
    unconfirmDecision: (id) =>
      void optimistic(
        () => setConfirmed((all) => without(all, id)),
        () => undefined,
        () => unconfirmDecision(id)
      ),
    confirmDecisions: (ids, whys) =>
      void optimistic(
        () =>
          setConfirmed((all) => ({ ...all, ...Object.fromEntries(ids.map((id) => [id, true])) })),
        () => setConfirmed((all) => withoutAll(all, ids)),
        () => confirmDecisions(ids, whys)
      ),
    unconfirmDecisions: (ids) =>
      void optimistic(
        () => setConfirmed((all) => withoutAll(all, ids)),
        () => undefined,
        () => unconfirmDecisions(ids)
      ),
    clashes,
    settleClash: (id, choice, reason) => {
      const clash =
        CLASHES.find((c) => c.open && c.decision === id) ??
        CLASHES.find((c) => c.open && c.id === DECISIONS.find((d) => d.id === id)?.clashId)
      if (!clash) return
      void optimistic(
        () => setClashes((all) => ({ ...all, [id]: { choice, reason } })),
        () => setClashes((all) => without(all, id)),
        () => answerClash(clash.id, choice === 'theirs' ? 'took_theirs' : 'kept_mine', reason)
      )
    },
    closedClashes,
    dismissClash: (clashId) =>
      void optimistic(
        () => setClosedClashes((all) => ({ ...all, [clashId]: 'dismissed' })),
        () => setClosedClashes((all) => without(all, clashId)),
        () => dismissClash(clashId)
      ),
    doneWithClash: (clashId) =>
      void optimistic(
        () => setClosedClashes((all) => ({ ...all, [clashId]: 'done' })),
        () => setClosedClashes((all) => without(all, clashId)),
        () => seeClash(clashId, true)
      ),
    replies,
    addReply: (id, reply) =>
      void optimistic(
        () => setReplies((all) => ({ ...all, [id]: [...(all[id] ?? []), reply] })),
        () => setReplies((all) => without(all, id)),
        () => addDecisionReply(id, reply.text)
      ),
    reminders,
    setReminder: (id, on) => setReminders((all) => ({ ...all, [id]: on })),
    sheet,
    openDecision: (id) => setSheet(id ? { id, at: window.location.hash } : null),
    inboxState,
    setInboxRead: (id, read) =>
      void optimistic(
        () => updateInbox(id, { read }),
        () => setInboxState((all) => without(all, id)),
        () => markNotice(id, { read_at: read ? new Date().toISOString() : null })
      ),
    setInboxDone: (id, done) =>
      void optimistic(
        () => updateInbox(id, { done }),
        () => setInboxState((all) => without(all, id)),
        () => markNotice(id, { done_at: done ? new Date().toISOString() : null })
      ),
    setInviteResponse: (id, response) => {
      const meeting = INBOX.find((i) => i.id === id)?.meeting
      void optimistic(
        () => updateInbox(id, { response }),
        () => undefined,
        async () => {
          if (meeting) await answerMeeting(meeting.sessionId, ME.id, response)
          await markNotice(id, { done_at: new Date().toISOString() })
        }
      )
    },
    current: WORKSPACE.id ? WORKSPACE : null,
    workspaces: WORKSPACES,
    workspaceOpen,
    setWorkspaceOpen,
    inviteOpen,
    setInviteOpen: (open) => {
      if (open) setInviteProject(null)
      setInviteOpen(open)
    },
    inviteProject,
    inviteToProject: (projectId) => {
      setInviteProject(projectId)
      setInviteOpen(true)
    },
    newProjectOpen,
    setNewProjectOpen,
    searchOpen,
    setSearchOpen
  }

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used inside StoreProvider')
  return store
}
