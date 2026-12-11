import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  addDuetMessage,
  askDuetQuestion,
  deleteDuetChat as deleteDuetChatRow,
  errorCode,
  errorText,
  loadDuetRows,
  logTold,
  renameDuetChat as saveDuetChatTitle,
  startDuetChat,
  type DuetQuestion,
  type DuetRows
} from '@/lib/data'
import { navigate } from '@/lib/router'
import {
  ME,
  PEOPLE,
  SETTINGS,
  WORKSPACE,
  WORKSPACES,
  decisionById,
  inProjectNow,
  loadWorkspace,
  projectName,
  refreshCredits,
  useDataVersion
} from '@/lib/workspace'
import { duetOf, sureOf, type DuetLine, type Sure } from './duet'
import { UNDO_MS } from './work'

// A first name. Someone the workspace hasn't loaded yet has no name here.
export const first = (id: string) => PEOPLE[id]?.name.split(' ')[0] ?? 'Someone'

// A line of what your Duet did: "told Kelly …" or "took …", lowercase so a sentence can start with it.
// `byYou`: you answered it yourself; otherwise `sure` says how sure your Duet was.
export type Handled = {
  id: string
  who: string
  text: string
  decision?: string
  project: string
  when: string
  at: string
  day: DuetLine['day']
  byYou?: boolean
  kind?: DuetLine['kind']
  where?: string
  sure?: Sure
}

// What your Duet did and what waits on you, in one project or all of them. A question is handled
// once you answered it, or once the decision that answers it is decided. A question from someone
// who left its project stops waiting on you, since the answer can't go to them anymore.
export function useDuetActivity(projectId?: string): { asked: DuetLine[]; handled: Handled[] } {
  useDataVersion()
  const asked: DuetLine[] = []
  const handled: Handled[] = []
  for (const l of duetOf(ME.id)) {
    if (projectId && l.project !== projectId) continue
    if (l.kind === 'answered')
      handled.push({ ...l, text: `told ${first(l.who)} ${l.text}`, sure: sureOf(l) })
    else if (l.kind === 'precedent') handled.push({ ...l, text: `took ${l.text}`, sure: sureOf(l) })
    else if (l.answer)
      handled.push({ ...l, text: `told ${first(l.who)}: ${l.answer}`, byYou: true })
    // The decision that answers it is decided, so your Duet passed it on word for word.
    else if (l.decision && decisionById(l.decision)?.status === 'decided')
      handled.push({
        ...l,
        text: `told ${first(l.who)}: ${decisionById(l.decision)?.title ?? l.text}`,
        sure: 'sure'
      })
    else if (inProjectNow(l.project, l.who)) asked.push(l)
  }
  // Latest first.
  return { asked, handled: handled.sort((a, b) => b.at.localeCompare(a.at)) }
}

// How your Duet treats a teammate's question (your settings): answer from your decisions, draft a
// reply for you to send, or pass every question straight to you.
export type Level = 'answer' | 'draft' | 'off'
export const levelNow = (): Level => SETTINGS?.duet_level ?? 'answer'
// Whether your Bobbin asks under a message of yours to log a decision you made in it (your settings).
// Asking it with @Bobbin works either way.
export const asksToLog = (): boolean => SETTINGS?.duet_asks_to_log ?? true

// The reply window (reply-dialog.tsx): which teammate's question is open. Today, While you were away
// and the Duet tab all open the same one.
let replyId: string | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
export const openReply = (id: string) => {
  replyId = id
  tell()
}
export const closeReply = () => {
  replyId = null
  tell()
}
export function useReply(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => replyId
  )
}

// ---- Your chats with your Duet ------------------------------------------------------

// Your chats with your Duet, listed in the Duet tab. They are saved (lib/data.ts) and only you see
// them. A chat is about one workspace, and the tab lists the chats of the workspace that's showing.
// Your Duet answers a question from the decisions and docs you can see: Claude writes the answer,
// behind the duet Edge Function, and the function saves your question with it. Two things the app
// answers itself, from what it already shows (components/app/conversation.ts): what happened while
// you were away, and which decisions need you.
// A chat can be renamed and deleted. Deleting waits a few seconds, so Undo can take it back.

