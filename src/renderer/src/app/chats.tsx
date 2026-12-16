import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject
} from 'react'
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  CircleCheck,
  FolderOpen,
  Link2,
  LogOut,
  Mail,
  MoreHorizontal,
  PanelRight,
  Pencil,
  Plus,
  Reply,
  Trash2,
  UserPlus,
  Users,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem } from '@/components/ui/sidebar'
import { ArtifactRow } from '@/components/app/artifact-card'
import { DockedPanel } from '@/components/app/docked-panel'
import { PanelTabsHeader } from '@/components/app/panel-tabs-header'
import { PanelToggle } from '@/components/app/panel-toggle'
import { Textarea } from '@/components/ui/textarea'
import { AppShell } from '@/components/app/app-shell'
import { CountBadge } from '@/components/app/count-badge'
import { PersonAvatar } from '@/components/app/person'
import { ProjectMark } from '@/components/app/project-mark'
import { RenameDialog } from '@/components/app/rename-dialog'
import { StatusIcon } from '@/components/app/status-badge'
import {
  DecisionCard as Slip,
  DecisionRow,
  DecisionWhere,
  SlipPaper
} from '@/components/decisions/decision-card'
import { PIGMENT, handPath } from '@/components/brand/hand'
import { PaintedFill } from '@/components/brand/painted-fill'
import { mixHex } from '@/components/brand/tint'
import { Illo } from '@/components/brand/illo/pieces'
import { clockLabel, dayLabel, daysAgo, listWhen, sentence, toDay } from '@/lib/format'
import { archiveNow } from '@/lib/decision-actions'
import { stateLabel } from '@/lib/marks'
import { navigate, useRoute } from '@/lib/router'
import { openArtifact } from './artifact-open'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ListHeader, WithList } from './list-column'
import {
  DECISIONS,
  ME,
  MY_PROJECTS,
  PEOPLE,
  WORKSPACE,
  decisionById,
  inProjectNow,
  projectName,
  switchWorkspace,
  useDataVersion,
  type Decision,
  type DuetLine,
  type Status
} from '@/lib/workspace'
import { duetOf } from './duet'
import { DuetReply, Strand } from './duet-reply'
import { RepliedForYou } from './done-for-you'
import { PIGMENT_HEX, useDuetFace } from './duet-face'
import { useNewCount } from './duet-seen'
import { useRepliedForYou } from './done-model'
import { first } from './duet-state'
import { ThreadChip } from './hifi-kit'
import { pigmentOf } from './hifi-model'
import { threadOf, threadsNow } from './threads'
import { answerSuggestion, saveAnswer, settleTogether, settlingOf, suggestionOf } from './together'
import { useArtifactsOf } from './work'
import {
  activityOf,
  addToChat,
  canWriteIn,
  chatById,
  chatElsewhere,
  chatFor,
  closeOpenedFor,
  deleteMessage,
  dismissAsk,
  editMessage,
  foldReplies,
  isListed,
  lastChat,
  leaveChat,
  leftChats,
  linkOptions,
  linkedThread,
  loadChats,
  logAsk,
  logMessage,
  makeChat,
  markRead,
  refreshChats,
  renameChat,
  sendChat,
  setLastChat,
  setLink,
  teammates,
  useChats,
  useChatsState,
  useLogging,
  usePending,
  useUnread,
  type AskToLog as Ask,
  type Chat,
  type ChatMsg,
  type Link,
  type Logging
} from './chats-model'
import { Bloom } from '@/components/brand/bloom'
import { ChatList, Conversation } from '@/app/opening-skeleton'

// The Chats tab (see chats-model.ts): the list in a column inside the page, a chat, and the work it's about
// opening beside it. Your Duet has its own tab, so the list holds only people.

const shortName = (project: string) => projectName(project).replace(/\s*\(.*\)$/, '')
// You see who the people in your chats are. Someone a teammate just added to a group is
// "Someone" until the workspace has loaded again, which it does by itself.
const personName = (id: string) => PEOPLE[id]?.name ?? 'Someone'
const roleOf = (id: string) => PEOPLE[id]?.role ?? ''
const nameOf = (m: ChatMsg) =>
  m.duet ? (m.who === ME.id ? 'Your Bobbin' : `${first(m.who)}’s Bobbin`) : personName(m.who)
const others = (chat: Chat) => chat.members.filter((p) => p !== ME.id)
// Someone who left the workspace keeps their name on what they said, and nothing new goes to them.
const gone = (id: string) => !!PEOPLE[id]?.left
const notHere = () => `Not in ${WORKSPACE.name} anymore`
// A decision that still stands. One that was withdrawn has left every list, and leaves chats too.
const standing = (id?: string) => DECISIONS.find((d) => d.id === id)
const dayOf = (at: string) => toDay(new Date(at))
// What you can change or delete: a plain message of yours. A question a Duet holds or answered, and
// your answer to one, stay as they were said, since Today and the Duet's reply go by them.
const canChange = (m: ChatMsg, quoted?: ChatMsg, reply?: ChatMsg) =>
  m.who === ME.id && !m.duet && !m.sending && !m.ask && !quoted?.ask && !reply

// The list, the left column inside the page (app/list-column.tsx): DMs and groups, latest first.
// A chat is bold, with a count, while something there waits on you or is new.
export function ChatsPanel({ route }: { route: string[] }) {
  const s = useChatsState()
  const chats = useChats()
  const unread = useUnread()
  const [making, setMaking] = useState(false)
  const openId = route[1]
  useEffect(() => {
    if (openId && openId !== REPLIED) setLastChat(openId)
  }, [openId])
  const sorted = chats
    .filter((c) => isListed(c, openId))
    .sort((a, b) => activityOf(b) - activityOf(a))
  const sections = [
    { title: 'Groups', chats: sorted.filter((c) => c.kind === 'group') },
    { title: 'Direct messages', chats: sorted.filter((c) => c.kind === 'dm') }
  ].filter((x) => x.chats.length)
  return (
    <>
      <ListHeader title="Chats">
        <button
          type="button"
          onClick={() => setMaking(true)}
          aria-label="New chat"
          className="flex size-6 items-center justify-center rounded-md hover:bg-sidebar-accent"
        >
          <Plus className="size-4" />
        </button>
      </ListHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {!s.rows && s.status !== 'error' && (
          <Bloom role="status" aria-label="Loading chats">
            <ChatList />
          </Bloom>
        )}
        <div className="flex flex-col gap-4">
          <RepliedCard active={openId === REPLIED} />
          {sections.map((x) => (
            <section key={x.title} aria-label={x.title} className="flex flex-col gap-1">
              <h2 className="px-2 type-label text-muted-foreground">{x.title}</h2>
              <SidebarMenuSub className="mx-0 translate-x-0 border-l-0 px-0">
                {x.chats.map((c) => (
                  <ChatRow key={c.id} chat={c} active={openId === c.id} unread={unread[c.id]} />
                ))}
              </SidebarMenuSub>
            </section>
          ))}
        </div>
      </div>
      <NewChatDialog open={making} onOpenChange={setMaking} />
    </>
  )
}

// Replied for you (Keller, Nov 23, option B): at the top of the list, a small card for your Bobbin rather than another
// chat: its face and "Your Bobbin", how many times it replied for you, the faces of who it answered, and its latest
// answer. "3 new" while there's something you haven't seen (app/duet-seen.ts). It opens the page of every answer
// your Bobbin gave for you in a chat here. It sits on a watercolor wash in your Bobbin's own color, so it stands
// apart from the chats under it (Keller, Dec 5, look A).
const REPLIED = 'replied'
// How much of your Bobbin's pigment the wash holds; the rest is paper.
const WASH_STRENGTH = 0.2
export function RepliedCard({ active }: { active: boolean }) {
  const all = useRepliedForYou()
  const n = useNewCount('replied', all)
  const face = useDuetFace(ME.id)
  const latest = all[0]
  const asked = [...new Set(all.map((x) => x.who))].slice(0, 3)
  return (
    <a
      href={`#/chats/${REPLIED}`}
      aria-current={active ? 'page' : undefined}
      className="group relative isolate flex flex-col gap-2.5 rounded-card-inner p-3 outline-none [--muted-foreground:var(--muted-on-wash)] focus-ring"
    >
      <PaintedFill
        color={mixHex(PIGMENT_HEX[face.pigment], PIGMENT.paper, WASH_STRENGTH)}
        seed={face.seed + 4}
        radius={14}
        wobble={2.2}
        bleed={1}
        className={cn('-z-10 transition group-hover:brightness-95', active && 'brightness-95')}
      />
      <span className="flex items-center gap-2">
        <PersonAvatar id={ME.id} agent className="size-6" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">Your Bobbin</span>
        {n > 0 && <CountBadge n={n} suffix="new" />}
      </span>
      <span className="text-sm">
        {all.length === 0
          ? 'Hasn’t replied for you yet.'
          : all.length === 1
            ? 'Replied for you once'
            : `Replied for you ${all.length} times`}
      </span>
      {latest && (
        <span className="flex items-center gap-2">
          <span className="flex shrink-0 -space-x-1.5">
            {asked.map((w) => (
              <PersonAvatar key={w} id={w} className="size-5 ring-2 ring-background" />
            ))}
          </span>
          <span className="min-w-0 flex-1 truncate type-caption text-muted-foreground">
            To {first(latest.who)}: {latest.answer}
          </span>
        </span>
      )}
    </a>
  )
}

