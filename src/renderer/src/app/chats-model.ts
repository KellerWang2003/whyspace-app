import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  addChatMembers,
  answerDuetQuestion,
  answerLogAsk,
  askForReply,
  deleteChatMessage,
  editChatMessage,
  errorText,
  leaveChat as leaveChatRow,
  listenToChatRows,
  loadChatRows,
  logDecisionAsk,
  logFromChat,
  markChatRead,
  renameChat as saveChatName,
  sendChatMessage,
  setChatThread,
  startChat,
  talkAboutClash,
  type ChatNews,
  type ChatRows,
  type LogAsk
} from '@/lib/data'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import {
  CLASHES,
  ME,
  MEMBERS,
  MY_PROJECTS,
  PEOPLE,
  THREADS,
  WORKSPACE,
  WORKSPACES,
  decisionById,
  getDataVersion,
  loadWorkspace,
  useDataVersion,
  type Decision,
  type DuetLine,
  type Sure
} from '@/lib/workspace'
import { asksToLog, first, openReply, useDuetActivity } from './duet-state'
import { threadsNow } from './threads'
import { UNDO_MS } from './work'

// Chats: Whyspace's own chat, a tab of its own in the rail. Chat belongs to people, not projects:
// DMs, plus groups anyone makes and links to the threads they talk about. You chat with anyone you
// can see in the workspace, whatever projects they're in. Your Duet has its own tab, outside Chats.
// Each chat is one flat conversation with quote replies.
// A teammate's question to your Duet is their message in a chat with you, the same question Today
// shows. A clash of yours opens as your Duet's message in your DM with the other owner. Decisions
// said in a group are caught as decided for whoever said them, and a Duet answers for its person
// from their decisions.
// Chats are saved (lib/data.ts) and load beside the workspace. A chat is in one workspace, and the
// list shows the chats of the workspace that's showing. A message you send shows at once and
// saves; one a teammate sends arrives the moment it's saved (Live, below).
// What's yours you can change: a message's words, a group's name and who is in it. Deleting a
// message and leaving a group wait a few seconds, so Undo can take them back.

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
  // A decision caught from this message.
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
  // Its words were changed after it was sent.
  edited?: boolean
  // What your Bobbin asks you about this message of yours, only for you: whether to log the decision
  // it noticed in it, or which project the one you asked it to log goes in.
  logAsk?: AskToLog
  // What your Bobbin is doing with this message of yours since you asked it to log (@Bobbin), until
  // its card or its question shows.
  logging?: Logging
}

// What your Bobbin asks you about a message of yours (lib/data.ts, logFromChat).
export type AskToLog = {
  id: string
  // noticed: "Log this decision?" under a message that says you decided something. asked: you asked
  // it to log one, and it couldn't tell the project.
  mode: 'asked' | 'noticed'
  // Where it would log it. No project: it couldn't tell, so you pick one.
  project?: string
  part?: string
  title: string
  // Only when someone said why.
  why: string
  // False for an open question.
  decided: boolean
  // Others in the chat who decided it with you.
  deciders: string[]
}
// Logging: on its way. Failed: it couldn't, so you can try again. Nothing: nothing to log yet.
export type Logging = 'logging' | 'failed' | 'nothing'

// A thread a chat talks about.
export type Link = { project: string; part: string }

export type Chat = {
  id: string
  kind: 'dm' | 'group'
  name: string
  // Everyone in it, you included.
  members: string[]
  // Who started it.
  by?: string
  links: Link[]
  msgs: ChatMsg[]
  // When you last read it.
  readAt?: string
  // Its latest message, or when it was made: the list's order.
  at: string
}

