import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  MoreHorizontal,
  Pencil,
  Settings2,
  Smile,
  SquarePen,
  Trash2
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { AppShell } from '@/components/app/app-shell'
import { Composer, Greeting, Jumpstarts, Messages } from '@/components/app/ask-whyspace'
import { useAsked, useConversation } from '@/components/app/conversation'
import { RenameDialog } from '@/components/app/rename-dialog'
import { Illo } from '@/components/brand/illo/pieces'
import { MAX_QUESTION } from '@/lib/data'
import { navigate, useRoute } from '@/lib/router'
import {
  ME,
  WORKSPACE,
  creditsResetDay,
  creditsUsedPercent,
  firstName,
  switchWorkspace,
  type Credits
} from '@/lib/workspace'
import { ContentBar } from './content-bar'
import { DuetFaceMaker } from './duet-avatar'
import { DoneButton, DoneFull, DonePanel } from './done-for-you'
import { setDone, useDone } from './decided-state'
import {
  deleteDuetChat,
  duetChatElsewhere,
  keepDraft,
  lastDuetChat,
  loadDuetChats,
  refreshDuetChats,
  renameDuetChat,
  setLastDuetChat,
  takeGivenBack,
  titleOf,
  useDuetChats,
  useDuetChatsState,
  useGivenBack,
  type DuetChat as Chat
} from './duet-state'
import { Bloom } from '@/components/brand/bloom'
import { Skeleton } from '@/components/ui/skeleton'
import { Conversation } from '@/app/opening-skeleton'

// The Duet tab (Keller, Nov 23, option A): one column, your chat with your Duet. The page's top bar says "Duet ›" and
// the chat's name, and that name opens the list of your chats, with search. Beside it: a new chat, and the ⋯ for the
// chat and your Duet. Done for you docks at the right like the Library, opened and closed from its button at the
// bar's right. #/duet is a new chat and #/duet/<id> one you've had. #/duet/decided, once a page of its own, opens the
// panel. Questions your Duet couldn't answer wait in Today, the one place for what needs you, so #/duet/waiting goes
// there.
// Your Duet answers from the decisions and docs you can see, and Claude writes the answer: the line under the box
// says so. When the owner turned AI off for the workspace, the box gives way to a line that says that instead.
const PAGES = ['decided', 'waiting']

export function DuetPage({ view }: { view?: string }) {
  const chat = useDuetChats().find((c) => c.id === view)
  const done = useDone()
  useEffect(() => {
    if (view === 'waiting') window.location.replace('#/today')
    if (view === 'decided') {
      setDone({ open: true })
      const last = lastDuetChat()
      window.location.replace(last ? `#/duet/${last}` : '#/duet')
    }
  }, [view])
  // Opening the tab picks up chats from your other devices.
  useEffect(() => refreshDuetChats(), [])
  // The rail's tab comes back to the chat you had open, or to the new one.
  useEffect(() => {
    if (!view || !PAGES.includes(view)) setLastDuetChat(view)
  }, [view])
  const title = chat ? titleOf(chat) : undefined
  return (
    <AppShell crumbs={[{ label: 'Bobbin' }, ...(title ? [{ label: title }] : [])]}>
      <div className="flex min-h-0 flex-1">
        {/* Expanded, Done for you takes the whole page; its shrink button puts it back at the side. */}
        {done.open && done.full ? (
          <DoneFull />
        ) : (
          <>
            <div className="flex min-w-0 flex-1 flex-col">
              <DuetBar chat={chat} />
              {view && PAGES.includes(view) ? null : <DuetChat key={view ?? 'new'} id={view} />}
            </div>
            {done.open && <DonePanel />}
          </>
        )}
      </div>
    </AppShell>
  )
}

// The page's top bar: the chat's name (the chat picker) and a new chat, then at the right the ⋯ and Done for you
// (Keller, Nov 23: the ⋯ sits just left of it). No "Duet ›" before the name: the nav already says where you are
// (Keller, Nov 24).
export function DuetBar({ chat }: { chat?: Chat }) {
  return (
    <ContentBar
      crumbs={[]}
      actions={
        <>
          <DuetMenu chat={chat} />
          <DoneButton />
        </>
      }
    >
      <ChatPicker chat={chat} />
      <Button
        variant="ghost"
        size="icon-sm"
        className="shrink-0 text-muted-foreground"
        aria-label="New chat"
        onClick={() => navigate('/duet')}
      >
        <SquarePen />
      </Button>
    </ContentBar>
  )
}