// The line under a chat's name: its latest message, and who said it when that isn't plain. Yours is "You", a Duet's
// is named, and in a group a teammate's starts with their first name. A message that's only decisions says so.
function previewOf(chat: Chat): string | undefined {
  const m = chat.msgs[chat.msgs.length - 1]
  if (!m) return undefined
  const n = m.cards?.length ?? 0
  const words =
    m.text.replace(/\s+/g, ' ').trim() ||
    (n === 1 ? 'Shared a decision.' : n > 1 ? `Shared ${n} decisions.` : '')
  if (!words) return undefined
  const by = m.duet
    ? nameOf(m)
    : m.who === ME.id
      ? 'You'
      : chat.kind === 'group'
        ? first(m.who)
        : undefined
  return by ? `${by}: ${words}` : words
}

// One chat in the list (Keller, Nov 23, option A, like Slack's DMs tab): its face, its name and when it last moved,
// then its latest message. Bold while something there is new or waits on you, with the count at the end of the
// message. A DM with someone who left stays gray, there to read.
export function ChatRow({
  chat,
  active = false,
  unread
}: {
  chat: Chat
  active?: boolean
  unread?: number
}) {
  const last = chat.msgs[chat.msgs.length - 1]
  const preview = previewOf(chat)
  const faded = !canWriteIn(chat)
  const count = unread ? <CountBadge n={unread} /> : null
  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton
        isActive={active}
        data-chat-row
        className="h-auto gap-3 py-2"
        render={
          <a href={`#/chats/${chat.id}`}>
            <ChatFace chat={chat} size="size-8" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline gap-2">
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate',
                    unread && 'font-semibold',
                    faded && 'text-muted-foreground'
                  )}
                >
                  {chat.name}
                </span>
                {last && (
                  <span className="shrink-0 type-caption text-muted-foreground">
                    {last.sending ? 'Just now' : listWhen(last.at)}
                  </span>
                )}
              </span>
              {preview && (
                <span className="flex h-5 items-center gap-2">
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate type-caption',
                      unread && !faded ? 'text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {preview}
                  </span>
                  {count}
                </span>
              )}
            </span>
            {!preview && count}
          </a>
        }
      />
    </SidebarMenuSubItem>
  )
}

function ChatFace({ chat, size = 'size-5' }: { chat: Chat; size?: string }) {
  if (chat.kind === 'dm')
    return (
      <PersonAvatar
        id={others(chat)[0] ?? ''}
        className={cn(size, size === 'size-5' && 'text-[9px]')}
      />
    )
  const big = size === 'size-8'
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center border bg-background text-muted-foreground',
        big ? 'rounded-lg' : 'rounded-md',
        size
      )}
    >
      <Users className={big ? 'size-4' : 'size-3'} />
    </span>
  )
}

// The chat page. `item`: what's open beside the chat: "decisions", "artifacts", or a decision's id
// to open it there.
export function ChatsPage({ id, item }: { id?: string; item?: string }) {
  if (id === REPLIED)
    return (
      <AppShell crumbs={[{ label: 'Chats' }, { label: 'Replied for you' }]}>
        <WithList list={<ChatsPanel route={['chats', REPLIED]} />}>
          <RepliedForYou />
        </WithList>
      </AppShell>
    )
  return <ChatPage id={id} item={item} />
}

