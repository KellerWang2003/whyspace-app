import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { addDuetMessage, errorText, loadDuetRows, startDuetChat, type DuetRows } from '@/lib/data'
import { navigate } from '@/lib/router'
import { ME, PEOPLE, SETTINGS, decisionById, projectName, useDataVersion } from '@/lib/workspace'
import { useStore } from '@/lib/store'
import { duetOf, sureOf, type DuetLine, type Sure } from './duet'

export const first = (id: string) => PEOPLE[id]?.name.split(' ')[0] ?? id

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
// once you answered it, or once you confirmed the decision that answers it.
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
    else asked.push(l)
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
// them. Until the Duet's AI is built the app writes the Duet's side too
// (components/app/conversation.ts), so asking saves your question and the answer to it.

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

// What was loaded, the messages still saving (by chat, with NEW for a chat that has no id yet), and
// the chat open last.
const NEW = 'new'
export type DuetChatsState = {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error?: string
  rows: DuetRows | null
  sending: Record<string, DuetMsg[]>
  last?: string
}
const NO_CHATS: DuetChatsState = { status: 'idle', rows: null, sending: {} }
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

// Latest first. A chat you just wrote in moves to the top at once.
function shape(s: DuetChatsState): DuetChat[] {
  if (!s.rows) return []
  const messagesOf = group(s.rows.messages, 'chat_id')
  const refsOf = group(s.rows.refs, 'message_id')
  return s.rows.chats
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
        title: c.title ?? undefined,
        msgs: [...saved, ...sending],
        at: sending.at(-1)?.at ?? c.updated_at
      }
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

// The list keeps its identity until the chats change, so screens can compare it.
let shaped: { rows: DuetRows | null; sending: DuetChatsState['sending']; list: DuetChat[] } | null =
  null
const chatsOf = (s: DuetChatsState): DuetChat[] => {
  if (!shaped || shaped.rows !== s.rows || shaped.sending !== s.sending)
    shaped = { rows: s.rows, sending: s.sending, list: shape(s) }
  return shaped.list
}
export const useDuetChats = (): DuetChat[] => chatsOf(useDuetChatsState())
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
// question and `answer`. `chatId`: the chat it's said in; none starts a new chat, on #/duet.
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
      id ??= await startDuetChat()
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
  if (chats.status !== 'ready') await loadChats()
  const have = chatsOf(chats).find(
    (c) => c.msgs.length === 1 && c.msgs[0].caught && c.msgs[0].caught.project === projectId
  )
  if (have) return navigate(`/duet/${have.id}`)
  try {
    const id = await startDuetChat()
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