// What was loaded, and what changes here before it's saved: messages on their way, chats you just
// read, links, names and words you just changed, what you're deleting or leaving (`gone`, by id,
// hidden while Undo can still take it back), the chat open last, and the one thing you opened a chat
// for (`openedFor`, see openChatFor).
export type ChatsState = {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error?: string
  rows: ChatRows | null
  sending: Record<string, ChatMsg[]>
  read: Record<string, string>
  links: Record<string, Link[]>
  names: Record<string, string>
  edits: Record<string, string>
  gone: string[]
  last?: string
  openedFor?: { chat: string; what: string }
  // What your Bobbin is doing with messages you asked it to log, by message id (logMessage).
  logs: Record<string, Logging>
  // What your Bobbin asked you that you're logging right now, by id (logAsk).
  logging: string[]
}
const EMPTY: ChatsState = {
  status: 'idle',
  rows: null,
  sending: {},
  read: {},
  links: {},
  names: {},
  edits: {},
  gone: [],
  logs: {},
  logging: []
}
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

// Why each thing in `gone` is still hidden: Infinity while it's being removed or Undo can still take
// it back, then the number of the last load that started before it was removed. A later load knows
// what's true, so it ends the hiding, and a group you left shows again when someone adds you back.
const hiddenUntil = new Map<string, number>()
function hiddenAfter(n: number): string[] {
  const still = state.gone.filter((id) => n <= (hiddenUntil.get(id) ?? 0))
  if (still.length === state.gone.length) return state.gone
  for (const id of state.gone) if (!still.includes(id)) hiddenUntil.delete(id)
  return still
}

// `then`: what else to change in the same step, like dropping a message that's now saved.
async function load(then?: () => Partial<ChatsState>): Promise<void> {
  const n = ++started
  const who = person
  startedAt = Date.now()
  if (!state.rows) set({ status: 'loading', error: undefined })
  try {
    const loaded = await loadChatRows()
    if (who !== person) return
    if (n > landed) {
      landed = n
      const rows = heardSince(n).reduce(withNews, loaded)
      set({ status: 'ready', rows, error: undefined, ...then?.(), gone: hiddenAfter(n) })
      meet(rows)
    } else if (then) set(then())
  } catch (e) {
    if (who !== person) return
    set({ ...(!state.rows && { status: 'error' as const, error: errorText(e) }), ...then?.() })
  }
}

// Someone a teammate just added to a chat of yours may be new to you. You see who the people in
// your chats are, so the workspace loads once more to bring their name and photo.
let asked = ''
function meet(rows: ChatRows) {
  const here = new Set(rows.chats.filter((c) => c.workspace_id === WORKSPACE.id).map((c) => c.id))
  const unknown = [
    ...new Set(rows.members.filter((m) => here.has(m.chat_id)).map((m) => m.profile_id))
  ]
    .filter((id) => !PEOPLE[id])
    .sort()
    .join()
  if (!unknown || unknown === asked) return
  asked = unknown
  void loadWorkspace().catch(() => undefined)
}

export const loadChats = () => load()
// Opening Chats loads again, unless it just did: in case live chat missed something, or is off.
export const refreshChats = () => {
  if (Date.now() - startedAt > 5000) void load()
}
export function resetChats() {
  person += 1
  state = EMPTY
  cache = null
  hiddenUntil.clear()
  heard = []
  if (catching) window.clearTimeout(catching.timer)
  catching = null
  listeners.forEach((l) => l())
}

// ---- Live -----------------------------------------------------------------------

// Live chat: while you're signed in, what's said in your chats arrives the moment it's saved
// (listenToChatRows in lib/data.ts). A new message shows from its row at once; the rare thing it
// needs that isn't in its row loads once more (catchUp). Coming back after the connection dropped
// loads what was said meanwhile. Returns a function that stops listening.
export function listenToChats(): () => void {
  const who = person
  return listenToChatRows(
    (news) => {
      if (who === person) hear(news)
    },
    () => {
      // The first time, the first load is still to come and will have everything.
      if (who === person && started) void load()
    },
    () => {
      if (import.meta.env.DEV)
        console.warn(
          'Live chat is off: Realtime isn’t on for chats. Run supabase/migrations/20261118010000_live_chat.sql.'
        )
    }
  )
}

// What was heard, and how many loads had started by then (`n`). A load that started later has it
// already, so it's dropped once one of those lands. Until then, each load that lands gets it again
// on top, since it may have read the database just before the change was saved.
// What your Bobbin asks you arrives with its answer (logMessage, noticeIn), and goes in the rows the
// same way.
type News = ChatNews | { kind: 'ask'; row: LogAsk }
let heard: { n: number; news: News }[] = []
function heardSince(n: number): News[] {
  heard = heard.filter((h) => h.n >= n)
  return heard.map((h) => h.news)
}