export type DuetMsg = {
  id: string
  who: 'me' | 'ai'
  text: string
  at: string
  // The decisions an answer cites.
  refs?: string[]
  // The docs it cites, each with the version your Duet read when Whyspace keeps the doc.
  docs?: { id: string; version?: number }[]
  // How sure your Duet was of the answer. None when nothing covered the question.
  sure?: Sure
  // The answer shows While you were away, for one project or all of them.
  caught?: { project?: string }
  // Your Duet's answer, still on its way. Its words show as they're written.
  thinking?: boolean
  // The doc your Duet opened to read before it answers.
  reading?: string
  // The Google Drive file it's suggesting a change to, before it answers (Keller, Dec 11).
  changing?: string
  // The changes to Google Drive files it suggested in this answer, each made with Make the change.
  changes?: DriveChange[]
  // You told your Bobbin something you decided: the decision it logged in your name, or, when it
  // couldn't tell the project, what it asks you to place (`decision` unset until you pick one).
  log?: DuetLog
}

// A change your Bobbin suggested to a Google Drive file (Keller, Dec 11), under its answer: where it goes
// (`how`, with `passage`, `body`, `rows` and `sheet` as the drive function makes it), a line on what it does,
// and how it stands. Nothing changes in Drive until you press Make the change (app/drive-change.tsx).
export type DriveChange = {
  id: string
  artifact: string
  project: string
  how: 'add_after' | 'replace' | 'add_at_end' | 'add_rows'
  passage?: string
  body?: string
  rows?: string[][]
  sheet?: string
  summary: string
  state: 'proposed' | 'made' | 'dismissed' | 'failed'
  problem?: string
}

export type DuetLog = {
  id: string
  title: string
  decided: boolean
  decision?: string
  logged: boolean
}

// What the app says back by itself, without your Duet's AI.
export type DuetAnswer = Pick<DuetMsg, 'text' | 'refs' | 'caught'>

// Where a question was asked from: a decision's window, or a project.
export type AskedFrom = NonNullable<DuetQuestion['about']>

// One chat. The list names it by your first message in it; a chat Open in Duet started is named
// after that card.
export type DuetChat = { id: string; title?: string; msgs: DuetMsg[]; at: string }
export function titleOf(c: Pick<DuetChat, 'title' | 'msgs'>) {
  if (c.title) return c.title
  const m = c.msgs.find((x) => x.who === 'me') ?? c.msgs[0]
  return !m ? 'New chat' : m.who === 'ai' && m.caught ? 'While you were away' : m.text
}

// What was loaded, the messages still saving (by chat, with NEW for a chat that has no id yet), the
// names you just gave, the chats you're deleting (`gone`, hidden while Undo can still take them
// back), and the chat open last.
const NEW = 'new'
export type DuetChatsState = {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error?: string
  rows: DuetRows | null
  sending: Record<string, DuetMsg[]>
  titles: Record<string, string>
  gone: string[]
  last?: string
}
const NO_CHATS: DuetChatsState = { status: 'idle', rows: null, sending: {}, titles: {}, gone: [] }
let chats: DuetChatsState = NO_CHATS
const chatListeners = new Set<() => void>()
const setChats = (patch: Partial<DuetChatsState>) => {
  chats = { ...chats, ...patch }
  chatListeners.forEach((l) => l())
}
const subscribeChats = (l: () => void) => {
  chatListeners.add(l)
  return () => {
    chatListeners.delete(l)
  }
}
export const useDuetChatsState = () => useSyncExternalStore(subscribeChats, () => chats)

// Loads are numbered, so an older one never lands on top of a newer one, and `person` changes when
// someone else signs in, so nothing loaded for the last person shows for the next.
let person = 0
// The decisions you told your Bobbin whose project you just picked, until they're logged.
let picking: string[] = []
let started = 0
let landed = 0
let startedAt = 0

// `then`: what else to change in the same step, like dropping a message that's now saved.
async function loadChats(then?: () => Partial<DuetChatsState>): Promise<void> {
  const n = ++started
  const who = person
  startedAt = Date.now()
  if (!chats.rows) setChats({ status: 'loading', error: undefined })
  try {
    const rows = await loadDuetRows()
    if (who !== person) return
    if (n > landed) {
      landed = n
      setChats({ status: 'ready', rows, error: undefined, ...then?.() })
    } else if (then) setChats(then())
  } catch (e) {
    if (who !== person) return
    setChats({ ...(!chats.rows && { status: 'error' as const, error: errorText(e) }), ...then?.() })
  }
}