function ChatPage({ id, item }: { id?: string; item?: string }) {
  const s = useChatsState()
  const chat = useChats().find((c) => c.id === id)
  // A link to a chat in another of your workspaces opens that workspace.
  const elsewhere = chat ? undefined : chatElsewhere(id)
  useEffect(() => {
    if (elsewhere) switchWorkspace(elsewhere)
  }, [elsewhere])
  const [making, setMaking] = useState(false)
  const { current, setInviteOpen } = useStore()
  // Alone in the workspace there's no one to chat with yet, so the first step is inviting them (Keller, Dec 6).
  const alone = !teammates().length && !current?.limited
  // What teammates say arrives live (listenToChats). Opening a chat and coming back to the window
  // also load again, in case live chat missed something or is off.
  useEffect(() => {
    refreshChats()
    const refresh = () => {
      if (document.visibilityState === 'visible') refreshChats()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [id])
  // Leaving Chats ends what you opened a chat for.
  useEffect(() => leftChats, [])
  // Chats opens on the chat you had open last. It takes this page's place, so Back leaves Chats.
  const last = id ? undefined : lastChat()
  useEffect(() => {
    if (last) window.location.replace(`#/chats/${last}`)
  }, [last])
  return (
    <AppShell crumbs={[{ label: 'Chats' }, ...(chat ? [{ label: chat.name }] : [])]}>
      <WithList list={<ChatsPanel route={id ? ['chats', id] : ['chats']} />}>
        {chat ? (
          <ChatView key={chat.id} chat={chat} item={item} />
        ) : (!s.rows && s.status !== 'error') || elsewhere ? (
          <Bloom role="status" aria-label="Loading chat">
            <Conversation />
          </Bloom>
        ) : (
          <div className="p-6 sm:p-8">
            <Empty className="border border-dashed py-16">
              {s.status === 'error' ? (
                <>
                  <EmptyHeader>
                    <Illo name="went-wrong" className="mb-3 h-20" />
                    <EmptyTitle>Your chats didn’t load.</EmptyTitle>
                    {s.error && <EmptyDescription>{s.error}</EmptyDescription>}
                  </EmptyHeader>
                  <EmptyContent>
                    <Button variant="outline" size="sm" onClick={() => void loadChats()}>
                      Try again
                    </Button>
                  </EmptyContent>
                </>
              ) : (
                <>
                  <EmptyHeader>
                    <Illo
                      name={id ? 'went-wrong' : 'no-chats'}
                      className={id ? 'mb-3 h-20' : 'mb-3 h-32'}
                    />
                    <EmptyTitle>{id ? 'This chat isn’t here anymore' : 'No chats yet'}</EmptyTitle>
                    {!id && (
                      <EmptyDescription className="text-balance">
                        Decide something in a chat, say @Bobbin, and it’s logged.
                      </EmptyDescription>
                    )}
                  </EmptyHeader>
                  <EmptyContent>
                    {alone && !id ? (
                      <Button onClick={() => setInviteOpen(true)}>
                        <UserPlus />
                        Invite your team
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => setMaking(true)}>
                        New chat
                      </Button>
                    )}
                  </EmptyContent>
                </>
              )}
            </Empty>
            <NewChatDialog open={making} onOpenChange={setMaking} />
          </div>
        )}
      </WithList>
    </AppShell>
  )
}

// The panel beside a chat, from the route's `item`: the decisions related to the chat ("decisions",
// or a decision id to open it there) or the artifacts ("artifacts"). People open in a card from
// their face or name, not in the panel.
type Side = { tab: 'decisions' | 'artifacts'; focus?: string }
const SIDE_TABS: { value: Side['tab']; label: string }[] = [
  { value: 'artifacts', label: 'Artifacts' },
  { value: 'decisions', label: 'Decisions' }
]
function sideOf(item?: string): Side | undefined {
  if (!item) return undefined
  if (item === 'artifacts') return { tab: item }
  if (standing(item)) return { tab: 'decisions', focus: item }
  return { tab: 'decisions' }
}

// What a chat touches: decisions said or shown in it, and the threads it's linked to plus the threads
// of those decisions. `beside`: decisions opened beside the chat, whose threads show too.
function relatedOf(chat: Chat, msgs: ChatMsg[], beside: Decision[] = []) {
  const said = [
    ...new Set(
      msgs
        .flatMap((m) => [...(m.cards ?? []), m.from, m.caught])
        .filter((x): x is string => !!x && !!standing(x))
    )
  ]
  const threads: Link[] = []
  for (const l of [...chat.links, ...said.map((id) => standing(id)!), ...beside]) {
    if (l.part && !threads.some((t) => t.project === l.project && t.part === l.part))
      threads.push({ project: l.project, part: l.part })
  }
  return { said, threads }
}

const column = 'w-full px-3 sm:px-4'

// An open question of yours you just decided to answer a question here: your Duet's reply shows under
// the question at once, and the saved one takes its place when it's back.
function useTelling(msgs: ChatMsg[], telling: string[]): ChatMsg[] {
  useDataVersion()
  const lines = duetOf(ME.id)
  return msgs.flatMap((m) => {
    const l = m.ask ? lines.find((x) => x.id === m.ask) : undefined
    const d = l?.decision && telling.includes(l.decision) ? decisionById(l.decision) : undefined
    if (!d || d.status !== 'decided') return []
    if (msgs.some((x) => x.replyTo === m.id && x.from === d.id)) return []
    return [
      {
        id: `telling-${m.id}`,
        who: ME.id,
        duet: true,
        text: sentence(d.title),
        at: m.at,
        from: d.id,
        replyTo: m.id,
        sure: 'sure' as const,
        sending: true
      }
    ]
  })
}

function ChatView({ chat, item }: { chat: Chat; item?: string }) {
  const [telling, setTelling] = useState<string[]>([])
  const told = useTelling(chat.msgs, telling)
  const msgs = [...chat.msgs, ...told]
  const { shown, replyOf } = foldReplies(msgs)
  // A DM with someone who left stays, to read.
  const write = canWriteIn(chat)
  const pending = usePending(chat, msgs)
  // Questions you answered here, until the saved answer is back.
  const [answered, setAnswered] = useState<string[]>([])
  const wroteAfter = (m: ChatMsg) =>
    msgs.slice(msgs.indexOf(m) + 1).some((x) => x.who === ME.id && !x.duet)
  const waiting = pending.filter((m) => (m.ask ? !answered.includes(m.ask) : !wroteAfter(m)))
  // Replying quotes what you opened the chat for, while that waits on you: the question you pressed
  // Reply on, or the conversation about the clash, also when you wrote here since. Opened to talk
  // about a decision, it quotes nothing. With nothing in mind, or once what you came for no longer
  // waits, it quotes the newest question or conversation waiting on you. Either way until you pick
  // another or clear it.
  const { openedFor } = useChatsState()
  const what = openedFor?.chat === chat.id ? openedFor.what : undefined
  const opened = what
    ? pending.find((m) => (m.ask ? m.ask === what && !answered.includes(what) : m.clash === what))
    : undefined
  const byDefault = opened ?? (standing(what) ? undefined : waiting[waiting.length - 1])
  const [quote, setQuote] = useState<string | null | undefined>(undefined)
  const quoteId = quote === undefined ? byDefault?.id : (quote ?? undefined)
  const quoted = msgs.find((m) => m.id === quoteId)
  const quotedBy = (m: ChatMsg) => msgs.find((x) => x.id === m.quote)
  // The message of yours you're changing. When you're done, you're back in the box.
  const [editing, setEditing] = useState<string | null>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const stopEditing = () => {
    setEditing(null)
    boxRef.current?.focus()
  }
  const side = sideOf(item)
  const open = (to?: string) => navigate(`/chats/${chat.id}${to ? `/${to}` : ''}`)
  // The chat follows its newest message while you're at the end, and always for one you send. A
  // message that arrives while you've scrolled up to read leaves the view where it is. Deleting an
  // older one does too.
  const scrollRef = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const last = msgs[msgs.length - 1]
  const newest = last?.id
  const yours = !!last && last.who === ME.id && !last.duet
  useEffect(() => {
    const el = scrollRef.current
    if (el && (atEnd.current || yours)) el.scrollTo({ top: el.scrollHeight })
  }, [newest, yours])
  // What grows while you're at the end keeps the end in view, like the card your Bobbin adds under a
  // message once it's logged.
  useEffect(() => {
    const el = scrollRef.current
    const list = el?.firstElementChild
    if (!el || !list) return
    const keep = new ResizeObserver(() => {
      if (atEnd.current) el.scrollTo({ top: el.scrollHeight })
    })
    keep.observe(list)
    return () => keep.disconnect()
  }, [])
  // You're looking at it, so it's read: now, and when you come back to the window. What arrives
  // while you're in another window stays new until you're back.
  useEffect(() => {
    const look = () => {
      if (document.hasFocus()) markRead(chat)
    }
    look()
    window.addEventListener('focus', look)
    return () => window.removeEventListener('focus', look)
  }, [chat])
  // Quoting a question that waits on you answers it: Today and the reply window see it too.
  const send = async (text: string) => {
    const ask = quoted?.ask && waiting.some((m) => m.id === quoted.id) ? quoted.ask : undefined
    // What you opened the chat for is said once this is sent: an answer quotes its question, and
    // anything you write goes to the conversation about a clash.
    const said = !!opened && (!opened.ask || quoted?.id === opened.id)
    setQuote(undefined)
    if (ask) setAnswered((all) => [...all, ask])
    const ok = await sendChat(chat, text, quoted?.id, ask)
    if (ok && said) closeOpenedFor()
    if (!ok && ask) setAnswered((all) => all.filter((x) => x !== ask))
    return ok
  }
  // Your Duet's draft, as it is or as you changed it: your answer to the question it drafted for.
  const sendDraft = async (m: ChatMsg, text: string) => {
    const ask = m.ask
    if (!ask) return false
    setAnswered((all) => [...all, ask])
    const ok = await sendChat(chat, text, m.id, ask)
    if (!ok) setAnswered((all) => all.filter((x) => x !== ask))
    else if (opened?.id === m.id) closeOpenedFor()
    return ok
  }

  return (
    <div className="relative flex min-h-0 flex-1">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ChatHeader
          chat={chat}
          open={!!side}
          onToggle={() => open(side ? undefined : 'artifacts')}
        />
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget
            atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64
          }}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <div className={cn('flex flex-col py-6', column)} aria-live="polite">
            {msgs.length === 0 && (
              <div className="flex flex-col items-center gap-3 py-16 text-center">
                <Illo name="no-chats" className="h-28" />
                <p className="type-body text-muted-foreground">No messages yet</p>
              </div>
            )}
            {shown.map((m, i) => {
              const prev = shown[i - 1]
              const newDay = !prev || dayOf(prev.at) !== dayOf(m.at)
              const grouped =
                !!prev &&
                !newDay &&
                prev.who === m.who &&
                !!prev.duet === !!m.duet &&
                !prev.only &&
                !m.only &&
                !m.quote &&
                prev.logAsk?.mode !== 'asked' &&
                clockLabel(prev.at) === clockLabel(m.at)
              return (
                <Fragment key={m.id}>
                  {newDay && <DayDivider at={m.at} />}
                  <Message
                    m={m}
                    reply={replyOf(m.id)}
                    quoted={quotedBy(m)}
                    grouped={grouped}
                    waiting={waiting.some((p) => p.id === m.id && !!m.ask)}
                    onQuote={
                      write
                        ? () => {
                            setQuote(m.id)
                            boxRef.current?.focus()
                          }
                        : undefined
                    }
                    onOpen={open}
                    editing={editing === m.id}
                    onEdit={() => setEditing(m.id)}
                    onSave={(text) => {
                      editMessage(m, text)
                      stopEditing()
                    }}
                    onCancel={stopEditing}
                    onDelete={() => deleteMessage(m)}
                  />
                  {m.logAsk?.mode === 'asked' && (
                    <WhichProject
                      ask={m.logAsk}
                      at={m.at}
                      onPick={(project) =>
                        logAsk(m.logAsk!, {
                          title: m.logAsk!.title,
                          why: m.logAsk!.why,
                          project,
                          part: linkedThread(chat, project)
                        })
                      }
                    />
                  )}
                </Fragment>
              )
            })}
            <Offers
              chat={chat}
              msgs={msgs}
              waiting={waiting}
              onTell={(id) => setTelling((all) => [...all, id])}
              onOpen={open}
              onSendDraft={write ? sendDraft : undefined}
            />
          </div>
        </div>
        <div className={cn('pb-4', column)}>
          {write ? (
            <Composer
              key={chat.id}
              chat={chat}
              quoted={quoted}
              onClearQuote={() => setQuote(null)}
              onSend={send}
              onEditLast={() => {
                const last = shown.filter((m) => canChange(m, quotedBy(m), replyOf(m.id))).pop()
                if (last) setEditing(last.id)
              }}
              inputRef={boxRef}
            />
          ) : (
            <p className="rounded-2xl border border-border/80 bg-muted/40 px-3.5 py-3 text-sm text-muted-foreground">
              {personName(others(chat)[0] ?? '')} isn’t in {WORKSPACE.name} anymore. You can still
              read this chat.
            </p>
          )}
        </div>
      </section>
      {side && <ChatSide chat={chat} msgs={msgs} side={side} onOpen={open} />}
    </div>
  )
}

