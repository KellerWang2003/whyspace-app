import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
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
import { CANT_ANSWER, useAsked, useConversation } from '@/components/app/conversation'
import { RenameDialog } from '@/components/app/rename-dialog'
import { Illo } from '@/components/brand/illo/pieces'
import { navigate, useRoute } from '@/lib/router'
import { ME, switchWorkspace } from '@/lib/workspace'
import { ContentBar } from './content-bar'
import { DuetFaceMaker } from './duet-avatar'
import { PIGMENT_HEX, useDuetFace } from './duet-face'
import { DoneButton, DoneFull, DonePanel } from './done-for-you'
import { setDone, useDone } from './decided-state'
import {
  deleteDuetChat,
  duetChatElsewhere,
  lastDuetChat,
  loadDuetChats,
  refreshDuetChats,
  renameDuetChat,
  setLastDuetChat,
  titleOf,
  useDuetChats,
  useDuetChatsState,
  type DuetChat as Chat
} from './duet-state'

// The Duet tab (Keller, Nov 23, option A): one column, your chat with your Duet. The page's top bar says "Duet ›" and
// the chat's name, and that name opens the list of your chats, with search. Beside it: a new chat, and the ⋯ for the
// chat and your Duet. Done for you docks at the right like the Library, opened and closed from its button at the
// bar's right. #/duet is a new chat and #/duet/<id> one you've had. #/duet/decided, once a page of its own, opens the
// panel. Questions your Duet couldn't answer wait in Today, the one place for what needs you, so #/duet/waiting goes
// there.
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
    <AppShell crumbs={[{ label: 'Duet' }, ...(title ? [{ label: title }] : [])]}>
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

// The page's top bar: "Duet ›", the chat's name (the chat picker) and a new chat, then at the right the ⋯ and
// Done for you (Keller, Nov 23: the ⋯ sits just left of it).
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
      {/* "Duet" keeps its room in a narrow window; the chat's name gives way first. */}
      <span className="shrink-0 px-1">Duet</span>
      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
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
            aria-label="Your chats with your Duet"
            className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-accent"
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
          <p className="p-3 text-sm text-muted-foreground" role="status">
            Loading…
          </p>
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
  // Every new chat opens on your Duet, wearing its face color.
  const face = useDuetFace(ME.id)
  const scrollRef = useRef<HTMLDivElement>(null)
  const count = convo.msgs.length
  // After a question it couldn't answer, the two things it can show are a tap away.
  const lastSaid = convo.msgs[count - 1]
  const stuck = lastSaid?.who === 'ai' && lastSaid.text === CANT_ANSWER
  // A chat opens on its newest message, then follows each new one, and the answer that takes the
  // place of "Thinking".
  const opened = useRef(false)
  const answered = !lastSaid?.thinking
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !count) return
    el.scrollTo({ top: el.scrollHeight, behavior: opened.current ? 'smooth' : 'auto' })
    opened.current = true
  }, [count, answered])

  if (id && !chat) {
    if ((!s.rows && s.status !== 'error') || elsewhere)
      return (
        <p className="p-6 text-sm text-muted-foreground sm:p-8" role="status">
          Loading…
        </p>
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
                <EmptyTitle>Your chats with your Duet didn’t load.</EmptyTitle>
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
              {stuck && (
                <Jumpstarts
                  jumpstarts={convo.suggestions}
                  onSend={(q) => void convo.send(q)}
                  className="-mx-2.5 -mt-3"
                />
              )}
            </div>
          ) : (
            <>
              <Illo
                name="meet-duet"
                duet={PIGMENT_HEX[face.pigment]}
                className="mx-auto mt-auto h-40"
              />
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
      <div className="mx-auto w-full max-w-3xl px-6 pb-6 sm:px-8">
        <Composer
          placeholder={convo.hasMsgs ? 'Reply…' : 'How can I help?'}
          onSend={convo.send}
          busy={convo.busy}
        />
      </div>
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
              aria-label={chat ? 'Chat and Duet options' : 'Duet options'}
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
            Duet settings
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
            <DialogTitle>Your Duet</DialogTitle>
            <DialogDescription className="sr-only">
              Choose your Duet’s color, shape, eyes and mouth.
            </DialogDescription>
          </DialogHeader>
          <DuetFaceMaker className="pt-2" />
        </DialogContent>
      </Dialog>
    </>
  )
}
