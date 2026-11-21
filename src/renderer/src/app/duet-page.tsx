import { useEffect, useRef, useState, type ReactElement } from 'react'
import {
  MessageCircleCheck,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings2,
  Smile,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from '@/components/ui/empty'
import { SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem } from '@/components/ui/sidebar'
import { AppShell } from '@/components/app/app-shell'
import { Composer, Greeting, Jumpstarts, Messages } from '@/components/app/ask-whyspace'
import { CANT_ANSWER, useAsked, useConversation } from '@/components/app/conversation'
import { PersonAvatar } from '@/components/app/person'
import { RenameDialog } from '@/components/app/rename-dialog'
import { Illo } from '@/components/brand/illo/pieces'
import { navigate, useRoute } from '@/lib/router'
import { ME, switchWorkspace } from '@/lib/workspace'
import { DuetAvatar, DuetFaceMaker } from './duet-avatar'
import { PIGMENT_HEX, useDuetFace } from './duet-face'
import { DuetDecided } from './duet-lines'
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

// The Duet tab, a tab of its own: your chats with your Duet, listed beside the rail with Decided for
// you (#/duet/decided) pinned on top. #/duet is a new chat and #/duet/<id> one you've had; each can
// be renamed and deleted from its ⋯. Questions your Duet couldn't answer wait in Today, the one
// place for what needs you, so #/duet/waiting goes there.
const PAGES = ['decided', 'waiting']

export function DuetPage({ view }: { view?: string }) {
  const chat = useDuetChats().find((c) => c.id === view)
  useEffect(() => {
    if (view === 'waiting') window.location.replace('#/today')
  }, [view])
  // Opening the tab picks up chats from your other devices.
  useEffect(() => refreshDuetChats(), [])
  // The rail's tab comes back to the chat you had open, or to the new one.
  useEffect(() => {
    if (!view || !PAGES.includes(view)) setLastDuetChat(view)
  }, [view])
  const title = view === 'decided' ? 'Decided for you' : chat ? titleOf(chat) : undefined
  return (
    <AppShell crumbs={[{ label: 'Duet' }, ...(title ? [{ label: title }] : [])]}>
      {view === 'decided' ? <DuetDecided /> : <DuetChat key={view ?? 'new'} id={view} />}
    </AppShell>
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
      {convo.hasMsgs && (
        <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4 sm:px-6">
          <PersonAvatar id={ME.id} agent className="size-8" />
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">
            {titleOf(chat ?? { msgs: convo.msgs })}
          </h1>
          {chat && (
            <ChatMenu
              chat={chat}
              trigger={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 text-muted-foreground"
                  aria-label="Chat options"
                >
                  <MoreHorizontal />
                </Button>
              }
            />
          )}
        </header>
      )}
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

// The list beside the rail: Decided for you pinned on top, then your chats, latest first.
// nested: the list opens under the Duet row of the main nav (app/main-nav.tsx), its header being that row.
export function DuetPanel({ route, nested }: { route: string[]; nested?: boolean }) {
  const s = useDuetChatsState()
  const past = useDuetChats().filter((c) => c.msgs.length)
  return (
    <div className={nested ? '[&_[data-sidebar=menu-sub-button]]:pl-(--nav-thread-indent) flex flex-col' : 'p-2'}>
      {/* Your Duet's face sits on the rail's Duet tab, so the title here is just the word. */}
      <div
        className={
          nested
            ? 'flex h-(--nav-row-h) shrink-0 items-center gap-1 rounded-lg pr-1 pl-2.5 text-sm'
            : 'mb-3 flex h-9 items-center gap-1 pr-1 pl-3'
        }
      >
        {nested && (
          <span className="mr-1.5 flex size-5 shrink-0 items-center justify-center">
            <DuetAvatar owner={ME.id} className="size-5" />
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-sm font-medium">Duet</span>
        <button
          type="button"
          onClick={() => navigate('/duet')}
          aria-label="New chat"
          className="flex size-6 items-center justify-center rounded-md hover:bg-sidebar-accent"
        >
          <Plus className="size-4" />
        </button>
        <DuetMenu />
      </div>
      <SidebarMenuSub className="mx-0 translate-x-0 border-l-0 px-0">
        <SidebarMenuSubItem>
          <SidebarMenuSubButton
            isActive={route[1] === 'decided'}
            className="h-8"
            render={
              <a href="#/duet/decided">
                <MessageCircleCheck />
                <span className="min-w-0 flex-1 truncate">Decided for you</span>
              </a>
            }
          />
        </SidebarMenuSubItem>
      </SidebarMenuSub>
      {past.length > 0 && <div className="mx-2 my-2 h-px bg-sidebar-border" />}
      <SidebarMenuSub aria-label="Chats" className="mx-0 translate-x-0 border-l-0 px-0">
        {past.map((c) => (
          <SidebarMenuSubItem key={c.id}>
            <SidebarMenuSubButton
              isActive={route[1] === c.id}
              className="h-8"
              render={
                <a href={`#/duet/${c.id}`}>
                  {/* The name makes room for the ⋯ that shows on the row. */}
                  <span className="min-w-0 flex-1 truncate group-focus-within/menu-sub-item:pr-5 group-hover/menu-sub-item:pr-5 group-has-[[data-popup-open]]/menu-sub-item:pr-5">
                    {titleOf(c)}
                  </span>
                </a>
              }
            />
            <ChatMenu
              chat={c}
              side="right"
              trigger={
                <button
                  type="button"
                  aria-label={`${titleOf(c)} options`}
                  className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-sidebar-foreground opacity-0 group-hover/menu-sub-item:opacity-100 hover:bg-sidebar-accent focus-visible:opacity-100 data-popup-open:opacity-100"
                >
                  <MoreHorizontal className="size-3.5" />
                </button>
              }
            />
          </SidebarMenuSubItem>
        ))}
      </SidebarMenuSub>
      {!s.rows &&
        (s.status === 'error' ? (
          <div className="mt-2 flex flex-col items-start gap-1.5 px-2" role="alert">
            <p className="text-sm text-muted-foreground">Your chats didn’t load.</p>
            <Button variant="outline" size="xs" onClick={() => void loadDuetChats()}>
              Try again
            </Button>
          </div>
        ) : (
          <p className="mt-2 px-2 text-sm text-muted-foreground" role="status">
            Loading…
          </p>
        ))}
    </div>
  )
}

// A chat's ⋯ menu, on its row in the list and in its header: rename it, or delete it.
function ChatMenu({
  chat,
  trigger,
  side
}: {
  chat: Chat
  trigger: ReactElement
  side?: 'right' | 'bottom'
}) {
  const [renaming, setRenaming] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger} />
        <DropdownMenuContent side={side} align={side ? 'start' : 'end'} className="w-40">
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => deleteDuetChat(chat)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {renaming && (
        <RenameDialog
          title="Rename chat"
          name={titleOf(chat)}
          maxLength={120}
          onSave={(title) => renameDuetChat(chat, title)}
          onClose={() => setRenaming(false)}
        />
      )}
    </>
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

// The Duet's ⋯ menu: change your Duet's face in the "Your Duet" face maker, or open Settings › Duet.
function DuetMenu() {
  const [faceOpen, setFaceOpen] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label="Duet options"
              className="flex size-6 items-center justify-center rounded-md hover:bg-sidebar-accent"
            >
              <MoreHorizontal className="size-4" />
            </button>
          }
        />
        <DropdownMenuContent side="right" align="start" className="w-48">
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
