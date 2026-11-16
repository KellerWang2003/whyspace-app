import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  answerDuetQuestion,
  errorText,
  loadChatRows,
  markChatRead,
  sendChatMessage,
  setChatThread,
  startChat,
  type ChatRows
} from '@/lib/data'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import {
  CLASHES,
  ME,
  MY_PROJECTS,
  PEOPLE,
  THREADS,
  decisionById,
  getDataVersion,
  loadWorkspace,
  useDataVersion,
  type Decision,
  type DuetLine,
  type Sure
} from '@/lib/workspace'
import { first, openReply, useDuetActivity } from './duet-state'
import { threadsNow } from './threads'

// Chats: Whyspace's own chat, a tab of its own in the rail. Chat belongs to people, not projects:
// DMs, plus groups anyone makes and links to the threads they talk about. Your Duet has its own tab,
// outside Chats. Each chat is one flat conversation with quote replies.
// A teammate's question to your Duet is their message in a chat with you, the same question Today
// shows. A clash of yours opens as your Duet's message in your DM with the other owner. Decisions
// said in a group are caught as guesses for whoever said them, and a Duet answers for its person
// from their confirmed decisions.
// Chats are saved (lib/data.ts) and load beside the workspace. A message you send saves at once;
// one a teammate sends shows the next time the app loads, which coming back to the window does.

export type ChatMsg = {
  id: string
  who: string
  // Said by `who`'s Duet.
  duet?: boolean
  text: string
  // When it was said.
  at: string
  // A quote reply: the message it quotes, in the same chat.
  quote?: string
  // Decisions shown under the message.
  cards?: string[]
  // A Duet's answer: the decision it answered from.
  from?: string
  // A guess caught from this message.
  caught?: string
  // The question to a Duet this message asks (a DuetLine id). One to yours waits until you answer it.
  ask?: string
  // Your Duet's opening of the conversation about a clash (the clash's id).
  clash?: string
  // A note only you see.
  only?: boolean
  // A Duet's reply to a question in the same chat. It folds under the question (app/duet-reply.tsx).
  replyTo?: string
  // How sure the Duet was of a reply.
  sure?: Sure
  // Yours, still saving.
  sending?: boolean
}

// A thread a chat talks about.
export type Link = { project: string; part: string }

export type Chat = {
  id: string
  kind: 'dm' | 'group'
  name: string
  // Everyone in it, you included.
  members: string[]
  links: Link[]
  msgs: ChatMsg[]
  // When you last read it.
  readAt?: string
  // Its latest message, or when it was made: the list's order.
  at: string
}