export const loadDuetChats = () => loadChats()
// Opening the Duet tab picks up chats from your other devices, unless it just loaded.
export const refreshDuetChats = () => {
  if (Date.now() - startedAt > 5000) void loadChats()
}
export function resetDuetChats() {
  person += 1
  chats = NO_CHATS
  picking = []
  shaped = null
  chatListeners.forEach((l) => l())
}

const group = <T, K extends keyof T>(rows: T[], key: K) => {
  const out = new Map<T[K], T[]>()
  for (const r of rows) out.set(r[key], [...(out.get(r[key]) ?? []), r])
  return out
}

// Latest first, by what was said last. A chat you just wrote in moves to the top at once, and one
// you rename stays where it is. What loaded is your chats in every workspace you're in; these are
// the ones in `workspace`.
function shape(s: DuetChatsState, workspace: string): DuetChat[] {
  if (!s.rows) return []
  const messagesOf = group(s.rows.messages, 'chat_id')
  const refsOf = group(s.rows.refs, 'message_id')
  const logOf = new Map(s.rows.logs.map((l) => [l.message_id, l]))
  const changesOf = group(s.rows.changes, 'message_id')
  return s.rows.chats
    .filter((c) => c.workspace_id === workspace && !s.gone.includes(c.id))
    .map((c) => {
      const saved: DuetMsg[] = (messagesOf.get(c.id) ?? []).map((m) => ({
        id: m.id,
        who: m.role === 'member' ? 'me' : 'ai',
        text: m.body,
        at: m.created_at,
        refs: refsOf.get(m.id)?.flatMap((r) => (r.decision_id ? [r.decision_id] : [])),
        docs: refsOf
          .get(m.id)
          ?.flatMap((r) =>
            r.artifact_id ? [{ id: r.artifact_id, version: r.version ?? undefined }] : []
          ),
        sure: m.sure ?? undefined,
        caught: m.caught ? { project: m.caught_project_id ?? undefined } : undefined,
        log: toldOf(logOf.get(m.id)),
        changes: changesOf.get(m.id)?.map(changeOf)
      }))
      const sending = s.sending[c.id] ?? []
      return {
        id: c.id,
        title: s.titles[c.id] ?? c.title ?? undefined,
        msgs: [...saved, ...sending],
        at: sending.at(-1)?.at ?? saved.at(-1)?.at ?? c.updated_at
      }
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

const HOWS = ['add_after', 'replace', 'add_at_end', 'add_rows'] as const
const STATES = ['proposed', 'made', 'dismissed', 'failed'] as const
const changeOf = (c: DuetRows['changes'][number]): DriveChange => ({
  id: c.id,
  artifact: c.artifact_id,
  project: c.project_id,
  how: HOWS.find((h) => h === c.how) ?? 'add_at_end',
  passage: c.passage ?? undefined,
  body: c.body ?? undefined,
  rows: Array.isArray(c.rows)
    ? c.rows.map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? '')) : []))
    : undefined,
  sheet: c.sheet ?? undefined,
  summary: c.summary,
  state: STATES.find((x) => x === c.state) ?? 'failed',
  problem: c.problem ?? undefined
})

const toldOf = (l: DuetRows['logs'][number] | undefined): DuetLog | undefined =>
  l && {
    id: l.id,
    title: l.title,
    decided: l.decided,
    decision: l.decision_id ?? undefined,
    logged: !!l.logged_at
  }

// The list keeps its identity until the chats change or another workspace shows, so screens can
// compare it.
let shaped: { from: DuetChatsState; workspace: string; list: DuetChat[] } | null = null
const chatsOf = (s: DuetChatsState): DuetChat[] => {
  const from = shaped?.from
  const workspace = WORKSPACE.id
  if (
    !shaped ||
    shaped.workspace !== workspace ||
    from?.rows !== s.rows ||
    from?.sending !== s.sending ||
    from?.titles !== s.titles ||
    from?.gone !== s.gone
  )
    shaped = { from: s, workspace, list: shape(s, workspace) }
  return shaped.list
}
export function useDuetChats(): DuetChat[] {
  useDataVersion()
  return chatsOf(useDuetChatsState())
}
// The other workspace of yours a chat with your Duet is about, when it isn't the one showing. A
// link to it opens that workspace, like a link to a project there.
export const duetChatElsewhere = (id?: string): string | undefined => {
  const at = chats.rows?.chats.find((c) => c.id === id)?.workspace_id
  return at && at !== WORKSPACE.id && WORKSPACES.some((w) => w.id === at) ? at : undefined
}
// The chat on #/duet that isn't saved yet: what you just asked, until it has its own link.
const NONE: DuetMsg[] = []
export const useNewDuetChat = (): DuetMsg[] => useDuetChatsState().sending[NEW] ?? NONE

