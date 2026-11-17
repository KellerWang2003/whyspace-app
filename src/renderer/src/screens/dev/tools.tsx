import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ToolLogo } from '@/components/app/tool-logo'
import { Pair, ProviderTile } from '@/components/app/tool-pair'
import { ChatCard } from '@/app/chat-summary'
import { chatSummaries, useChatSummaries } from '@/app/chat-summary-model'
import { connectedTools, type ConnectedTool, type ToolSignIn } from '@/lib/data'
import { PROVIDERS, UNNAMED_TOOL, type Provider } from '@/lib/tools'
import { ME } from '@/lib/workspace'
import { ConnectDialog, ManageDialog } from '@/screens/account'
import { AllowRequest } from '@/screens/allow-tool'
import { Group, Row, Specimen } from './kit'

// What connecting an AI tool adds, each one the piece the app renders: a tool's mark, the dialogs
// on Settings › Connectors, the request on the allow page, and the summary card on Today. These
// aren't on the wireframe's design system page: the app needed them to connect real tools.

const nothing = () => undefined

export function ToolsSection() {
  return (
    <>
      <Group
        title="Marks"
        note="A tool keeps its own colors. One Whyspace can’t name gets the spark."
      >
        <Row>
          <Specimen name="ToolLogo" className="gap-4">
            {['Claude', 'ChatGPT', UNNAMED_TOOL].map((tool) => (
              <ToolLogo key={tool} tool={tool} className="size-5" />
            ))}
          </Specimen>
          <Specimen name="ProviderTile" className="gap-3">
            {PROVIDERS.map((p) => (
              <ProviderTile key={p.name} name={p.name} />
            ))}
          </Specimen>
          <Specimen name="Pair">
            <Pair name="Claude" />
          </Specimen>
        </Row>
      </Group>
      <Dialogs />
      <Group
        title="Allow a tool"
        note="The page Claude or ChatGPT opens when you add Whyspace to it"
      >
        <Row>
          <Specimen name="AllowRequest" note="Claude, at Anthropic’s own address" className="w-80">
            <AllowRequest
              className="min-h-0 p-0"
              asking={{ from: 'maker', name: 'Claude', maker: 'Anthropic' }}
              account={ME}
              onAllow={nothing}
              onCancel={nothing}
              onSwitch={nothing}
            />
          </Specimen>
          <Specimen
            name="AllowRequest"
            note="An app on this computer, when Whyspace isn’t answering"
            className="w-80"
          >
            <AllowRequest
              className="min-h-0 p-0"
              asking={{ from: 'this-computer', name: UNNAMED_TOOL }}
              account={{ email: ME.email }}
              problem="Whyspace isn’t answering. Check your internet connection, then try again."
              onAllow={nothing}
              onCancel={nothing}
              onSwitch={nothing}
            />
          </Specimen>
        </Row>
      </Group>
      <Group
        title="Summary card"
        note="Today, for each chat that logged decisions. Confirm, Remove and Done act as they do there."
      >
        <SummaryCards />
      </Group>
    </>
  )
}

// Connect and Manage, as Settings › Connectors opens them. Connect also as it reads while
// Whyspace's sign-in for AI tools is switched off. Manage needs a tool you connected.
function Dialogs() {
  const [connecting, setConnecting] = useState<Provider | null>(null)
  const [signIn, setSignIn] = useState<ToolSignIn>('on')
  const [tools, setTools] = useState<ConnectedTool[]>([])
  const [managing, setManaging] = useState<ConnectedTool | null>(null)
  useEffect(() => {
    let live = true
    connectedTools().then(
      (found) => live && setTools(found),
      () => undefined
    )
    return () => {
      live = false
    }
  }, [])
  const tool = tools[0]
  return (
    <Group title="Connect and manage" note="Settings › Connectors">
      <Row>
        {PROVIDERS.map((p) => (
          <Specimen key={p.name} name="ConnectDialog">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSignIn('on')
                setConnecting(p)
              }}
            >
              Connect {p.name}
            </Button>
          </Specimen>
        ))}
        <Specimen name="ConnectDialog" note="Connecting isn’t switched on yet">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSignIn('off')
              setConnecting(PROVIDERS[0])
            }}
          >
            Connect {PROVIDERS[0].name}
          </Button>
        </Specimen>
        <Specimen name="ManageDialog" note={tool ? undefined : 'Needs a tool you connected.'}>
          <Button variant="outline" size="sm" disabled={!tool} onClick={() => setManaging(tool)}>
            Manage {tool?.name ?? 'a tool'}
          </Button>
        </Specimen>
      </Row>
      <ConnectDialog
        provider={connecting}
        signIn={signIn}
        onOpenChange={(o) => !o && setConnecting(null)}
      />
      <ManageDialog
        tool={managing}
        onOpenChange={(o) => !o && setManaging(null)}
        onDisconnected={() => {
          setTools((all) => all.filter((t) => t.client_id !== managing?.client_id))
          setManaging(null)
        }}
      />
    </Group>
  )
}

// Your two newest chats, also ones you already put away, so the card shows here after Done.
function SummaryCards() {
  const { done, remove } = useChatSummaries()
  const chats = chatSummaries(true).slice(0, 2)
  const [picked, setPicked] = useState<string | null>(null)
  if (!chats.length)
    return (
      <p className="type-caption text-muted-foreground">
        Needs a chat with an AI tool that logged a decision.
      </p>
    )
  const open = picked ?? chats[0].id
  return (
    <ul className="flex max-w-3xl flex-col">
      {chats.map((chat) => (
        <li key={chat.id}>
          <ChatCard
            chat={chat}
            open={chat.id === open}
            onOpenChange={(o) => setPicked(o ? chat.id : '')}
            onDone={() => done(chat)}
            onRemove={remove}
          />
        </li>
      ))}
    </ul>
  )
}