// The chat's name in the top bar, which opens your chats with your Duet: search on top, then the latest first, a
// check on the one that's open.
function ChatPicker({ chat }: { chat?: Chat }) {
  const [open, setOpen] = useState(false)
  const s = useDuetChatsState()
  const past = useDuetChats().filter((c) => c.msgs.length)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="Your chats with your Bobbin"
            className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 outline-none hover:bg-accent focus-ring data-popup-open:bg-accent"
          >
            <span className="truncate">{chat ? titleOf(chat) : 'New chat'}</span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
        }
      />
      <PopoverContent align="start" className="w-80 p-0">
        {s.rows ? (
          <Command>
            <CommandInput placeholder="Search chats" />
            <CommandList>
              <CommandEmpty>{past.length ? 'No chats match.' : 'No chats yet.'}</CommandEmpty>
              {past.length > 0 && (
                <CommandGroup heading="Recent">
                  {past.map((c) => (
                    <CommandItem
                      key={c.id}
                      value={c.id}
                      keywords={[titleOf(c)]}
                      onSelect={() => {
                        setOpen(false)
                        navigate(`/duet/${c.id}`)
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">{titleOf(c)}</span>
                      {c.id === chat?.id && <Check className="ml-auto" />}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        ) : s.status === 'error' ? (
          <div className="flex flex-col items-start gap-2 p-3" role="alert">
            <p className="text-sm text-muted-foreground">Your chats didn’t load.</p>
            <Button variant="outline" size="xs" onClick={() => void loadDuetChats()}>
              Try again
            </Button>
          </div>
        ) : (
          <Bloom role="status" aria-label="Loading chats" className="flex flex-col gap-3 p-3">
            <Skeleton className="h-2.5 w-3/4 rounded-full" />
            <Skeleton className="h-2.5 w-1/2 rounded-full" />
            <Skeleton className="h-2.5 w-2/3 rounded-full" />
          </Bloom>
        )}
      </PopoverContent>
    </Popover>
  )
}

// The open chat. A new one has no header: just the greeting and a few ways in.
function DuetChat({ id }: { id?: string }) {
  const s = useDuetChatsState()
  const chat = useDuetChats().find((c) => c.id === id)
  // A link to a chat in another of your workspaces opens that workspace.
  const elsewhere = chat ? undefined : duetChatElsewhere(id)
  useEffect(() => {
    if (elsewhere) switchWorkspace(elsewhere)
  }, [elsewhere])
  const convo = useConversation(id)
  // A question asked from a decision that got no answer comes back to the box, to ask again. So does
  // what you typed in a new chat while its first answer was on its way.
  const given = useGivenBack(id)
  const onDraft = useCallback((words: string) => keepDraft(id, words), [id])
  const scrollRef = useRef<HTMLDivElement>(null)
  const count = convo.msgs.length
  // A chat opens on its newest message, then follows each new one, the answer as its words
  // arrive, and what it cites once it's whole.
  const lastSaid = convo.msgs[count - 1]
  const opened = useRef(false)
  const answered = !lastSaid?.thinking
  const written = lastSaid?.thinking ? lastSaid.text.length : 0
  const reading = lastSaid?.reading ?? lastSaid?.changing
  // A change your Bobbin suggested to a Drive file shows under its answer once the answer is saved.
  const changes = lastSaid?.changes?.length ?? 0
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !count) return
    // Words that arrive a few at a time follow at once; a smooth scroll would never catch up.
    el.scrollTo({
      top: el.scrollHeight,
      behavior: opened.current && !written ? 'smooth' : 'auto'
    })
    opened.current = true
  }, [count, answered, written, reading, changes])

  if (id && !chat) {
    if ((!s.rows && s.status !== 'error') || elsewhere)
      return (
        <Bloom role="status" aria-label="Loading chat">
          <Conversation />
        </Bloom>
      )
    return (
      <div className="p-6 sm:p-8">
        <Empty className="border border-dashed py-16">
          <EmptyHeader>
            <Illo name="went-wrong" className="mb-3 h-20" />
            {s.rows ? (
              <EmptyTitle>This chat isn’t here anymore</EmptyTitle>
            ) : (
              <>
                <EmptyTitle>Your chats with your Bobbin didn’t load.</EmptyTitle>
                {s.error && <EmptyDescription>{s.error}</EmptyDescription>}
              </>
            )}
          </EmptyHeader>
          <EmptyContent>
            {s.rows ? (
              <Button variant="outline" size="sm" onClick={() => navigate('/duet')}>
                New chat
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={() => void loadDuetChats()}>
                Try again
              </Button>
            )}
          </EmptyContent>
        </Empty>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col p-6 sm:p-8">
          {convo.hasMsgs ? (
            <div className="space-y-5" aria-live="polite">
              <Messages msgs={convo.msgs} />
            </div>
          ) : (
            <>
              <Illo name="meet-duet" className="mx-auto mt-auto h-40" />
              <Greeting className="mb-auto pt-4 pb-16" />
              <Jumpstarts
                jumpstarts={convo.jumpstarts}
                onSend={(q) => void convo.send(q)}
                className="-mx-2.5"
              />
            </>
          )}
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl px-6 pb-4 sm:px-8">
        {!WORKSPACE.aiOn ? (
          <AiOff />
        ) : !WORKSPACE.answersOn ? (
          <OutOfCredits />
        ) : (
          <>
            <Composer
              placeholder="Ask your Bobbin, or tell it what you decided"
              onSend={convo.send}
              busy={convo.busy}
              max={MAX_QUESTION}
              tooLong={TOO_LONG}
              given={given}
              onGiven={takeGivenBack}
              onDraft={onDraft}
              note={creditsNote(WORKSPACE.credits)}
            />
            <p className="pt-2 text-center text-xs text-muted-foreground">{WRITTEN_BY}</p>
          </>
        )}
      </div>
    </div>
  )
}

const TOO_LONG = `A question holds up to ${MAX_QUESTION.toLocaleString('en-US')} characters.`
// Who writes the answers and what from, under the box (the AI plan: people are told).
export const WRITTEN_BY =
  'Your Bobbin’s answers are written by Claude, from the decisions and docs you can see.'

// The owner turned AI off for the workspace, so your Duet can't answer. The box gives way to a line
// that says so and who can turn it on; the owner gets the way there. The two starting points
// above still work: the app answers those itself.
export function AiOff() {
  const owner = !!ME.id && WORKSPACE.ownerId === ME.id
  const theirs = firstName(WORKSPACE.ownerId)
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-dashed px-4 py-3 text-sm text-muted-foreground"
    >
      <p className="min-w-0 flex-1 basis-64">
        AI is off for {WORKSPACE.name}, so your Bobbin can’t answer questions.
        {!owner && ` ${theirs || 'The owner'} can turn it on in Settings.`}
      </p>
      {owner && (
        <Button variant="outline" size="sm" onClick={() => navigate('/settings/workspace')}>
          Turn on in Settings
        </Button>
      )}
    </div>
  )
}

// The line in the box's corner once the team has used 90% of the month's AI credits (Keller, Dec 5:
// say the number, plainly).
const creditsNote = (credits: Credits | null): string | undefined =>
  credits?.state === 'low'
    ? `Your team has used ${creditsUsedPercent(credits)}% of this month’s AI credits.`
    : undefined

// The workspace has used this month's AI credits, so your Bobbin can't answer until they start
// again. The box gives way to a line that says when; the owner also gets the way to the plan. The
// starting points above stay, since the app answers those itself.
export function OutOfCredits() {
  const owner = !!ME.id && WORKSPACE.ownerId === ME.id
  const credits = WORKSPACE.credits
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-dashed px-4 py-3 text-sm text-muted-foreground"
    >
      <p className="min-w-0 flex-1 basis-64">
        {credits
          ? `Your team is out of AI credits until ${creditsResetDay(credits)}.`
          : 'Your team is out of AI credits for this month.'}
      </p>
      {owner && (
        <Button variant="outline" size="sm" onClick={() => navigate('/settings/plan')}>
          See plan
        </Button>
      )}
    </div>
  )
}

// There's no corner panel: "Ask Duet" anywhere else (on a decision) lands in a chat with your Duet
// and opens the Duet tab. One listener for the whole app, on every page. Ask Duet on a decision
// starts a new chat; anything else joins the chat that's open, or the one open last.
export function DuetListener() {
  const [first, second] = useRoute()
  const open = first === 'duet' && second && !PAGES.includes(second) ? second : undefined
  useAsked(() => open ?? lastDuetChat())
  return null
}

// The ⋯ beside the chat's name: rename or delete the open chat, change your Duet's face in the "Your Duet" face maker,
// or open Settings › Duet.
function DuetMenu({ chat }: { chat?: Chat }) {
  const [faceOpen, setFaceOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground"
              aria-label={chat ? 'Chat and Bobbin options' : 'Bobbin options'}
            >
              <MoreHorizontal />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-48">
          {chat && (
            <>
              <DropdownMenuItem onClick={() => setRenaming(true)}>
                <Pencil />
                Rename chat
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => deleteDuetChat(chat)}>
                <Trash2 />
                Delete chat
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={() => setFaceOpen(true)}>
            <Smile />
            Change face
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate('/settings/duet')}>
            <Settings2 />
            Bobbin settings
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {renaming && chat && (
        <RenameDialog
          title="Rename chat"
          name={titleOf(chat)}
          maxLength={120}
          onSave={(title) => renameDuetChat(chat, title)}
          onClose={() => setRenaming(false)}
        />
      )}
      <Dialog open={faceOpen} onOpenChange={setFaceOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Your Bobbin</DialogTitle>
            <DialogDescription className="sr-only">
              Choose your Bobbin’s color, shape, eyes and mouth.
            </DialogDescription>
          </DialogHeader>
          <DuetFaceMaker className="pt-2" />
        </DialogContent>
      </Dialog>
    </>
  )
}