// The chat the rail's Duet tab opens: the one open last, else a new chat.
export const lastDuetChat = () =>
  chatsOf(chats).some((c) => c.id === chats.last) ? chats.last : undefined
export const setLastDuetChat = (id: string | undefined) => {
  if (chats.last !== id) setChats({ last: id })
}

const hashNow = () => window.location.hash.replace(/\/+$/, '')
const withoutKey = <T>(all: Record<string, T>, key: string) => {
  const next = { ...all }
  delete next[key]
  return next
}
const sendingWithout = (key: string, ids: string[]) => {
  const rest = (chats.sending[key] ?? []).filter((m) => !ids.includes(m.id))
  return rest.length ? { ...chats.sending, [key]: rest } : withoutKey(chats.sending, key)
}

// Words handed to a chat's box, which takes them once. A question asked from somewhere else (Ask
// Duet on a decision) that got no answer goes back to the box of the chat it was asked in, so
// asking again is one tap.
let givenBack: { key: string; words: string } | null = null
const giveBack = (key: string, words: string) => {
  givenBack = { key, words }
  chatListeners.forEach((l) => l())
}
export const takeGivenBack = () => {
  if (!givenBack) return
  givenBack = null
  chatListeners.forEach((l) => l())
}
export const useGivenBack = (chatId?: string): string | undefined =>
  useSyncExternalStore(subscribeChats, () =>
    givenBack?.key === (chatId ?? NEW) ? givenBack.words : undefined
  )

// What's typed in a chat's box and not sent yet. A new chat moves to a page of its own once its
// first answer is saved, and what you typed while you waited goes there with it.
let draft: { key: string; words: string } | null = null
export const keepDraft = (chatId: string | undefined, words: string) => {
  const key = chatId ?? NEW
  if (words) draft = { key, words }
  else if (draft?.key === key) draft = null
}

let seq = 0
// One at a time, in the order asked.
let line: Promise<unknown> = Promise.resolve()

// How often the words of an answer on its way are drawn again.
const DRAW_MS = 40
// After an answer broke off on its way here: how long to wait before each look for it. Your Duet
// keeps writing after the page lets go, so the answer is often saved a few seconds later.
const LOOK_AGAIN_MS = [1500, 4000, 8000]