function ChatHeader({ chat, open, onToggle }: { chat: Chat; open: boolean; onToggle: () => void }) {
  // A group's windows: its name, and who else to bring in.
  const [doing, setDoing] = useState<'rename' | 'add' | null>(null)
  const other = chat.kind === 'dm' ? others(chat)[0] : undefined
  // A group lists the people still in it with you.
  const still = others(chat).filter((p) => !gone(p))
  const sub = other
    ? gone(other)
      ? notHere()
      : roleOf(other)
    : still.length
      ? [...still.map(first), 'you'].join(', ').replace(/, you$/, ' and you')
      : 'Just you'
  const who = (
    <button
      type="button"
      className="-ml-1.5 flex min-w-0 items-center gap-2 rounded-lg py-1 pr-2 pl-1.5 text-left"
    >
      <ChatFace chat={chat} size="size-6" />
      {/* One line, so the header is as tall as a page's top bar (--content-bar-h). */}
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="shrink-0 truncate text-sm font-medium hover:underline">{chat.name}</span>
        {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
      </span>
    </button>
  )
  return (
    // The list beside it is the page's top bar, so this header never needs room for the window's buttons.
    <header className="flex h-(--content-bar-h) shrink-0 items-center gap-2 border-b pr-1 pl-4 sm:pl-6">
      <div className="flex min-w-0 flex-1">
        {other ? (
          <PersonCard id={other} align="start">
            {who}
          </PersonCard>
        ) : (
          <MembersCard chat={chat} onAdd={() => setDoing('add')}>
            {who}
          </MembersCard>
        )}
      </div>
      {chat.kind === 'group' && (
        <>
          <LinkMenu chat={chat} />
          <GroupMenu
            chat={chat}
            onRename={() => setDoing('rename')}
            onAdd={() => setDoing('add')}
          />
        </>
      )}
      {/* Opens the chat's context: the decisions and artifacts it touches. */}
      <PanelToggle
        open={open}
        onOpenChange={onToggle}
        icon={<PanelRight />}
        label="Context"
        variant="outline"
      />
      {doing === 'rename' && (
        <RenameDialog
          title="Rename group"
          name={chat.name}
          maxLength={80}
          onSave={(name) => renameChat(chat, name)}
          onClose={() => setDoing(null)}
        />
      )}
      {doing === 'add' && <AddPeopleDialog chat={chat} onClose={() => setDoing(null)} />}
    </header>
  )
}

// A group's ⋯ menu: rename it, add people, or leave. A DM has none: it's you and one person.
function GroupMenu({
  chat,
  onRename,
  onAdd
}: {
  chat: Chat
  onRename: () => void
  onAdd: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 text-muted-foreground"
            aria-label={`${chat.name} options`}
          >
            <MoreHorizontal />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={onRename}>
          <Pencil />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onAdd}>
          <UserPlus />
          Add people
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => leaveChat(chat)}>
          <LogOut />
          Leave group
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// Add people to a group: anyone you can chat with who isn't in it yet. With no one left, a member
// can invite someone new. Only members invite, so with limited access there's no button.
function AddPeopleDialog({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  useDataVersion()
  const { current, setInviteOpen } = useStore()
  // Who is in the group may have changed since the chat loaded.
  useEffect(() => refreshChats(), [])
  const people = teammates().filter((id) => !chat.members.includes(id))
  const [picked, setPicked] = useState<string[]>([])
  // Someone you picked may have been added by a teammate meanwhile.
  const chosen = picked.filter((id) => people.includes(id))
  const [adding, setAdding] = useState(false)
  const add = async () => {
    setAdding(true)
    const ok = await addToChat(chat, chosen)
    setAdding(false)
    if (ok) onClose()
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <DialogContent className="flex flex-col gap-4 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add people</DialogTitle>
        </DialogHeader>
        {people.length ? (
          <PeopleList
            people={people}
            picked={chosen}
            onPick={setPicked}
            className="max-h-72 overflow-y-auto"
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {current?.limited
              ? 'Everyone you can chat with is already here.'
              : 'Everyone in this workspace is already here.'}
          </p>
        )}
        {people.length ? (
          <DialogFooter>
            <Button disabled={!chosen.length || adding} onClick={() => void add()}>
              {adding ? 'Adding…' : 'Add'}
            </Button>
          </DialogFooter>
        ) : (
          !current?.limited && (
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  onClose()
                  setInviteOpen(true)
                }}
              >
                Invite people
              </Button>
            </DialogFooter>
          )
        )}
      </DialogContent>
    </Dialog>
  )
}