const same = <T extends object>(a: T, b: T) =>
  (Object.keys(b) as (keyof T)[]).every((k) => a[k] === b[k])

// The rows with one change in them. A message in a chat you don't have yet waits for the load
// that brings the chat and its people.
function withNews(rows: ChatRows, news: News): ChatRows {
  switch (news.kind) {
    case 'ask':
      return rows.asks.some((a) => a.id === news.row.id) ||
        !rows.chats.some((c) => c.id === news.row.chat_id)
        ? rows
        : { ...rows, asks: [...rows.asks, news.row] }
    case 'message': {
      const m = news.row
      const was = rows.messages.find((x) => x.id === m.id)
      if ((was && same(was, m)) || !rows.chats.some((c) => c.id === m.chat_id)) return rows
      // In the order they were said.
      const rest = was ? rows.messages.filter((x) => x !== was) : rows.messages
      const at = Date.parse(m.created_at)
      const i = rest.findIndex((x) => Date.parse(x.created_at) > at)
      return {
        ...rows,
        messages: i < 0 ? [...rest, m] : [...rest.slice(0, i), m, ...rest.slice(i)]
      }
    }
    case 'message gone':
      return rows.messages.some((x) => x.id === news.id)
        ? { ...rows, messages: rows.messages.filter((x) => x.id !== news.id) }
        : rows
    case 'chat': {
      const was = rows.chats.find((c) => c.id === news.row.id)
      return was && !same(was, news.row)
        ? { ...rows, chats: rows.chats.map((c) => (c === was ? news.row : c)) }
        : rows
    }
    case 'chat gone':
      return rows.chats.some((c) => c.id === news.id)
        ? { ...rows, chats: rows.chats.filter((c) => c.id !== news.id) }
        : rows
  }
}

function hear(news: ChatNews) {
  heard.push({ n: started, news })
  const rows = state.rows
  const next = rows && withNews(rows, news)
  if (news.kind !== 'message') {
    if (next && next !== rows) set({ rows: next })
    // A group someone just started with you in it loads with its people.
    if (rows && news.kind === 'chat' && !rows.chats.some((c) => c.id === news.row.id)) catchUp()
    return
  }
  const m = news.row
  // Yours, saved: once it shows from its row (with the id it showed with), it isn't on its way.
  const mine =
    !!next?.messages.some((x) => x.id === m.id) &&
    !!state.sending[m.chat_id]?.some((x) => x.id === m.id)
  if (next !== rows || mine)
    set({
      ...(next !== rows && { rows: next }),
      ...(mine && { sending: sendingWithout(m.chat_id, m.id) })
    })
  if (!rows) return
  // What the row alone can't show loads once more: a chat that's new to you, with its people;
  // someone here you haven't met; or the decision, clash or question a teammate's message is about.
  const chat = rows.chats.find((c) => c.id === m.chat_id)
  if (!chat || (chat.workspace_id === WORKSPACE.id && !PEOPLE[m.author_id])) catchUp()
  else if (
    m.author_id !== ME.id &&
    (m.by_duet || m.answered_from_id || m.clash_id || m.caught_decision_id || m.duet_action_id)
  )
    catchUp(true)
}

// Loads once more in a moment, so a burst of news loads once: your chats, or (`all`) everything,
// which loads your chats after it. The moment also lets a teammate's app finish saving what goes
// with a message, like its decision cards.
const CATCH_UP_MS = 150
let catching: { timer: number; all: boolean } | null = null
function catchUp(all = false) {
  if (catching) {
    catching.all ||= all
    return
  }
  const who = person
  catching = {
    all,
    timer: window.setTimeout(() => {
      const everything = catching?.all
      catching = null
      if (who !== person) return
      if (everything) void loadWorkspace().catch(() => undefined)
      else void load()
    }, CATCH_UP_MS)
  }
}

// ---- Shaping --------------------------------------------------------------------

