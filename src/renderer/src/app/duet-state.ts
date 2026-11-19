import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  addDuetMessage,
  deleteDuetChat as deleteDuetChatRow,
  errorText,
  loadDuetRows,
  renameDuetChat as saveDuetChatTitle,
  startDuetChat,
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
  projectName,
  useDataVersion
} from '@/lib/workspace'
import { useStore } from '@/lib/store'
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
// once you answered it, or once you confirmed the decision that answers it. A question from
// someone who left its project stops waiting on you, since the answer can't go to them anymore.
export function useDuetActivity(projectId?: string): { asked: DuetLine[]; handled: Handled[] } {
  useDataVersion()
  const { confirmed } = useStore()
  const asked: DuetLine[] = []
  const handled: Handled[] = []
  for (const l of duetOf(ME.id)) {
    if (projectId && l.project !== projectId) continue
    if (l.kind === 'answered')
      handled.push({ ...l, text: `told ${first(l.who)} ${l.text}`, sure: sureOf(l) })
    else if (l.kind === 'precedent') handled.push({ ...l, text: `took ${l.text}`, sure: sureOf(l) })
    else if (l.answer)
      handled.push({ ...l, text: `told ${first(l.who)}: ${l.answer}`, byYou: true })
    // You confirmed the decision that answers it, so your Duet passed it on word for word.
    else if (
      l.decision &&
      (confirmed[l.decision] || ['conf', 'chg'].includes(decisionById(l.decision)?.status ?? ''))
    )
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

// How your Duet treats a teammate's question (your settings): answer from your confirmed decisions,
// draft a reply for you to send, or pass every question straight to you.
export type Level = 'answer' | 'draft' | 'off'
export const levelNow = (): Level => SETTINGS?.duet_level ?? 'answer'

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
// Until the Duet's AI is built the app writes the Duet's side too
// (components/app/conversation.ts), so asking saves your question and the answer to it.
// A chat can be renamed and deleted. Deleting waits a few seconds, so Undo can take it back.

export type DuetMsg = {
  id: string
  who: 'me' | 'ai'
  text: string
  at: string
  // The decisions an answer cites.
  refs?: string[]
  // The answer shows While you were away, for one project or all of them.
  caught?: { project?: string }
  // Your Duet's answer, still on its way.
  thinking?: boolean
}

// What your Duet says back.
export type DuetAnswer = Pick<DuetMsg, 'text' | 'refs' | 'caught'>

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
  return s.rows.chats
    .filter((c) => c.workspace_id === workspace && !s.gone.includes(c.id))
    .map((c) => {
      const saved: DuetMsg[] = (messagesOf.get(c.id) ?? []).map((m) => ({
        id: m.id,
        who: m.role === 'member' ? 'me' : 'ai',
        text: m.body,
        at: m.created_at,
        refs: refsOf.get(m.id)?.flatMap((r) => (r.decision_id ? [r.decision_id] : [])),
        caught: m.caught ? { project: m.caught_project_id ?? undefined } : undefined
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

let seq = 0
// One at a time, in the order asked.
let line: Promise<unknown> = Promise.resolve()

// You ask your Duet. Your message shows at once with your Duet thinking, then both save: your
// question and `answer`. `chatId`: the chat it's said in; none starts a new chat, on #/duet, in
// the workspace that was showing when you asked.
// `show`: open that chat first (Ask Duet on a decision).
// Resolves to whether your question saved, so a box can give the words back when it didn't.
export function askDuet(
  chatId: string | undefined,
  question: string,
  answer: DuetAnswer,
  show?: boolean
): Promise<boolean> {
  const words = question.trim()
  if (!words) return Promise.resolve(false)
  const workspace = WORKSPACE.id
  const run = line.then(async () => {
    const key = chatId ?? NEW
    if (show) navigate(chatId ? `/duet/${chatId}` : '/duet')
    const at = new Date().toISOString()
    const mine: DuetMsg = { id: `asking-${++seq}`, who: 'me', text: words, at }
    const wait: DuetMsg = { id: `thinking-${seq}`, who: 'ai', text: '', at, thinking: true }
    setChats({ sending: { ...chats.sending, [key]: [...(chats.sending[key] ?? []), mine, wait] } })
    let id = chatId
    let said = false
    try {
      id ??= await startDuetChat(workspace)
      await addDuetMessage({ chatId: id, role: 'member', body: words })
      said = true
      await addDuetMessage({
        chatId: id,
        role: 'duet',
        body: answer.text,
        caught: !!answer.caught,
        caughtProjectId: answer.caught?.project,
        decisions: answer.refs
      })
    } catch (e) {
      toast.error(errorText(e))
    }
    const done = () => ({ sending: sendingWithout(key, [mine.id, wait.id]) })
    // A new chat that saved gets its own link. It takes this page's place while you're still on it,
    // so Back leaves the Duet, and what you asked stays in view until that page shows.
    if (!chatId && said && id && hashNow() === '#/duet') {
      await loadChats()
      window.addEventListener('hashchange', () => setChats(done()), { once: true })
      window.location.replace(`#/duet/${id}`)
    } else await loadChats(done)
    return said
  })
  line = run.catch(() => undefined)
  return run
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