// You ask your Duet. Your message shows at once with your Duet thinking, then its answer arrives
// as it's written. `chatId`: the chat it's said in; none starts a new chat, on #/duet, in the
// workspace that was showing when you asked.
// `local`: what the app says back by itself. Without it your Duet answers, and the question and
// the answer are saved together, so a question with no answer is never left in a chat.
// `show`: open that chat first (Ask Duet on a decision). `about`: where it was asked from.
// Resolves to whether your question saved, so a box can give the words back when it didn't.
export function askDuet(
  chatId: string | undefined,
  question: string,
  local?: DuetAnswer,
  { show, about }: { show?: boolean; about?: AskedFrom } = {}
): Promise<boolean> {
  const words = question.trim()
  if (!words) return Promise.resolve(false)
  const workspace = WORKSPACE.id
  const run = line.then(async () => {
    const key = chatId ?? NEW
    if (show) navigate(chatId ? `/duet/${chatId}` : '/duet')
    const at = new Date().toISOString()
    // What was already said, so a question that saves after all is told apart from an older one.
    const before = new Set(chats.rows?.messages.map((m) => m.id))
    const mine: DuetMsg = { id: `asking-${++seq}`, who: 'me', text: words, at }
    const wait: DuetMsg = { id: `thinking-${seq}`, who: 'ai', text: '', at, thinking: true }
    setChats({ sending: { ...chats.sending, [key]: [...(chats.sending[key] ?? []), mine, wait] } })
    // The answer on its way: its words so far, or the doc your Duet is reading.
    const redraw = (change: (m: DuetMsg) => DuetMsg) =>
      setChats({
        sending: {
          ...chats.sending,
          [key]: (chats.sending[key] ?? []).map((m) => (m.id === wait.id ? change(m) : m))
        }
      })
    let id = chatId
    let said = false
    // The decision it logged, when you told your Bobbin one.
    let logged: string | null = null
    try {
      if (local) {
        id ??= await startDuetChat(workspace)
        await addDuetMessage({ chatId: id, role: 'member', body: words })
        said = true
        await addDuetMessage({
          chatId: id,
          role: 'duet',
          body: local.text,
          caught: !!local.caught,
          caughtProjectId: local.caught?.project,
          decisions: local.refs
        })
      } else {
        let fresh = ''
        let drawing = 0
        const draw = () => {
          drawing = 0
          const more = fresh
          fresh = ''
          if (more)
            redraw((m) => ({ ...m, text: m.text + more, reading: undefined, changing: undefined }))
        }
        try {
          const answer = await askDuetQuestion(
            { workspaceId: workspace, question: words, chatId, about },
            (news) => {
              if (news.type === 'text') {
                fresh += news.text
                drawing ||= window.setTimeout(draw, DRAW_MS)
                return
              }
              // What it wrote before opening a doc, or suggesting a change to a file, isn't the answer.
              window.clearTimeout(drawing)
              drawing = 0
              fresh = ''
              if (news.type === 'changing')
                redraw((m) => ({
                  ...m,
                  text: '',
                  reading: undefined,
                  changing: news.doc ?? 'a file'
                }))
              else
                redraw((m) => ({
                  ...m,
                  text: '',
                  reading: news.doc ?? 'a doc',
                  changing: undefined
                }))
            }
          )
          window.clearTimeout(drawing)
          // It logged what you told it: its slip shows once the decision has loaded, so it keeps
          // thinking until then.
          if (answer.logged) logged = answer.logged.decisionId
          else redraw((m) => ({ ...m, text: answer.text, reading: undefined, changing: undefined }))
          id = answer.chatId ?? id
          said = true
        } catch (e) {
          window.clearTimeout(drawing)
          if (errorCode(e) !== 'dropped') throw e
          // It broke off on its way here. It may still be saved, so look before saying it failed.
          // Half an answer says nothing, so your Duet is back to thinking meanwhile.
          redraw((m) => ({ ...m, text: '', reading: undefined, changing: undefined }))
          id = await savedAnyway(workspace, chatId, words, before)
          if (!id) throw e
          said = true
        }
      }
    } catch (e) {
      toast.error(errorText(e))
      // The owner turned AI off, or the credits ran out, since this loaded: the page shows that now.
      if (errorCode(e) === 'ai_off' || errorCode(e) === 'no_credits')
        void loadWorkspace().catch(() => undefined)
      // Asked from somewhere else, so no box holds the words: the chat's box gets them.
      else if (show && !said) giveBack(key, words)
    }
    // An answer from Claude used some of the month's AI credits: the line under the box keeps up.
    if (said && !local) void refreshCredits().catch(() => undefined)
    if (logged) await loadWorkspace().catch(() => undefined)
    const done = () => ({ sending: sendingWithout(key, [mine.id, wait.id]) })
    // A new chat that saved gets its own link. It takes this page's place while you're still on it,
    // so Back leaves the Duet, and what you asked stays in view until that page shows.
    if (!chatId && said && id && hashNow() === '#/duet') {
      await loadChats()
      if (draft?.key === NEW) giveBack(id, draft.words)
      window.addEventListener('hashchange', () => setChats(done()), { once: true })
      window.location.replace(`#/duet/${id}`)
    } else await loadChats(done)
    return said
  })
  line = run.catch(() => undefined)
  return run
}

// Which project a decision you told your Bobbin is for, when it couldn't tell: it logs it there in
// your name, and its slip shows once the decision has loaded.
export async function pickToldProject(log: DuetLog, project: string): Promise<boolean> {
  if (picking.includes(log.id)) return false
  const who = person
  picking = [...picking, log.id]
  chatListeners.forEach((l) => l())
  try {
    await logTold(log, project)
    await loadWorkspace().catch(() => undefined)
    return true
  } catch (e) {
    toast.error(errorText(e))
    return false
  } finally {
    // Logged or not (it may have been logged from another device), the slip shows what's saved.
    if (who === person) await loadChats()
    picking = picking.filter((p) => p !== log.id)
    chatListeners.forEach((l) => l())
  }
}
export const usePickingProject = (log: string): boolean =>
  useSyncExternalStore(subscribeChats, () => picking.includes(log))