const later = (a?: string | null, b?: string | null) =>
  !a ? (b ?? undefined) : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b

const byKey = <T, K extends keyof T>(rows: T[], key: K) => {
  const out = new Map<T[K], T[]>()
  for (const r of rows) out.set(r[key], [...(out.get(r[key]) ?? []), r])
  return out
}

// An ask as the screens show it. A project you're no longer in, or a thread that's gone, is left
// for you to pick again.
function askOf(a?: LogAsk): AskToLog | undefined {
  if (!a) return undefined
  const project = MY_PROJECTS.some((p) => p.id === a.project_id) ? a.project_id! : undefined
  const part =
    project && threadsNow(project).some((t) => t.part === a.thread_id) ? a.thread_id! : undefined
  return {
    id: a.id,
    mode: a.mode === 'asked' ? 'asked' : 'noticed',
    project,
    part,
    title: a.title,
    why: a.why ?? '',
    decided: a.decided,
    deciders: a.deciders
  }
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
  // What your Bobbin asks you, by message, while AI keeps the record for the workspace.
  const asksOf = new Map(
    WORKSPACE.recordOn
      ? rows.asks.filter((a) => !s.gone.includes(a.id)).map((a) => [a.message_id, a])
      : []
  )
  // What loaded is your chats in every workspace you're in. These are the ones in this one.
  const here = rows.chats.filter((c) => c.workspace_id === WORKSPACE.id && !s.gone.includes(c.id))
  return here.map((c) => {
    const members = membersOf.get(c.id) ?? []
    // By name. Someone the workspace hasn't loaded yet has no name here, and comes last.
    const people = members
      .map((m) => m.profile_id)
      .sort(
        (a, b) =>
          Number(!PEOPLE[a]) - Number(!PEOPLE[b]) ||
          (PEOPLE[a]?.name ?? '').localeCompare(PEOPLE[b]?.name ?? '')
      )
    const others = people.filter((p) => p !== ME.id)
    const kept = (messagesOf.get(c.id) ?? []).filter((m) => !s.gone.includes(m.id))
    const saved: ChatMsg[] = kept.map((m) => ({
      id: m.id,
      who: m.author_id,
      duet: m.by_duet || undefined,
      text: s.edits[m.id] ?? m.body,
      edited: !!m.edited_at || m.id in s.edits || undefined,
      at: m.created_at,
      quote: m.quote_id ?? undefined,
      cards: cardsOf.get(m.id)?.map((x) => x.decision_id),
      from: m.answered_from_id ?? undefined,
      caught: m.caught_decision_id ?? undefined,
      ask: m.duet_action_id ?? undefined,
      clash: m.clash_id ?? undefined,
      only: m.only_for_author || undefined,
      replyTo: m.reply_to_id ?? undefined,
      sure: m.sure ?? undefined,
      logAsk: askOf(asksOf.get(m.id)),
      logging: s.logs[m.id]
    }))
    // A message of yours that's saved shows once, from its row, even while it's still on its way.
    const ids = new Set(messagesOf.get(c.id)?.map((m) => m.id))
    const msgs = [...saved, ...(s.sending[c.id] ?? []).filter((m) => !ids.has(m.id))]
    return {
      id: c.id,
      kind: c.kind,
      name:
        c.kind === 'dm'
          ? (PEOPLE[others[0]]?.name ?? 'Someone')
          : (s.names[c.id] ?? c.name ?? others.map(first).join(', ')),
      members: people,
      by: c.created_by ?? undefined,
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
    cache.state.links !== s.links ||
    cache.state.names !== s.names ||
    cache.state.edits !== s.edits ||
    cache.state.gone !== s.gone ||
    cache.state.logs !== s.logs
  )
    cache = { state: s, version, chats: shape(s) }
  return cache.chats
}

export function useChats(): Chat[] {
  useDataVersion()
  return chatsOf(useChatsState())
}
export const chatById = (id?: string) => chatsOf(state).find((c) => c.id === id)
// The other workspace of yours a chat is in, when it isn't in the one showing. A link to it opens
// that workspace, like a link to a project there.
export const chatElsewhere = (id?: string): string | undefined => {
  const at = state.rows?.chats.find((c) => c.id === id)?.workspace_id
  return at && at !== WORKSPACE.id && WORKSPACES.some((w) => w.id === at) ? at : undefined
}
export const activityOf = (chat: Chat) => Date.parse(chat.at)

// What the list shows. A DM someone else opened and never wrote in isn't a conversation yet, so it
// waits until something is said, or until you open it yourself.
export const isListed = (chat: Chat, openId?: string) =>
  chat.kind === 'group' || chat.msgs.length > 0 || chat.by === ME.id || chat.id === openId

// The chat the rail opens: the one open last, else the latest.
export const lastChat = () => {
  const chats = chatsOf(state)
  if (chats.some((c) => c.id === state.last)) return state.last
  return chats.filter((c) => isListed(c)).sort((a, b) => activityOf(b) - activityOf(a))[0]?.id
}
// Opening another chat ends what you opened the last one for.
export const setLastChat = (id: string) => {
  if (state.last === id) return
  set({ last: id, openedFor: state.openedFor?.chat === id ? state.openedFor : undefined })
}

// The chat a teammate's question was asked in. One asked somewhere else (Slack) has no chat here.
export const chatOfLine = (l: Pick<DuetLine, 'id'>): string | undefined =>
  chatsOf(state).find((c) => c.msgs.some((m) => m.ask === l.id))?.id
// Your DM with someone, if you have one.
const dmWith = (who: string) =>
  chatsOf(state).find((c) => c.kind === 'dm' && c.members.includes(who))?.id
// Whether you can write in a chat: any group, or a DM with someone still in the workspace. A DM with
// someone who left stays, to read.
export const canWriteIn = (chat: Chat) =>
  chat.kind === 'group' || !chat.members.some((p) => p !== ME.id && PEOPLE[p]?.left)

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
// conversations it opened about a clash of yours. Nothing waits in a chat you can't write in.
export function usePending(chat: Chat, msgs: ChatMsg[]): ChatMsg[] {
  const { asked } = useDuetActivity()
  const open = useOpenClashes()
  const waiting = new Set(asked.map((l) => l.id))
  if (!canWriteIn(chat)) return []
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
    const write = canWriteIn(c)
    const n = c.msgs.filter(
      (m) =>
        (write && ((m.ask && waiting.has(m.ask)) || (m.clash && open.has(m.clash)))) ||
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

// The messages on their way, without one that's saved or didn't save.
function sendingWithout(chatId: string, id: string): ChatsState['sending'] {
  const now = state.sending[chatId] ?? []
  if (!now.some((m) => m.id === id)) return state.sending
  const rest = now.filter((m) => m.id !== id)
  return rest.length ? { ...state.sending, [chatId]: rest } : withoutKey(state.sending, chatId)
}

// You write in a chat. The message shows at once and saves; if saving fails, a toast says why and
// it comes back off. It shows with the id it's saved under, so when it arrives back live (or
// loads) it takes its own place. `ask`: the teammate's question it quotes, which this answers, so
// Today and the reply window see the answer too.
export async function sendChat(
  chat: Chat,
  text: string,
  quoteId?: string,
  ask?: string
): Promise<boolean> {
  const words = text.trim()
  if (!words) return false
  const mine: ChatMsg = {
    id: crypto.randomUUID(),
    who: ME.id,
    text: words,
    at: new Date().toISOString(),
    quote: quoteId,
    sending: true
  }
  set({ sending: { ...state.sending, [chat.id]: [...(state.sending[chat.id] ?? []), mine] } })
  let ok = true
  try {
    await sendChatMessage({ id: mine.id, chatId: chat.id, body: words, quoteId })
  } catch (e) {
    ok = false
    toast.error(errorText(e))
  }
  // The message is in the chat either way; a question that couldn't be marked answered keeps waiting.
  if (ok && ask) await answerDuetQuestion(ask, words).catch((e) => toast.error(errorText(e)))
  // To one person (a DM, or a group message that names someone with @): if they haven't seen it in a
  // few seconds and it asks them about the work, their Duet may answer from their decisions. The
  // server decides, and what it says arrives like any message. An answer to a question asks nothing.
  // @Bobbin names your own Bobbin, not a teammate. Nothing asks once this month's AI credits are used.
  if (
    ok &&
    !ask &&
    WORKSPACE.answersOn &&
    (chat.kind === 'dm' || /@\w/.test(words.replace(BOBBIN_G, '')))
  )
    void askForReply(mine.id)
  if (ok) lookToLog(mine.id, words, !!ask)
  const sent = () => ({ sending: sendingWithout(chat.id, mine.id) })
  // An answered question also leaves Today, which the workspace knows.
  await Promise.all([load(sent), ask ? loadWorkspace().catch(() => undefined) : undefined])
  return ok
}

// ---- Your Bobbin logs decisions -----------------------------------------------------

// Right after you send a message, your Bobbin looks at it to log a decision (lib/data.ts, logFromChat).
// With @Bobbin in it, you asked: what it does shows under your message until its card or its question
// does. Without, it asks under your message only when you decided something, and only while your
// setting says so (Settings › Bobbin). An answer to a teammate's question has its own way to be saved
// as a decision, so it only logs when you ask. Nothing happens while AI is off, or once the workspace
// is a quarter past this month's AI credits.
const BOBBIN = /(^|[^\p{L}\p{N}_])@bobbin(?![\p{L}\p{N}_])/iu
const BOBBIN_G = /(^|[^\p{L}\p{N}_])@bobbin(?![\p{L}\p{N}_])/giu
export const asksBobbin = (text: string) => BOBBIN.test(text)

function lookToLog(id: string, words: string, answering: boolean) {
  if (!WORKSPACE.recordOn) return
  if (asksBobbin(words)) void logMessage(id)
  else if (!answering && asksToLog()) void noticeIn(id)
}

// Something your Bobbin asks you, in the rows at once. A load that read the database just before it was
// saved gets it again on top, like what's heard live.
function note(news: News) {
  heard.push({ n: started, news })
  const rows = state.rows
  const next = rows && withNews(rows, news)
  if (next && next !== rows) set({ rows: next })
}

// You asked your Bobbin to log a decision from a message of yours, or to try again. Its card shows once
// the decision and the message's link to it have both loaded, so the decision loads first.
export async function logMessage(id: string): Promise<void> {
  const who = person
  set({ logs: { ...state.logs, [id]: 'logging' } })
  const answer = await logFromChat(id)
  if (who !== person) return
  if (answer.log === 'logged') {
    await loadWorkspace().catch(() => undefined)
    await load()
  } else if (answer.log === 'asked') note({ kind: 'ask', row: answer.ask })
  else if (answer.log === 'skip') await load()
  if (who !== person) return
  const shown = answer.log === 'failed' || answer.log === 'nothing' ? answer.log : undefined
  set({ logs: shown ? { ...state.logs, [id]: shown } : withoutKey(state.logs, id) })
}

// Your Bobbin noticed a message of yours. When it says you decided something, it asks under it.
async function noticeIn(id: string): Promise<void> {
  const who = person
  const answer = await logFromChat(id)
  if (who === person && answer.log === 'asked') note({ kind: 'ask', row: answer.ask })
}

// Log it: the decision your Bobbin asked you about, as you chose to log it. Its card takes the ask's
// place once the decision has loaded. If it couldn't be logged, a toast says why and the ask stays.
// Resolves to whether it's logged.
export async function logAsk(
  ask: AskToLog,
  to: { title: string; why: string; project: string; part?: string }
): Promise<boolean> {
  const who = person
  const done = () => {
    if (who === person) set({ logging: state.logging.filter((x) => x !== ask.id) })
  }
  set({ logging: [...state.logging, ask.id] })
  try {
    await logDecisionAsk(ask, {
      title: to.title,
      why: to.why,
      projectId: to.project,
      threadId: to.part || null
    })
  } catch (e) {
    toast.error(errorText(e))
    // It may have been answered in another window.
    await load()
    done()
    return false
  }
  if (who !== person) return true
  await loadWorkspace().catch(() => undefined)
  await load()
  done()
  return true
}
export const useLogging = (id: string) => useChatsState().logging.includes(id)

// Not a decision: the ask leaves at once, and Undo brings it back for a few seconds.
export function dismissAsk(ask: AskToLog) {
  removeLater(ask.id, 'Not logged.', () => answerLogAsk(ask.id, 'dismissed'))
}

// The thread a chat talks about in a project, where something logged from it goes by default.
export const linkedThread = (chat: Chat, project: string) =>
  chat.links.find((l) => l.project === project)?.part

// A new chat, in the workspace that's showing: one person and no name is your DM with them there
// (the one you have, if any); anything else is a group. Resolves to the chat's id, or nothing when
// it couldn't be made.
export async function makeChat(
  people: string[],
  name = '',
  links: Link[] = []
): Promise<string | undefined> {
  const others = [...new Set(people)].filter((p) => p !== ME.id)
  if (!others.length) return undefined
  const workspace = WORKSPACE.id
  if (state.status !== 'ready') await load()
  const have = others.length === 1 && !name.trim() && !links.length && dmWith(others[0])
  if (have) return have
  try {
    const id = await startChat(
      workspace,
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

// "Reply" on a teammate's question, "Ask Trevor why" on a clash and "Talk with Christine" on a review
// open a chat for one thing. `what` names it: the question, the clash, or the decision to talk about.
// On that visit the chat's box quotes that question or that clash's conversation, and nothing else
// that waits on you there, so your words go where you meant them. The visit ends when you've said
// it (a decision to talk about takes the whole visit), open another chat or leave Chats.
// `item`: what opens beside the chat.
export function openChatFor(chat: string, what?: string, item?: string) {
  set({ openedFor: what ? { chat, what } : undefined })
  navigate(`/chats/${chat}${item ? `/${item}` : ''}`)
}
// You said what you opened the chat to say. The box is back to quoting the newest thing that waits
// on you.
export const closeOpenedFor = () => {
  if (state.openedFor) set({ openedFor: undefined })
}
// You left Chats. While developing, React also runs this once on arriving, so it only counts when
// that chat isn't the page showing anymore.
export const leftChats = () => {
  const chat = state.openedFor?.chat
  if (chat && !window.location.hash.startsWith(`#/chats/${chat}`)) set({ openedFor: undefined })
}

// Where Talk with and Message go: the chat the conversation lives in, else your DM with them.
// `item`: what opens beside the chat, like the decision you're talking about.
export async function chatFor(chatId: string | undefined, who: string, item?: string) {
  const id = chatId && chatById(chatId) ? chatId : await makeChat([who])
  if (id) openChatFor(id, item, item)
}

// Where you answer a teammate's question: the chat it was asked in. One asked somewhere else has no
// chat here, so the reply window takes your answer.
export async function replyTo(l: Pick<DuetLine, 'id'>) {
  if (state.status !== 'ready') await load()
  const chat = chatOfLine(l)
  if (chat) openChatFor(chat, l.id)
  else openReply(l.id)
}

// Talk a clash over with the other person it's with: your DM with them, where your Duet brings you
// both in with the two decisions. The database writes that opening, once, whoever asks first.
// `clashing` is the decision that clashes and `other` the one it goes against. From the person
// whose decision clashes it's "Ask them why", which also records a clash their AI tool was still
// asking them about. From the other person it's "Talk with them".
export async function talkOver(clashing: Decision, other: Decision) {
  const clash =
    CLASHES.find((c) => c.open && c.id === clashing.clashId) ??
    CLASHES.find((c) => c.open && c.decision === clashing.id && c.clashesWith === other.id)
  if (!clash) {
    const id = await makeChat([clashing.owner === ME.id ? other.owner : clashing.owner])
    if (id) openChatFor(id)
    return
  }
  try {
    const id = await talkAboutClash(clash.id)
    // The chat with its opening, and the clash, which no longer waits in Needs you.
    await Promise.all([load(), loadWorkspace().catch(() => undefined)])
    openChatFor(id, clash.id)
  } catch (e) {
    toast.error(errorText(e))
  }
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

// ---- Changing what's yours --------------------------------------------------------

// Who you can chat with: everyone you see in the workspace. A member sees everyone in it. With
// limited access you see the members, the people in your projects and the people in your chats.
export const teammates = (): string[] =>
  MEMBERS.filter((id) => id !== ME.id && PEOPLE[id]).sort((a, b) =>
    PEOPLE[a].name.localeCompare(PEOPLE[b].name)
  )

// A change that shows at once and saves. The saved one takes over once nothing else is on its way
// for the same thing; if saving failed, a toast says why and the old one is back.
const saving: Record<string, number> = {}
async function saveOver(
  key: 'names' | 'edits',
  id: string,
  value: string,
  work: () => Promise<void>
): Promise<void> {
  const who = person
  set({ [key]: { ...state[key], [id]: value } })
  saving[id] = (saving[id] ?? 0) + 1
  await work().catch((e) => toast.error(errorText(e)))
  saving[id] -= 1
  if (who !== person) return
  await load(() => (saving[id] ? {} : { [key]: withoutKey(state[key], id) }))
}

// A group's new name. A DM has none of its own.
export function renameChat(chat: Chat, name: string) {
  const next = name.trim()
  if (chat.kind !== 'group' || !next || next === chat.name) return
  void saveOver('names', chat.id, next, () => saveChatName(chat.id, next))
}

// New words for a message of yours.
export function editMessage(m: ChatMsg, text: string) {
  const words = text.trim()
  if (!words || words === m.text) return
  void saveOver('edits', m.id, words, () => editChatMessage(m.id, words))
}

// More people in a group. Resolves to whether they're in. If it didn't work, who is in the group
// loads again, since a teammate may have added one of them first.
export async function addToChat(chat: Chat, people: string[]): Promise<boolean> {
  const added = people.filter((p) => !chat.members.includes(p))
  if (!added.length) return false
  try {
    await addChatMembers(chat.id, added)
  } catch (e) {
    const taken = e instanceof Error && /duplicate key/i.test(e.message)
    toast.error(taken ? 'Someone else just added one of them. Try again.' : errorText(e))
    void load()
    return false
  }
  await load()
  toast(`${listOf(added.map(first))} added`)
  return true
}
const listOf = (names: string[]) =>
  names.length < 3
    ? names.join(' and ')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

// Hides something now and removes it for real once Undo's time has passed. It stays hidden until
// a load shows what's true; if removing failed, a toast says why and it's back. Undo leaves with
// its time, so it's never offered for something already removed.
function removeLater(id: string, said: string, work: () => Promise<void>, onUndo?: () => void) {
  const who = person
  const back = () => {
    hiddenUntil.delete(id)
    set({ gone: state.gone.filter((g) => g !== id) })
  }
  hiddenUntil.set(id, Infinity)
  set({ gone: [...state.gone, id] })
  // Undone, or its time has passed.
  let settled = false
  const later = window.setTimeout(() => {
    toast.dismiss(shown)
    if (who !== person || settled) return
    settled = true
    void work().then(
      () => {
        if (who !== person) return
        hiddenUntil.set(id, started)
        return load()
      },
      (e) => {
        toast.error(errorText(e))
        if (who === person) back()
      }
    )
  }, UNDO_MS)
  const shown = toast(said, {
    action: {
      label: 'Undo',
      onClick: () => {
        if (who !== person || settled) return
        settled = true
        window.clearTimeout(later)
        back()
        onUndo?.()
      }
    },
    duration: UNDO_MS
  })
}

// You leave a group. What you said there stays, and the others can add you again.
export function leaveChat(chat: Chat) {
  if (chat.kind !== 'group') return
  const me = ME.id
  const here = window.location.hash.startsWith(`#/chats/${chat.id}`)
  removeLater(
    chat.id,
    `You left ${chat.name}`,
    () => leaveChatRow(chat.id, me),
    () => navigate(`/chats/${chat.id}`)
  )
  // Chats opens on another chat. This one's page leaves the history with it.
  if (here) window.location.replace('#/chats')
}

// Deletes a message of yours.
export function deleteMessage(m: ChatMsg) {
  removeLater(m.id, 'Message deleted', () => deleteChatMessage(m.id))
}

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