// People to pick from, each with a checkbox.
function PeopleList({
  people,
  picked,
  onPick,
  className
}: {
  people: string[]
  picked: string[]
  onPick: (picked: string[]) => void
  className?: string
}) {
  return (
    <ul aria-label="People" className={cn('flex flex-col gap-0.5', className)}>
      {people.map((id) => (
        <li key={id}>
          <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/60">
            <Checkbox
              checked={picked.includes(id)}
              onCheckedChange={(on) =>
                onPick(on ? [...picked, id] : picked.filter((x) => x !== id))
              }
            />
            <PersonAvatar id={id} className="size-6" />
            <span className="min-w-0 flex-1 truncate text-sm">{personName(id)}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}

// Link a group to the threads it talks about.
function LinkMenu({ chat }: { chat: Chat }) {
  useDataVersion()
  const options = linkOptions()
  const linked = (o: Link) => chat.links.some((l) => l.project === o.project && l.part === o.part)
  const projects = [...new Set(options.map((o) => o.project))]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 text-muted-foreground"
            aria-label="Link to threads"
          >
            <Link2 />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="max-h-80 w-60 overflow-y-auto">
        {projects.map((p, i) => (
          <Fragment key={p}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              {shortName(p)}
            </DropdownMenuLabel>
            {options
              .filter((o) => o.project === p)
              .map((o) => (
                <DropdownMenuCheckboxItem
                  key={o.part}
                  checked={linked(o)}
                  onCheckedChange={(on) =>
                    setLink(chat, { project: o.project, part: o.part }, !!on)
                  }
                  closeOnClick={false}
                >
                  {o.name}
                </DropdownMenuCheckboxItem>
              ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// Days in a chat. Today is a hand-cut apricot sticky note on a loose apricot thread (Keller's pick,
// Nov 11); earlier days stay gray.
export function DayDivider({ at }: { at: string }) {
  const label = dayLabel(at)
  if (label === 'Today') {
    const thread = (
      <svg viewBox="0 0 400 8" preserveAspectRatio="none" className="h-2 flex-1" aria-hidden>
        <path
          d={WAVE}
          fill="none"
          stroke={PIGMENT.apricot}
          strokeWidth={1.5}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    )
    return (
      <div className="my-4 flex items-center gap-3 px-2 text-xs">
        {thread}
        <span className="relative -rotate-2 px-3 py-1 font-medium">
          <svg
            viewBox="0 0 64 26"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full"
            aria-hidden
          >
            <path d={NOTE} fill={PIGMENT.apricotWash} />
          </svg>
          <span className="relative">{label}</span>
        </span>
        {thread}
      </div>
    )
  }
  return (
    <div className="my-3 flex items-center gap-3 px-2 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}
// A hand-cut sticky note and a loose thread, from the brand's shapes.
const NOTE = handPath(
  [
    [0, 1],
    [64, 0],
    [63, 26],
    [1, 25]
  ],
  { seed: 7, radius: 4, wobble: 0.8 }
)
const WAVE =
  'M2 4' +
  Array.from({ length: 16 }, (_, i) => ` Q${i * 25 + 14.5} ${i % 2 ? 7 : 1} ${i * 25 + 27} 4`).join(
    ''
  )

// One message, flat: face, name and time, the quote it replies to, the text, and its cards.
// Clicking the face or name opens that person's card. `reply`: a Duet's reply to it, folded under it;
// an answered question gets a check. With `onEdit` and `onDelete`, a message of yours gets a ⋯ menu;
// `editing` puts its words in a box in place.
export function Message({
  m,
  reply,
  quoted,
  grouped,
  waiting,
  onQuote,
  onOpen,
  editing,
  onEdit,
  onSave,
  onCancel,
  onDelete
}: {
  m: ChatMsg
  reply?: ChatMsg
  quoted?: ChatMsg
  grouped: boolean
  waiting: boolean
  onQuote?: () => void
  onOpen: (to: string) => void
  editing?: boolean
  onEdit?: () => void
  onSave?: (text: string) => void
  onCancel?: () => void
  onDelete?: () => void
}) {
  const mine = !!onEdit && !!onDelete && canChange(m, quoted, reply)
  return (
    <div
      className={cn(
        'group/msg relative flex gap-3 rounded-lg px-2 py-1 hover:bg-muted/40',
        !grouped && 'mt-2',
        m.only && 'bg-muted/40'
      )}
    >
      <div className="w-8 shrink-0">
        {!grouped && (
          <PersonCard id={m.who}>
            <button type="button" aria-label={personName(m.who)} className="block rounded-full">
              <PersonAvatar id={m.who} agent={m.duet} className="size-8" />
            </button>
          </PersonCard>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        {!grouped && (
          <div className="flex items-baseline gap-2">
            <PersonCard id={m.who}>
              <button type="button" className="text-sm font-medium hover:underline">
                {nameOf(m)}
              </button>
            </PersonCard>
            <span className="text-xs text-muted-foreground tabular-nums">
              {m.sending ? 'Just now' : clockLabel(m.at)}
            </span>
            {m.only && <span className="text-xs text-muted-foreground">Only you can see this</span>}
            {reply?.from && (
              <CircleCheck
                aria-label="Answered"
                className="size-3.5 shrink-0 self-center text-muted-foreground"
              />
            )}
          </div>
        )}
        {quoted && (
          <div className="max-w-full border-l-2 pl-2 text-xs text-muted-foreground">
            <span className="font-medium">{nameOf(quoted)}</span>{' '}
            <span className="line-clamp-1 select-text">{quoted.text}</span>
          </div>
        )}
        {editing && onSave && onCancel ? (
          <EditMessage text={m.text} onSave={onSave} onCancel={onCancel} />
        ) : (
          <p className="max-w-full text-sm leading-relaxed whitespace-pre-wrap select-text">
            {withMentions(m.text)}
            {m.edited && <span className="ml-1.5 text-xs text-muted-foreground">Edited</span>}
          </p>
        )}
        {m.cards?.map((id) => (
          <DecisionCard key={id} id={id} onOpen={onOpen} />
        ))}
        {m.from && decisionById(m.from) && (
          <p className="text-xs text-muted-foreground">{fromLine(m)}</p>
        )}
        <LogUnder m={m} onOpen={onOpen} />
        <AnswerSaved m={m} quoted={quoted} onOpen={onOpen} />
        {reply && <DuetReply reply={reply} askedAt={m.at} onChange={onQuote} />}
        {waiting && (
          <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
            Waiting for you
          </span>
        )}
      </div>
      {!editing && (onQuote || mine) && (
        <div className="absolute top-1 right-1 hidden gap-0.5 rounded-md bg-background group-hover/msg:flex focus-within:flex has-[[data-popup-open]]:flex">
          {onQuote && (
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={`Quote ${nameOf(m)}`}
              title="Quote"
              onClick={onQuote}
            >
              <Reply />
            </Button>
          )}
          {mine && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground"
                    aria-label="Message options"
                    title="More"
                  >
                    <MoreHorizontal />
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuItem onClick={onEdit}>
                  <Pencil />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={onDelete}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
    </div>
  )
}

// A message's words in a box, in place. Enter saves, Shift and Enter make a new line, Esc cancels.
function EditMessage({
  text,
  onSave,
  onCancel
}: {
  text: string
  onSave: (text: string) => void
  onCancel: () => void
}) {
  const [words, setWords] = useState(text)
  const ref = useRef<HTMLTextAreaElement>(null)
  // Opens with the cursor after the last word, wherever the message is in the chat.
  useEffect(() => {
    const box = ref.current
    if (!box) return
    box.focus()
    box.setSelectionRange(box.value.length, box.value.length)
    box.scrollIntoView({ block: 'nearest' })
  }, [])
  const save = () => {
    const next = words.trim()
    if (!next) return
    if (next === text) onCancel()
    else onSave(next)
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      className="flex w-full flex-col gap-1 rounded-lg border bg-background p-1.5 transition-colors focus-within:border-ring/50"
    >
      <Textarea
        ref={ref}
        rows={1}
        value={words}
        onChange={(e) => setWords(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            save()
          }
        }}
        aria-label="Edit message"
        className="max-h-40 min-h-8 resize-none border-0 bg-transparent px-1.5 py-1.5 shadow-none focus-visible:shadow-none! focus-visible:ring-0"
      />
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" size="xs" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="xs" disabled={!words.trim()}>
          Save
        </Button>
      </div>
    </form>
  )
}

const withMentions = (text: string) =>
  text.split(/(@\w+)/).map((part, i) =>
    part.startsWith('@') ? (
      <span key={i} className="font-medium">
        {part}
      </span>
    ) : (
      part
    )
  )

// Under a Duet's answer that isn't folded under a question: whose decision it spoke from.
function fromLine(m: ChatMsg) {
  const owner = decisionById(m.from)?.owner
  return `From ${owner === ME.id ? 'your' : `${first(owner ?? m.who)}’s`} decision`
}

// A decision in a message, as its folded slip. Clicking it opens it beside the chat.
function DecisionCard({
  id,
  onOpen,
  action
}: {
  id: string
  onOpen: (to: string) => void
  action?: ReactNode
}) {
  const d = standing(id)
  if (!d) return null
  return (
    <Slip decision={d} onOpen={() => onOpen(d.id)} action={action} className="w-full max-w-md" />
  )
}

// Your answer to a teammate's question is saved as your decision the moment you send it (Keller, Dec 16): under
// your answer, on a strand like a logged decision, "Saved as your decision" and its card, in the words the
// question suggested. No message from your Bobbin.
function AnswerSaved({
  m,
  quoted,
  onOpen
}: {
  m: ChatMsg
  quoted?: ChatMsg
  onOpen: (to: string) => void
}) {
  useDataVersion()
  if (m.who !== ME.id || m.duet || !quoted?.ask) return null
  const l = duetOf(ME.id).find((x) => x.id === quoted.ask)
  const d = standing(l?.saved)
  if (!d) return null
  return (
    <Strand
      color={pigmentOf(threadOf(d.project, d.part))}
      className="flex flex-col items-start gap-1"
    >
      <span className="py-0.5 text-xs font-medium">Saved as your decision</span>
      <Slip decision={d} onOpen={() => onOpen(d.id)} className="w-full max-w-md" />
    </Strand>
  )
}

// Your Bobbin logs decisions from chats (chats-model.ts, logMessage). Under a message: the decision
// logged from it, for everyone in its project; what your Bobbin asks you about it, only for you; or,
// since you asked it to log one (@Bobbin), what it's doing until its card or its question shows.
function LogUnder({ m, onOpen }: { m: ChatMsg; onOpen: (to: string) => void }) {
  const d = standing(m.caught)
  if (d) return <LoggedBy decision={d} by={m.who} onOpen={onOpen} />
  if (m.logAsk?.mode === 'noticed') return <AskToLog ask={m.logAsk} onLog={logAsk} />
  if (m.logging) return <LogLine state={m.logging} onRetry={() => void logMessage(m.id)} />
  return null
}

// A line from a Bobbin on its strand: its face, then what it says.
function BobbinSays({ who, children }: { who: string; children: ReactNode }) {
  return (
    <span className="flex max-w-full items-center gap-2 py-0.5 text-xs">
      <PersonAvatar id={who} agent className="size-5" />
      {children}
    </span>
  )
}

// A decision your Bobbin logged from someone's message, on a strand in its thread's color like its
// replies: "Logged by your Bobbin", then its slip. It's decided the moment it's logged, so whoever
// asked can fix its words (Edit, in the decision window) or archive it when it wasn't a decision.
// Everyone else opens it to read it, or to change it there too.
export function LoggedBy({
  decision: d,
  by,
  onOpen
}: {
  decision: Decision
  // Whose message it was logged from, and so whose Bobbin logged it.
  by: string
  onOpen: (to: string) => void
}) {
  const { openDecision } = useStore()
  return (
    <Strand
      color={pigmentOf(threadOf(d.project, d.part))}
      className="flex flex-col items-start gap-1"
    >
      <BobbinSays who={by}>
        <span className="font-medium">
          Logged by {by === ME.id ? 'your Bobbin' : `${first(by)}’s Bobbin`}
        </span>
      </BobbinSays>
      <Slip
        decision={d}
        onOpen={() => onOpen(d.id)}
        className="w-full max-w-md"
        action={
          d.owner === ME.id && (
            <>
              <Button
                size="xs"
                variant="outline"
                className="bg-background"
                onClick={() => openDecision(d.id, { edit: 'title' })}
              >
                Edit
              </Button>
              <Button
                size="xs"
                variant="outline"
                className="bg-background"
                onClick={() => void archiveNow(d)}
              >
                Archive
              </Button>
            </>
          )
        }
      />
    </Strand>
  )
}

const LOGGING: Record<Logging, string> = {
  logging: 'Logging…',
  failed: 'Couldn’t log it.',
  nothing: 'Nothing to log yet.'
}

// What your Bobbin is doing since you asked it to log a decision, on a gray strand: nothing is logged.
export function LogLine({ state, onRetry }: { state: Logging; onRetry: () => void }) {
  return (
    <Strand color="var(--border)">
      <BobbinSays who={ME.id}>
        <span className="text-muted-foreground">{LOGGING[state]}</span>
        {state === 'failed' && (
          <Button size="xs" variant="outline" className="bg-background" onClick={onRetry}>
            Try again
          </Button>
        )}
      </BobbinSays>
    </Strand>
  )
}

type LogTo = { title: string; why: string; project: string; part?: string }
const listOf = (names: string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    : (names[0] ?? '')

// What your Bobbin asks under a message of yours, only for you: "Log this decision?", with the
// decision as it would log it on a small slip, on a gray strand since nothing is logged yet. Edit
// changes its words, project or thread first. With no project, you pick one before Log it. Not a
// decision takes the ask away, with Undo.
export function AskToLog({
  ask,
  onLog,
  onDismiss = dismissAsk
}: {
  ask: Ask
  onLog: (ask: Ask, to: LogTo) => Promise<boolean>
  onDismiss?: (ask: Ask) => void
}) {
  const busy = useLogging(ask.id)
  const [editing, setEditing] = useState(false)
  const [where, setWhere] = useState<{ project?: string; part?: string }>({
    project: ask.project,
    part: ask.part
  })
  const [title, setTitle] = useState(ask.title)
  const [why, setWhy] = useState(ask.why)
  const words = editing ? { title: title.trim(), why: why.trim() } : ask
  const can = !!where.project && !!words.title && !busy
  const log = () => {
    if (can)
      void onLog(ask, {
        title: words.title,
        why: words.why,
        project: where.project!,
        part: where.part
      })
  }
  const cancel = () => {
    setTitle(ask.title)
    setWhy(ask.why)
    setWhere({ project: ask.project, part: ask.part })
    setEditing(false)
  }
  const status: Status = ask.decided ? 'decided' : 'open'
  const keys = (e: React.KeyboardEvent, enter: boolean) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    } else if (
      e.key === 'Enter' &&
      (enter || e.metaKey || e.ctrlKey) &&
      !e.nativeEvent.isComposing
    ) {
      e.preventDefault()
      log()
    }
  }
  return (
    <Strand color="var(--border)" className="flex flex-col items-start gap-1">
      <BobbinSays who={ME.id}>
        <span className="shrink-0 font-medium">Log this decision?</span>
        <span className="min-w-0 truncate text-muted-foreground">Only you can see this</span>
      </BobbinSays>
      <SlipPaper size="sm" className="w-full max-w-md">
        <div className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
          {editing || !where.project ? (
            <WherePicker
              project={where.project}
              part={where.part}
              onPick={(project, part) => setWhere({ project, part })}
            />
          ) : (
            <>
              <DecisionWhere d={{ project: where.project, part: where.part ?? '' }} />
              <span className="ml-auto shrink-0">Today</span>
            </>
          )}
        </div>
        {editing ? (
          <div className="mt-2 flex flex-col gap-1.5">
            <Textarea
              autoFocus
              rows={1}
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
              onKeyDown={(e) => keys(e, true)}
              aria-label="Decision"
              placeholder="What was decided?"
              className="min-h-0 resize-none px-2.5 py-1.5 font-medium md:text-sm"
            />
            <Textarea
              rows={2}
              value={why}
              maxLength={2000}
              onChange={(e) => setWhy(e.target.value)}
              onKeyDown={(e) => keys(e, false)}
              aria-label="Reason"
              placeholder="Add a reason"
              className="min-h-0 resize-none px-2.5 py-1.5 text-xs leading-relaxed md:text-xs"
            />
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm leading-snug font-medium">{ask.title}</p>
            {ask.why && (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{ask.why}</p>
            )}
          </>
        )}
        <div className="mt-2.5 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-2 text-xs text-muted-foreground">
          <StatusIcon status={status} className="size-3.5 shrink-0" />
          <span className="font-medium text-foreground">{stateLabel(status)}</span>
          <span aria-hidden>·</span>
          <span className="min-w-0 truncate font-medium text-foreground">
            {listOf([ME.id, ...ask.deciders].map((id) => (id === ME.id ? 'You' : first(id))))}
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {editing ? (
              <Button size="xs" variant="ghost" onClick={cancel}>
                Cancel
              </Button>
            ) : (
              <>
                <Button size="xs" variant="ghost" onClick={() => onDismiss(ask)}>
                  Not a decision
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  className="bg-background"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </Button>
              </>
            )}
            <Button size="xs" disabled={!can} onClick={log}>
              {busy ? 'Logging…' : 'Log it'}
            </Button>
          </span>
        </div>
      </SlipPaper>
    </Strand>
  )
}

// Where a decision goes: a project you're in, then one of its threads or none.
export function WherePicker({
  project,
  part,
  onPick
}: {
  project?: string
  part?: string
  onPick: (project: string, part?: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="-mx-1 flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-left outline-none hover:bg-muted/60 focus-ring">
        {project ? (
          <DecisionWhere d={{ project, part: part ?? '' }} />
        ) : (
          <span className="truncate">Pick a project</span>
        )}
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {MY_PROJECTS.map((p, i) => (
          <Fragment key={p.id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onClick={() => onPick(p.id)}>
              <ProjectMark project={p.id} className="size-4" />
              <span className="truncate">{shortName(p.id)}</span>
              {project === p.id && !part && <Check className="ml-auto" />}
            </DropdownMenuItem>
            {threadsNow(p.id).map((t) => (
              <DropdownMenuItem key={t.part} className="pl-8" onClick={() => onPick(p.id, t.part)}>
                <ThreadChip projectId={p.id} part={t.part} />
                {project === p.id && part === t.part && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// You asked your Bobbin to log a decision and it couldn't tell the project, so it asks which one,
// only for you, right under your message: a button for each project you're in.
export function WhichProject({
  ask,
  at,
  onPick
}: {
  ask: Ask
  // When you asked.
  at: string
  onPick: (project: string) => Promise<boolean>
}) {
  const busy = useLogging(ask.id)
  return (
    <div className="mt-2 flex gap-3 rounded-lg bg-muted/40 px-2 py-1">
      <div className="w-8 shrink-0">
        <PersonAvatar id={ME.id} agent className="size-8" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-medium">Your Bobbin</span>
          <span className="text-xs text-muted-foreground tabular-nums">{clockLabel(at)}</span>
          <span className="text-xs text-muted-foreground">Only you can see this</span>
        </div>
        <p className="text-sm leading-relaxed">Which project?</p>
        <div className="flex flex-wrap gap-2 pb-1">
          {MY_PROJECTS.map((p) => (
            <Button
              key={p.id}
              size="xs"
              variant="outline"
              className="bg-background"
              disabled={busy}
              onClick={() => void onPick(p.id)}
            >
              <ProjectMark project={p.id} className="size-4" />
              {shortName(p.id)}
            </Button>
          ))}
        </div>
      </div>
    </div>
  )
}

// What only you see, at the bottom of the chat: a reply your Duet drafted for you to send, an open
// question of yours that answers a question once you decide it, an answer you can save as a decision,
// and what you and another owner settled.
function Offers({
  chat,
  msgs,
  waiting,
  onTell,
  onOpen,
  onSendDraft
}: {
  chat: Chat
  msgs: ChatMsg[]
  waiting: ChatMsg[]
  onTell: (decisionId: string) => void
  onOpen: (to: string) => void
  // Not in a chat you can't write in.
  onSendDraft?: (question: ChatMsg, text: string) => Promise<boolean>
}) {
  const { openDecision, clashes } = useStore()
  useDataVersion()
  const lines = duetOf(ME.id)
  const offers: ReactNode[] = []
  for (const m of waiting) {
    const l = m.ask ? lines.find((x) => x.id === m.ask) : undefined
    if (!l?.draft || l.answer || !onSendDraft) continue
    offers.push(
      <Offer key={`d-${l.id}`} text={`I drafted your reply to ${first(l.who)}.`}>
        <DraftReply
          draft={l.draft}
          from={l.draftFrom}
          to={first(l.who)}
          onOpen={onOpen}
          onSend={(text) => onSendDraft(m, text)}
        />
      </Offer>
    )
  }
  for (const m of waiting) {
    const l = m.ask ? lines.find((x) => x.id === m.ask) : undefined
    // One you archived has left every list, so it no longer answers anything.
    const open = standing(l?.decision)
    if (!l || !open || open.owner !== ME.id || open.status !== 'open') continue
    offers.push(
      <Offer
        key={`g-${l.id}`}
        text={`Your open question answers ${first(l.who)} once you decide it.`}
      >
        <DecisionCard
          id={open.id}
          onOpen={onOpen}
          action={
            <Button
              size="xs"
              onClick={() => {
                onTell(open.id)
                openDecision(open.id)
              }}
            >
              Answer
            </Button>
          }
        />
      </Offer>
    )
  }
  // An answer you wrote today. Older ones stay as they are.
  for (const m of msgs) {
    const l = m.ask ? lines.find((x) => x.id === m.ask) : undefined
    const answer = l?.answer
    // A draft sent as it was came from a decision that already answers it.
    if (!l || !answer || l.saved || answer === l.draft) continue
    const mine = msgs.filter((x) => x.who === ME.id && !x.duet && x.quote === m.id).pop()
    if (!mine || daysAgo(mine.at) !== 0) continue
    // Saved the moment you answer (Keller, Dec 16), and shown under your answer (AnswerSaved).
    offers.push(<SaveAtOnce key={`s-${l.id}`} line={l} title={answerSuggestion(l, answer)} />)
  }
  for (const m of msgs) {
    const s = m.clash ? settlingOf(chat, m) : undefined
    // Both names go on it, so the other owner is still in the project.
    if (!s?.heard || clashes[s.mine.id] || !inProjectNow(s.mine.project, s.theirs.owner)) continue
    offers.push(
      <Offer
        key={`t-${s.clashId}`}
        text={`Save what you and ${first(s.theirs.owner)} settled, with both your names.`}
      >
        <SaveAsDecision
          suggestion={suggestionOf(s)}
          onSave={(title) => settleTogether(chat, s, title)}
        />
      </Offer>
    )
  }
  return <>{offers}</>
}

// Saves your answer as your decision once, as soon as it's there to save.
const savingAnswers = new Set<string>()
function SaveAtOnce({ line, title }: { line: DuetLine; title: string }) {
  useEffect(() => {
    if (savingAnswers.has(line.id)) return
    savingAnswers.add(line.id)
    void saveAnswer(line, title).then((ok) => {
      if (!ok) savingAnswers.delete(line.id)
    })
  }, [line, title])
  return null
}

export function Offer({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="mt-2 flex gap-3 rounded-lg bg-muted/40 px-2 py-2">
      <PersonAvatar id={ME.id} agent className="size-8" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-medium">Your Bobbin</span>
          <span className="text-xs text-muted-foreground">Only you can see this</span>
        </div>
        <p className="text-sm">{text}</p>
        {children}
      </div>
    </div>
  )
}

// Your Duet's draft, yours to change, with the decision it drafted from. Sending it quotes the question.
export function DraftReply({
  draft,
  from,
  to,
  onOpen,
  onSend
}: {
  draft: string
  from?: string
  to: string
  onOpen: (to: string) => void
  onSend: (text: string) => Promise<boolean>
}) {
  const [text, setText] = useState(draft)
  const [sending, setSending] = useState(false)
  const send = async () => {
    const words = text.trim()
    if (!words || sending) return
    setSending(true)
    // Once it's sent the offer leaves; if it didn't send, the words stay to try again.
    if (!(await onSend(words))) setSending(false)
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
      className="flex w-full max-w-md flex-col gap-2"
    >
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void send()
          }
        }}
        aria-label={`Your reply to ${to}`}
        className="max-h-40 min-h-9 resize-none bg-background text-sm"
      />
      {from && <DecisionCard id={from} onOpen={onOpen} />}
      <Button type="submit" size="sm" className="self-end" disabled={!text.trim() || sending}>
        {sending ? 'Sending…' : `Send to ${to}`}
      </Button>
    </form>
  )
}

function SaveAsDecision({
  suggestion,
  onSave
}: {
  suggestion: string
  onSave: (title: string) => Promise<boolean>
}) {
  const [title, setTitle] = useState(suggestion)
  const [saving, setSaving] = useState(false)
  const save = async () => {
    setSaving(true)
    await onSave(title)
    setSaving(false)
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      className="flex w-full max-w-md items-center gap-2"
    >
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        aria-label="Decision"
        className="h-8 flex-1 bg-background text-sm"
      />
      <Button
        type="submit"
        size="sm"
        variant="outline"
        className="bg-background"
        disabled={!title.trim() || saving}
      >
        {saving ? 'Saving…' : 'Save as decision'}
      </Button>
    </form>
  )
}

// `onEditLast`: Up in an empty box changes the last thing you said.
function Composer({
  chat,
  quoted,
  onClearQuote,
  onSend,
  onEditLast,
  inputRef
}: {
  chat: Chat
  quoted?: ChatMsg
  onClearQuote: () => void
  onSend: (text: string) => Promise<boolean>
  onEditLast: () => void
  inputRef: RefObject<HTMLTextAreaElement | null>
}) {
  const [text, setText] = useState('')
  const other = others(chat)[0]
  const to = chat.kind === 'dm' ? (other && PEOPLE[other] ? first(other) : 'them') : chat.name
  // The message leaves the box at once. If it didn't save, the words come back.
  const send = () => {
    const words = text.trim()
    if (!words) return
    setText('')
    void onSend(words).then((ok) => {
      if (!ok) setText((now) => now || words)
    })
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
      className="rounded-composer bg-muted p-(--composer-pad)"
    >
      {/* The message you're replying to, as wide as it needs and no wider. */}
      {quoted && (
        <div className="mb-(--composer-pad) flex w-fit max-w-md items-start gap-3 rounded-composer-inner bg-background px-3 py-2">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Replying to {nameOf(quoted)}</p>
            <p className="truncate text-sm">{quoted.text}</p>
          </div>
          <button
            type="button"
            onClick={onClearQuote}
            aria-label="Stop replying"
            className="-mr-1 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          ref={inputRef}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            } else if (e.key === 'ArrowUp' && !text) {
              e.preventDefault()
              onEditLast()
            }
          }}
          placeholder={`Message ${to}`}
          aria-label={`Message ${to}`}
          className="max-h-40 min-h-9 resize-none border-0 bg-transparent px-1.5 py-2 shadow-none focus-visible:shadow-none! focus-visible:ring-0"
        />
        {/* Forest only once there is something to send; until then a quiet gray arrow. */}
        <Button
          type="submit"
          size="icon-sm"
          variant={text.trim() ? 'default' : 'ghost'}
          className={cn(
            'shrink-0 rounded-lg',
            !text.trim() && 'text-muted-foreground disabled:opacity-100'
          )}
          disabled={!text.trim()}
          aria-label="Send"
        >
          <ArrowUp />
        </Button>
      </div>
    </form>
  )
}

// The panel beside every chat, DM or group: the decisions and artifacts the chat touches (relatedOf).
// Decisions said or shown in the chat come first.
function ChatSide({
  chat,
  msgs,
  side,
  onOpen
}: {
  chat: Chat
  msgs: ChatMsg[]
  side: Side
  onOpen: (to?: string) => void
}) {
  // A decision opened beside the chat shows here with its thread, also before the chat touches it:
  // the one in the link, and the one you opened the chat to talk about, for that visit.
  const { openedFor } = useChatsState()
  const beside = [
    ...new Set([side.focus, openedFor?.chat === chat.id ? openedFor.what : undefined])
  ]
    .map(standing)
    .filter((d): d is Decision => !!d)
  const { said, threads } = relatedOf(chat, msgs, beside)
  // One whose thread is gone shows under its project.
  const loose = beside.filter((d) => !d.part && !said.includes(d.id))
  const artifacts = useArtifactsOf([...new Set(threads.map((t) => t.project))])
  return (
    <DockedPanel
      id="chat-context"
      label="Context"
      widthVar="--context-w"
      handleClassName="hidden lg:block"
      className="absolute inset-0 z-10 min-h-0 border-l-0 bg-background lg:static lg:w-(--panel-w) lg:border-l"
    >
      <PanelTabsHeader
        tabs={SIDE_TABS}
        value={side.tab}
        onValue={(t) => onOpen(t)}
        onClose={() => onOpen()}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {side.tab === 'decisions' && (
          <div className="flex flex-col gap-5 p-2 pt-3">
            {said.length > 0 && (
              <SideSection title="In this chat">
                {said.map((id) => (
                  <BesideDecision
                    key={id}
                    d={standing(id)!}
                    where
                    focused={id === side.focus}
                    onFocus={() => onOpen(id === side.focus ? 'decisions' : id)}
                  />
                ))}
              </SideSection>
            )}
            {threads.map((t) => {
              const rest = DECISIONS.filter(
                (d) => d.project === t.project && d.part === t.part && !said.includes(d.id)
              )
              return (
                rest.length > 0 && (
                  <SideSection key={`${t.project}/${t.part}`} title={<ThreadTitle {...t} />}>
                    {rest.map((d) => (
                      <BesideDecision
                        key={d.id}
                        d={d}
                        focused={d.id === side.focus}
                        onFocus={() => onOpen(d.id === side.focus ? 'decisions' : d.id)}
                      />
                    ))}
                  </SideSection>
                )
              )
            })}
            {loose.map((d) => (
              <SideSection key={d.id} title={shortName(d.project)}>
                <BesideDecision
                  d={d}
                  focused={d.id === side.focus}
                  onFocus={() => onOpen(d.id === side.focus ? 'decisions' : d.id)}
                />
              </SideSection>
            ))}
            {said.length === 0 && threads.length === 0 && loose.length === 0 && (
              <p className="px-2 text-sm text-muted-foreground">No decisions yet.</p>
            )}
          </div>
        )}
        {side.tab === 'artifacts' && (
          <div className="flex flex-col gap-5 p-2 pt-3">
            {threads.map((t) => {
              const list = artifacts.filter((a) => a.project === t.project && a.part === t.part)
              return (
                list.length > 0 && (
                  <SideSection key={`${t.project}/${t.part}`} title={<ThreadTitle {...t} />} cards>
                    {list.map((a) => (
                      <li key={a.id}>
                        <ArtifactRow artifact={a} reason onOpen={() => openArtifact(a.id)} />
                      </li>
                    ))}
                  </SideSection>
                )
              )
            })}
            {!threads.some((t) =>
              artifacts.some((a) => a.project === t.project && a.part === t.part)
            ) && <p className="px-2 text-sm text-muted-foreground">No artifacts yet.</p>}
          </div>
        )}
      </div>
    </DockedPanel>
  )
}

function SideSection({
  title,
  cards = false,
  children
}: {
  title: ReactNode
  // Its items are cards, with room between them (artifacts).
  cards?: boolean
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="px-2 type-label text-muted-foreground">{title}</h3>
      <ul className={cn('flex flex-col', cards && 'gap-2')}>{children}</ul>
    </section>
  )
}

// A thread's name in its pigment, linking to the thread.
function ThreadTitle({ project, part }: Link) {
  const thread = threadOf(project, part)
  return (
    <a
      href={`#/p/${project}/t/${thread.id}`}
      className="inline-flex max-w-full items-center gap-1 hover:text-foreground"
    >
      <span className="shrink-0">{shortName(project)} ·</span>
      <ThreadChip projectId={project} part={part} className="min-w-0" />
    </a>
  )
}

// A person's card, from their face or name anywhere in a chat: photo, role, email, projects together.
function PersonCard({
  id,
  align = 'start',
  children
}: {
  id: string
  align?: 'start' | 'center' | 'end'
  children: ReactElement
}) {
  return (
    <Popover>
      <PopoverTrigger render={children} />
      <PopoverContent align={align} className="w-72 p-0">
        <Profile id={id} />
      </PopoverContent>
    </Popover>
  )
}

// A group's members, from its name in the header. Each opens their card in place, and Add people
// opens its window.
function MembersCard({
  chat,
  onAdd,
  children
}: {
  chat: Chat
  onAdd: () => void
  children: ReactElement
}) {
  const [open, setOpen] = useState(false)
  const [person, setPerson] = useState<string | null>(null)
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setPerson(null)
      }}
    >
      <PopoverTrigger render={children} />
      <PopoverContent align="start" className="w-72 p-0">
        {person ? (
          <Profile id={person} onBack={() => setPerson(null)} />
        ) : (
          <Members
            chat={chat}
            onPerson={setPerson}
            onAdd={() => {
              setOpen(false)
              onAdd()
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}

function Profile({ id, onBack }: { id: string; onBack?: () => void }) {
  useDataVersion()
  const route = useRoute()
  const p = PEOPLE[id]
  const projects = MY_PROJECTS.filter((x) => x.members.includes(id))
  const open = route[0] === 'chats' ? chatById(route[1]) : undefined
  const here = open?.kind === 'dm' && open.members.includes(id)
  return (
    <div className="flex flex-col gap-4 p-4">
      {onBack && (
        <Button
          variant="ghost"
          size="xs"
          className="-mt-1 -ml-1 self-start text-muted-foreground"
          onClick={onBack}
        >
          <ArrowLeft />
          Members
        </Button>
      )}
      <div className="flex items-center gap-3">
        <PersonAvatar id={id} className="size-14 text-lg" />
        <div className="min-w-0">
          <h2 className="truncate type-heading">{personName(id)}</h2>
          {roleOf(id) && <p className="truncate text-sm text-muted-foreground">{roleOf(id)}</p>}
        </div>
      </div>
      {gone(id) && (
        <p className="text-sm text-muted-foreground">
          {first(id)} isn’t in {WORKSPACE.name} anymore.
        </p>
      )}
      {(p?.email || projects.length > 0) && (
        <ul className="flex flex-col gap-2 text-sm">
          {p?.email && (
            <li className="flex min-w-0 items-center gap-2.5">
              <Mail className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{p.email}</span>
            </li>
          )}
          {projects.length > 0 && (
            <li className="flex min-w-0 items-center gap-2.5">
              <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{projects.map((x) => shortName(x.id)).join(', ')}</span>
            </li>
          )}
        </ul>
      )}
      {/* Someone who left the workspace keeps their name on what they wrote, without a chat. */}
      {teammates().includes(id) && !here && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => void chatFor(undefined, id)}
        >
          Message
        </Button>
      )}
    </div>
  )
}

function Members({
  chat,
  onPerson,
  onAdd
}: {
  chat: Chat
  onPerson: (id: string) => void
  onAdd: () => void
}) {
  // The people in it, then you, then anyone who left the workspace.
  const rank = (id: string) => (gone(id) ? 2 : id === ME.id ? 1 : 0)
  const sorted = [...chat.members].sort((a, b) => rank(a) - rank(b))
  return (
    <ul className="flex flex-col p-2">
      {sorted.map((id) => (
        <li key={id}>
          <button
            type="button"
            onClick={() => onPerson(id)}
            className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-muted/60"
          >
            <PersonAvatar id={id} className="size-8" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">
                {personName(id)}
                {id === ME.id && <span className="text-muted-foreground"> (you)</span>}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {gone(id) ? notHere() : roleOf(id)}
              </span>
            </span>
          </button>
        </li>
      ))}
      <li>
        <button
          type="button"
          onClick={onAdd}
          className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/60"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <UserPlus className="size-4" />
          </span>
          Add people
        </button>
      </li>
    </ul>
  )
}

function BesideDecision({
  d,
  focused,
  where,
  onFocus
}: {
  d: Decision
  focused: boolean
  // "In this chat" mixes projects, so its rows say where each one lives.
  where?: boolean
  onFocus: () => void
}) {
  const { openDecision } = useStore()
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [focused])
  return (
    <li ref={ref} className={cn('rounded-md', focused && 'bg-muted')}>
      <DecisionRow
        decision={d}
        stacked
        where={!!where}
        selected={focused}
        onOpen={onFocus}
        className={cn(focused && 'bg-transparent hover:bg-transparent')}
      />
      {focused && (
        <div className="flex flex-col items-start gap-2 pr-2 pb-2.5 pl-8">
          {d.why && <p className="text-xs leading-relaxed text-muted-foreground">{d.why}</p>}
          {d.tool && <p className="text-xs text-muted-foreground">From {d.tool}</p>}
          <div className="flex gap-2">
            <Button
              size="xs"
              variant="outline"
              className="bg-background"
              onClick={() => openDecision(d.id)}
            >
              Open
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}

// New chat: pick people, anyone you can see in the workspace. One person is a DM; a name, a link
// or more people make a group.
function NewChatDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  useDataVersion()
  const { current, setInviteOpen } = useStore()
  const people = teammates()
  // With no one to pick, the way to someone to chat with is to invite them. Only members invite,
  // so with limited access there's no button.
  const canInvite = !!current && !current.limited
  const [picked, setPicked] = useState<string[]>([])
  const [name, setName] = useState('')
  const [links, setPickedLinks] = useState<Link[]>([])
  const [starting, setStarting] = useState(false)
  const options = linkOptions()
  const has = (o: Link) => links.some((l) => l.project === o.project && l.part === o.part)
  const toggleLink = (o: Link) =>
    setPickedLinks(
      has(o)
        ? links.filter((l) => !(l.project === o.project && l.part === o.part))
        : [...links, { project: o.project, part: o.part }]
    )
  const close = (o: boolean) => {
    onOpenChange(o)
    if (!o) {
      setPicked([])
      setName('')
      setPickedLinks([])
    }
  }
  const start = async () => {
    setStarting(true)
    const id = await makeChat(
      picked,
      picked.length === 1 && links.length ? name || PEOPLE[picked[0]]?.name || '' : name,
      links
    )
    setStarting(false)
    if (!id) return
    close(false)
    navigate(`/chats/${id}`)
  }
  return (
    <Dialog open={open} onOpenChange={(o) => close(o)}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New chat</DialogTitle>
        </DialogHeader>
        {people.length === 0 ? (
          <Empty className="py-4">
            <EmptyHeader>
              <Illo name="no-chats" className="mb-3 h-28" />
              <EmptyTitle>No one to chat with yet</EmptyTitle>
              <EmptyDescription>You can chat with anyone in this workspace.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
            <PeopleList people={people} picked={picked} onPick={setPicked} />
            {picked.length > 0 && (
              <>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={picked.length > 1 ? picked.map(first).join(', ') : 'Name'}
                  aria-label="Group name"
                />
                <section aria-label="Link to threads" className="flex flex-col gap-1">
                  <h3 className="px-2 type-label text-muted-foreground">Link to threads</h3>
                  {[...new Set(options.map((o) => o.project))].map((p) => (
                    <div key={p} className="flex flex-col">
                      <span className="px-2 pt-1 text-xs text-muted-foreground">
                        {shortName(p)}
                      </span>
                      {options
                        .filter((o) => o.project === p)
                        .map((o) => (
                          <label
                            key={o.part}
                            className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1 hover:bg-muted/60"
                          >
                            <Checkbox checked={has(o)} onCheckedChange={() => toggleLink(o)} />
                            <span className="text-sm">{o.name}</span>
                          </label>
                        ))}
                    </div>
                  ))}
                </section>
              </>
            )}
          </div>
        )}
        {people.length > 0 ? (
          <DialogFooter>
            <Button disabled={!picked.length || starting} onClick={() => void start()}>
              {starting ? 'Starting…' : 'Start chat'}
            </Button>
          </DialogFooter>
        ) : (
          canInvite && (
            <DialogFooter>
              <Button
                onClick={() => {
                  close(false)
                  setInviteOpen(true)
                }}
              >
                Invite people
              </Button>
            </DialogFooter>
          )
        )}
      </DialogContent>
    </Dialog>
  )
}