// What was loaded, and what changes here before it's saved: messages on their way, chats you just
// read, links you just changed, and the chat open last.
export type ChatsState = {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error?: string
  rows: ChatRows | null
  sending: Record<string, ChatMsg[]>
  read: Record<string, string>
  links: Record<string, Link[]>
  last?: string
}
const EMPTY: ChatsState = { status: 'idle', rows: null, sending: {}, read: {}, links: {} }
let state: ChatsState = EMPTY
const listeners = new Set<() => void>()
const set = (patch: Partial<ChatsState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
export const useChatsState = () => useSyncExternalStore(subscribe, () => state)

// ---- Loading --------------------------------------------------------------------

// Loads are numbered, so an older one never lands on top of a newer one, and `person` changes when
// someone else signs in, so nothing loaded for the last person shows for the next.
let person = 0
let started = 0
let landed = 0
let startedAt = 0

// `then`: what else to change in the same step, like dropping a message that's now saved.
async function load(then?: () => Partial<ChatsState>): Promise<void> {
  const n = ++started
  const who = person
  startedAt = Date.now()
  if (!state.rows) set({ status: 'loading', error: undefined })
  try {
    const rows = await loadChatRows()
    if (who !== person) return
    if (n > landed) {
      landed = n
      set({ status: 'ready', rows, error: undefined, ...then?.() })
    } else if (then) set(then())
  } catch (e) {
    if (who !== person) return
    set({ ...(!state.rows && { status: 'error' as const, error: errorText(e) }), ...then?.() })
  }
}

export const loadChats = () => load()
// Opening Chats picks up what teammates said, unless it just loaded.
export const refreshChats = () => {
  if (Date.now() - startedAt > 5000) void load()
}
export function resetChats() {
  person += 1
  state = EMPTY
  cache = null
  listeners.forEach((l) => l())
}

// ---- Shaping --------------------------------------------------------------------

const later = (a?: string | null, b?: string | null) =>
  !a ? (b ?? undefined) : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b

const byKey = <T, K extends keyof T>(rows: T[], key: K) => {
  const out = new Map<T[K], T[]>()
  for (const r of rows) out.set(r[key], [...(out.get(r[key]) ?? []), r])
  return out
}

function shape(s: ChatsState): Chat[] {
  const rows = s.rows
  if (!rows) return []
  // Threads of your projects. A link to a thread you can't see has no name here, and doesn't show.
  const projectOf = new Map<string, string>()
  for (const [project, threads] of Object.entries(THREADS))
    for (const t of threads) projectOf.set(t.id, project)
  const membersOf = byKey(rows.members, 'chat_id')
  const threadsOf = byKey(rows.threads, 'chat_id')
  const messagesOf = byKey(rows.messages, 'chat_id')
  const cardsOf = byKey(rows.cards, 'message_id')
  return rows.chats.map((c) => {
    const members = membersOf.get(c.id) ?? []
    const people = members
      .map((m) => m.profile_id)
      .sort((a, b) => (PEOPLE[a]?.name ?? '').localeCompare(PEOPLE[b]?.name ?? ''))
    const others = people.filter((p) => p !== ME.id)
    const saved: ChatMsg[] = (messagesOf.get(c.id) ?? []).map((m) => ({
      id: m.id,
      who: m.author_id,
      duet: m.by_duet || undefined,
      text: m.body,
      at: m.created_at,
      quote: m.quote_id ?? undefined,
      cards: cardsOf.get(m.id)?.map((x) => x.decision_id),
      from: m.answered_from_id ?? undefined,
      caught: m.caught_decision_id ?? undefined,
      ask: m.duet_action_id ?? undefined,
      clash: m.clash_id ?? undefined,
      only: m.only_for_author || undefined,
      replyTo: m.reply_to_id ?? undefined,
      sure: m.sure ?? undefined
    }))
    const msgs = [...saved, ...(s.sending[c.id] ?? [])]
    return {
      id: c.id,
      kind: c.kind,
      name:
        c.kind === 'dm'
          ? (PEOPLE[others[0]]?.name ?? 'Someone')
          : (c.name ?? others.map(first).join(', ')),
      members: people,
      links:
        s.links[c.id] ??
        (threadsOf.get(c.id) ?? []).flatMap((t) => {
          const project = projectOf.get(t.thread_id)
          return project ? [{ project, part: t.thread_id }] : []
        }),
      msgs,
      readAt: later(members.find((m) => m.profile_id === ME.id)?.last_read_at, s.read[c.id]),
      at: msgs[msgs.length - 1]?.at ?? c.created_at
    }
  })
}

// The list keeps its identity until the chats or the workspace change, so screens can compare it.
let cache: { state: ChatsState; version: number; chats: Chat[] } | null = null
const chatsOf = (s: ChatsState): Chat[] => {
  const version = getDataVersion()
  if (
    !cache ||
    cache.version !== version ||
    cache.state.rows !== s.rows ||
    cache.state.sending !== s.sending ||
    cache.state.read !== s.read ||
    cache.state.links !== s.links
  )
    cache = { state: s, version, chats: shape(s) }
  return cache.chats
}

export function useChats(): Chat[] {
  useDataVersion()
  return chatsOf(useChatsState())
}
export const chatById = (id?: string) => chatsOf(state).find((c) => c.id === id)
export const activityOf = (chat: Chat) => Date.parse(chat.at)

// The chat the rail opens: the one open last, else the latest.
export const lastChat = () => {
  const chats = chatsOf(state)
  if (chats.some((c) => c.id === state.last)) return state.last
  return [...chats].sort((a, b) => activityOf(b) - activityOf(a))[0]?.id
}
export const setLastChat = (id: string) => {
  if (state.last !== id) set({ last: id })
}

// The chat a teammate's question was asked in. One asked somewhere else (Slack) has no chat here.
export const chatOfLine = (l: Pick<DuetLine, 'id'>): string | undefined =>
  chatsOf(state).find((c) => c.msgs.some((m) => m.ask === l.id))?.id
// Your DM with someone, if you have one.
const dmWith = (who: string) =>
  chatsOf(state).find((c) => c.kind === 'dm' && c.members.includes(who))?.id

// ---- What waits on you ------------------------------------------------------------

// Clashes of yours that still wait on you: the conversations your Duet opened, by clash id. One you
// kept, with your reason, has your answer.
function useOpenClashes(): Set<string> {
  useDataVersion()
  const { clashes } = useStore()
  return new Set(
    CLASHES.filter(
      (c) =>
        c.open && !c.answer && !clashes[c.decision] && decisionById(c.decision)?.owner === ME.id
    ).map((c) => c.id)
  )
}

// The messages in a chat still waiting on you: teammates' questions your Duet held, and the
// conversations it opened about a clash of yours.
export function usePending(msgs: ChatMsg[]): ChatMsg[] {
  const { asked } = useDuetActivity()
  const open = useOpenClashes()
  const waiting = new Set(asked.map((l) => l.id))
  return msgs.filter((m) => (m.ask && waiting.has(m.ask)) || (m.clash && open.has(m.clash)))
}

// One count per chat: what waits on you there, plus what teammates said since you last read it.
export function useUnread(): Record<string, number> {
  const chats = useChats()
  const { asked } = useDuetActivity()
  const open = useOpenClashes()
  const waiting = new Set(asked.map((l) => l.id))
  const counts: Record<string, number> = {}
  for (const c of chats) {
    const read = c.readAt ? Date.parse(c.readAt) : 0
    const n = c.msgs.filter(
      (m) =>
        (m.ask && waiting.has(m.ask)) ||
        (m.clash && open.has(m.clash)) ||
        (m.who !== ME.id && Date.parse(m.at) > read)
    ).length
    if (n) counts[c.id] = n
  }
  return counts
}

// You've seen a chat up to now. It's saved, so the chat stays read on your next visit.
export function markRead(chat: Chat) {
  const read = chat.readAt ? Date.parse(chat.readAt) : 0
  const newest = Math.max(
    0,
    ...chat.msgs.filter((m) => m.who !== ME.id).map((m) => Date.parse(m.at))
  )
  if (newest <= read) return
  // Up to the newest message even when this computer's clock runs behind.
  const at = new Date(Math.max(Date.now(), newest)).toISOString()
  set({ read: { ...state.read, [chat.id]: at } })
  void markChatRead(chat.id, ME.id, at).catch(() => undefined)
}

// ---- Writing ----------------------------------------------------------------------

const withoutKey = <T>(all: Record<string, T>, key: string) => {
  const next = { ...all }
  delete next[key]
  return next
}

let seq = 0

// You write in a chat. The message shows at once and saves; if saving fails, a toast says why and
// it comes back off. `ask`: the teammate's question it quotes, which this answers, so Today and the
// reply window see the answer too.
export async function sendChat(
  chat: Chat,
  text: string,
  quoteId?: string,
  ask?: string
): Promise<boolean> {
  const words = text.trim()
  if (!words) return false
  const mine: ChatMsg = {
    id: `sending-${++seq}`,
    who: ME.id,
    text: words,
    at: new Date().toISOString(),
    quote: quoteId,
    sending: true
  }
  set({ sending: { ...state.sending, [chat.id]: [...(state.sending[chat.id] ?? []), mine] } })
  let ok = true
  try {
    await sendChatMessage({ chatId: chat.id, body: words, quoteId })
  } catch (e) {
    ok = false
    toast.error(errorText(e))
  }
  // The message is in the chat either way; a question that couldn't be marked answered keeps waiting.
  if (ok && ask) await answerDuetQuestion(ask, words).catch((e) => toast.error(errorText(e)))
  const sent = () => {
    const rest = (state.sending[chat.id] ?? []).filter((m) => m.id !== mine.id)
    return {
      sending: rest.length
        ? { ...state.sending, [chat.id]: rest }
        : withoutKey(state.sending, chat.id)
    }
  }
  // An answered question also leaves Today, which the workspace knows.
  await Promise.all([load(sent), ask ? loadWorkspace().catch(() => undefined) : undefined])
  return ok
}

// A new chat: one person and no name is your DM with them (the one you have, if any); anything else
// is a group. Resolves to the chat's id, or nothing when it couldn't be made.
export async function makeChat(
  people: string[],
  name = '',
  links: Link[] = []
): Promise<string | undefined> {
  const others = [...new Set(people)].filter((p) => p !== ME.id)
  if (!others.length) return undefined
  if (state.status !== 'ready') await load()
  const have = others.length === 1 && !name.trim() && !links.length && dmWith(others[0])
  if (have) return have
  try {
    const id = await startChat(
      others,
      name,
      links.map((l) => l.part)
    )
    await load()
    return id
  } catch (e) {
    toast.error(errorText(e))
    return undefined
  }
}

// Where Reply and Talk with go: the chat the conversation lives in, else your DM with them.
// `item`: what opens beside the chat, like the decision you're talking about.
export async function chatFor(chatId: string | undefined, who: string, item?: string) {
  const id = chatId && chatById(chatId) ? chatId : await makeChat([who])
  if (id) navigate(`/chats/${id}${item ? `/${item}` : ''}`)
}

// Where you answer a teammate's question: the chat it was asked in. One asked somewhere else has no
// chat here, so the reply window takes your answer.
export async function replyTo(l: Pick<DuetLine, 'id'>) {
  if (state.status !== 'ready') await load()
  const chat = chatOfLine(l)
  if (chat) navigate(`/chats/${chat}`)
  else openReply(l.id)
}

// Talk a clash of yours over with the other owner: your DM with them, where your Duet brings you both
// in with the two decisions. Until the Duet runs on its own, the app writes that opening for it.
export async function talkOver(mine: Decision, theirs: Decision) {
  const clash = CLASHES.find((c) => c.open && c.decision === mine.id)
  if (state.status !== 'ready') await load()
  const opened = clash && chatsOf(state).find((c) => c.msgs.some((m) => m.clash === clash.id))?.id
  if (opened) return navigate(`/chats/${opened}`)
  const id = await makeChat([theirs.owner])
  if (!id) return
  if (clash) {
    try {
      await sendChatMessage({
        chatId: id,
        body: `${first(mine.owner)}’s decision clashes with ${first(theirs.owner)}’s, so I brought you both in.`,
        byDuet: true,
        clashId: clash.id,
        cards: [mine.id, theirs.id]
      })
      await load()
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  navigate(`/chats/${id}`)
}

// Links a chat to a thread it talks about, or takes the link away. It shows at once and saves.
const linking: Record<string, number> = {}
export function setLink(chat: Chat, link: Link, on: boolean) {
  const rest = chat.links.filter((l) => !(l.project === link.project && l.part === link.part))
  set({ links: { ...state.links, [chat.id]: on ? [...rest, link] : rest } })
  linking[chat.id] = (linking[chat.id] ?? 0) + 1
  void setChatThread(chat.id, link.part, on)
    .catch((e) => toast.error(errorText(e)))
    .then(() => {
      linking[chat.id] -= 1
      // The saved links take over once nothing else is on its way.
      return load(() => (linking[chat.id] ? {} : { links: withoutKey(state.links, chat.id) }))
    })
}

// The threads a chat can link to: every thread of your projects.
export const linkOptions = (): (Link & { name: string })[] =>
  MY_PROJECTS.flatMap((p) =>
    threadsNow(p.id).map((t) => ({ project: p.id, part: t.part, name: t.name }))
  )

// Duet replies fold under the questions they answer: `shown` is the chat without them, `replyOf`
// finds a question's reply (the latest, when a Duet first passed it on and answered later).
export function foldReplies(msgs: ChatMsg[]) {
  const ids = new Set(msgs.map((m) => m.id))
  const replies = new Map<string, ChatMsg>()
  const folded = new Set<string>()
  for (const m of msgs)
    if (m.duet && m.replyTo && ids.has(m.replyTo)) {
      replies.set(m.replyTo, m)
      folded.add(m.id)
    }
  return {
    shown: msgs.filter((m) => !folded.has(m.id)),
    replyOf: (id: string) => replies.get(id)
  }
}