// The chat a question was saved in after all, when its answer broke off on the way here. `before`
// is what was said before it was asked.
async function savedAnyway(
  workspace: string,
  chatId: string | undefined,
  words: string,
  before: Set<string>
): Promise<string | undefined> {
  for (const wait of LOOK_AGAIN_MS) {
    await new Promise((later) => window.setTimeout(later, wait))
    await loadChats()
    const mine = new Set(
      (chats.rows?.chats ?? [])
        .filter((c) => (chatId ? c.id === chatId : c.workspace_id === workspace))
        .map((c) => c.id)
    )
    const found = chats.rows?.messages.find(
      (m) => m.role === 'member' && mine.has(m.chat_id) && m.body === words && !before.has(m.id)
    )
    if (found) return found.chat_id
  }
  return undefined
}

// Open in Duet, on While you were away: a chat that opens on the same list, for one project or all
// of them. It opens the one you already have for it, so the list doesn't fill up with copies.
export async function openCaught(projectId?: string): Promise<void> {
  const workspace = WORKSPACE.id
  if (chats.status !== 'ready') await loadChats()
  const have = chatsOf(chats).find(
    (c) => c.msgs.length === 1 && c.msgs[0].caught && c.msgs[0].caught.project === projectId
  )
  if (have) return navigate(`/duet/${have.id}`)
  try {
    const id = await startDuetChat(workspace)
    const name = projectId ? projectName(projectId).replace(/\s*\(.*\)$/, '') : ''
    await addDuetMessage({
      chatId: id,
      role: 'duet',
      body: `Here’s what happened${name ? ` in ${name}` : ''} while you were away.`,
      caught: true,
      caughtProjectId: projectId
    })
    await loadChats()
    navigate(`/duet/${id}`)
  } catch (e) {
    toast.error(errorText(e))
  }
}

// A chat's new name, in place of its first question. It shows at once and saves; the saved one takes
// over once no other rename of it is on its way.
const renaming: Record<string, number> = {}
export function renameDuetChat(chat: DuetChat, title: string) {
  const next = title.trim()
  if (!next || next === titleOf(chat)) return
  const who = person
  setChats({ titles: { ...chats.titles, [chat.id]: next } })
  renaming[chat.id] = (renaming[chat.id] ?? 0) + 1
  void saveDuetChatTitle(chat.id, next)
    .catch((e) => toast.error(errorText(e)))
    .then(() => {
      renaming[chat.id] -= 1
      if (who !== person) return
      return loadChats(() =>
        renaming[chat.id] ? {} : { titles: withoutKey(chats.titles, chat.id) }
      )
    })
}

// Deletes a chat with your Duet, with everything said in it. It's hidden now and deleted for real
// once Undo's time has passed; it stays hidden until a load shows it's gone. If you had it open, the
// tab goes to a new chat, and Undo brings you back. Undo leaves with its time, so it's never offered
// for a chat that's already deleted.
export function deleteDuetChat(chat: DuetChat) {
  const who = person
  const back = () => ({ gone: chats.gone.filter((g) => g !== chat.id) })
  const open = hashNow() === `#/duet/${chat.id}`
  setChats({ gone: [...chats.gone, chat.id] })
  if (open) window.location.replace('#/duet')
  // Undone, or its time has passed.
  let settled = false
  const later = window.setTimeout(() => {
    toast.dismiss(shown)
    if (who !== person || settled) return
    settled = true
    void deleteDuetChatRow(chat.id).then(
      async () => {
        await loadChats()
        if (who === person && !chats.rows?.chats.some((c) => c.id === chat.id)) setChats(back())
      },
      (e) => {
        toast.error(errorText(e))
        if (who === person) setChats(back())
      }
    )
  }, UNDO_MS)
  const shown = toast('Chat deleted', {
    action: {
      label: 'Undo',
      onClick: () => {
        if (who !== person || settled) return
        settled = true
        window.clearTimeout(later)
        setChats(back())
        if (open) navigate(`/duet/${chat.id}`)
      }
    },
    duration: UNDO_MS
  })
}
