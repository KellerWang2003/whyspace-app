import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ToolLogo } from '@/components/app/tool-logo'
import { Pair, ProviderTile } from '@/components/app/tool-pair'
import { NeedsFocus } from '@/app/needs-focus'
import { useNeedsItems, useNeedsQueue } from '@/app/needs-model'
import { ToolsList } from '@/app/needs-tools'
import { TOOLS_CARD, type Row as NeedsRow } from '@/app/today-model'
import { TOOLS_PREVIEW, useCameIn, type ToolSession } from '@/app/tools-model'
import { connectedTools, type ConnectedTool, type ToolSignIn } from '@/lib/data'
import {
  KNOWN_TOOLS,
  KNOWN_TOOLS_TEXT,
  PROVIDERS,
  UNNAMED_TOOL,
  providerNamed,
  type Place,
  type Provider
} from '@/lib/tools'
import { ME } from '@/lib/workspace'
import { ConnectDialog, ManageDialog, PlacesRow } from '@/screens/account'
import { openConnectTools } from '@/components/app/connect-tools-dialog'
import { AllowRequest, LoadingRequest, SignInToConnect } from '@/screens/allow-tool'
import { Group, Row, Specimen } from './kit'

// What connecting an AI tool adds, each one the piece the app renders: a tool's mark, the dialogs
// on Settings › Connectors, the request on the allow page, and From your AI tools in Today's Needs
// you. These aren't on the wireframe's design system page: the app needed them to connect real tools.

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
            {[...KNOWN_TOOLS, UNNAMED_TOOL].map((tool) => (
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
        note={`The page ${KNOWN_TOOLS_TEXT} open when you add Whyspace to one of them. Signed out, you sign in on it first, then only the words change.`}
      >
        <Row>
          {/* Signing in here would really sign in, so these only show it. */}
          <Specimen name="SignInToConnect" note="Claude’s website sent you" className="w-80">
            <div inert className="w-full">
              <SignInToConnect className="min-h-0 p-0" tool="Claude" onForgot={nothing} />
            </div>
          </Specimen>
          <Specimen name="SignInToConnect" note="Whyspace can’t tell which tool" className="w-80">
            <div inert className="w-full">
              <SignInToConnect className="min-h-0 p-0" onForgot={nothing} />
            </div>
          </Specimen>
          <Specimen
            name="LoadingRequest"
            note="Signed in, while the request loads"
            className="w-80"
          >
            <LoadingRequest className="min-h-0 w-full p-0" tool="Claude" />
          </Specimen>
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
          <Specimen name="AllowRequest" note="Gemini, at Google’s sign-in relay" className="w-80">
            <AllowRequest
              className="min-h-0 p-0"
              asking={{ from: 'maker', name: 'Gemini', maker: 'Google' }}
              account={ME}
              onAllow={nothing}
              onCancel={nothing}
              onSwitch={nothing}
            />
          </Specimen>
          <Specimen
            name="AllowRequest"
            note="Grok Build’s cloud agents, at its own address"
            className="w-80"
          >
            <AllowRequest
              className="min-h-0 p-0"
              asking={{ from: 'maker', name: 'Grok Build', maker: 'SpaceXAI' }}
              account={ME}
              onAllow={nothing}
              onCancel={nothing}
              onSwitch={nothing}
            />
          </Specimen>
          <Specimen
            name="AllowRequest"
            note="Grok Build’s desktop app, on this computer"
            className="w-80"
          >
            <AllowRequest
              className="min-h-0 p-0"
              asking={{ from: 'this-computer', name: 'Grok Build' }}
              account={ME}
              onAllow={nothing}
              onCancel={nothing}
              onSwitch={nothing}
            />
          </Specimen>
          <Specimen name="AllowRequest" note="Grok, at grok.com" className="w-80">
            <AllowRequest
              className="min-h-0 p-0"
              asking={{ from: 'maker', name: 'Grok', maker: 'SpaceXAI' }}
              account={ME}
              onAllow={nothing}
              onCancel={nothing}
              onSwitch={nothing}
            />
          </Specimen>
          <Specimen name="AllowRequest" note="Perplexity, at its own address" className="w-80">
            <AllowRequest
              className="min-h-0 p-0"
              asking={{ from: 'maker', name: 'Perplexity', maker: 'Perplexity' }}
              account={ME}
              onAllow={nothing}
              onCancel={nothing}
              onSwitch={nothing}
            />
          </Specimen>
          <Specimen name="AllowRequest" note="Codex, on this computer" className="w-80">
            <AllowRequest
              className="min-h-0 p-0"
              asking={{ from: 'this-computer', name: 'Codex' }}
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
        title="From your AI tools"
        note="Today, in Needs you: what your AI tools logged since you last looked. It's decided already, so the card is for looking it over. Up to three show on the card, and past three Review all opens the panel. Edit, Archive, Looks right and Skip act as they do there."
      >
        <ToolsCards />
      </Group>
    </>
  )
}

// A connection to show Manage with when you haven't connected a tool: Claude, connected today.
const SAMPLE_TOOL: ConnectedTool = {
  client_id: 'sample',
  client_uri: 'https://claude.ai',
  connected_at: new Date().toISOString(),
  logo_uri: '',
  name: 'Claude',
  scopes: ''
}

// The companies whose apps sign in apart, with samples connected today: Grok, with grok.com and
// Grok Build's desktop app and cloud agents, and ChatGPT, with Codex.
const GROK = providerNamed('Grok')!
const CHATGPT = providerNamed('ChatGPT')!
const sampleAt = (name: string, back_to: string): ConnectedTool => ({
  ...SAMPLE_TOOL,
  client_id: `sample-${name}-${back_to}`,
  client_uri: '',
  name,
  back_to
})
const GROK_COM = sampleAt('Grok', 'https://grok.com/connectors-oauth-exchange-code/')
const GROK_DESKTOP = sampleAt('Grok Build', 'http://localhost:8787/callback')
const GROK_CLOUD = sampleAt('Grok Build', 'https://www.cursor.com/agents/mcp/oauth/callback')
const CHATGPT_WEB = sampleAt('ChatGPT', 'https://chatgpt.com/connector_platform_oauth_redirect')
const CODEX = sampleAt('Codex', 'http://127.0.0.1:50211/callback')

// Connect and Manage, as Settings › Connectors opens them. Connect before the tool connects, as it
// reads while Whyspace's sign-in for AI tools is switched off, and once the tool is connected, on its
// second step. Manage shows a tool you connected, or a sample one that doesn't really disconnect.
function Dialogs() {
  const [connecting, setConnecting] = useState<{ provider: Provider; place?: Place } | null>(null)
  const [connected, setConnected] = useState(false)
  const [signIn, setSignIn] = useState<ToolSignIn>('on')
  const [tools, setTools] = useState<ConnectedTool[]>([])
  const [managing, setManaging] = useState<{ tool: ConnectedTool; place?: Place } | null>(null)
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
  const tool = tools[0] ?? SAMPLE_TOOL
  const sample = !tools.some((t) => t.client_id === managing?.tool.client_id)
  const open = (
    p: Provider,
    how: { signIn?: ToolSignIn; connected?: boolean; place?: Place } = {}
  ) => {
    setSignIn(how.signIn ?? 'on')
    setConnected(how.connected ?? false)
    setConnecting({ provider: p, place: how.place })
  }
  const places = (provider: Provider, tools: ConnectedTool[]) => (
    <PlacesRow
      provider={provider}
      tools={tools}
      onConnect={(place) => open(provider, { place })}
      onManage={(place, tool) => setManaging({ tool, place })}
    />
  )
  return (
    <Group title="Connect and manage" note="Settings › Connectors">
      <Row>
        {PROVIDERS.map((p) => (
          <Specimen key={p.name} name="ConnectDialog" note="Before it connects">
            <Button variant="outline" size="sm" onClick={() => open(p)}>
              Connect {p.name}
            </Button>
          </Specimen>
        ))}
        <Specimen name="ConnectDialog" note="An app added from a terminal">
          <Button
            variant="outline"
            size="sm"
            onClick={() => open(CHATGPT, { place: CHATGPT.places![1] })}
          >
            Connect Codex
          </Button>
        </Specimen>
        <Specimen name="ConnectDialog" note="Connecting isn’t switched on yet">
          <Button variant="outline" size="sm" onClick={() => open(PROVIDERS[0], { signIn: 'off' })}>
            Connect {PROVIDERS[0].name}
          </Button>
        </Specimen>
        {PROVIDERS.map((p) => (
          <Specimen key={p.name} name="ConnectDialog" note="Connected: say this to the tool">
            <Button variant="outline" size="sm" onClick={() => open(p, { connected: true })}>
              Connect {p.name}
            </Button>
          </Specimen>
        ))}
        <Specimen name="ConnectToolsDialog" note="Your first project opens it">
          <Button variant="outline" size="sm" onClick={openConnectTools}>
            Connect your AI tools
          </Button>
        </Specimen>
        <Specimen
          name="ManageDialog"
          note={tool === SAMPLE_TOOL ? 'A sample connection' : undefined}
        >
          <Button variant="outline" size="sm" onClick={() => setManaging({ tool })}>
            Manage {tool.name}
          </Button>
        </Specimen>
      </Row>
      <Row>
        <Specimen name="PlacesRow" note="Nothing connected: open" className="w-full max-w-xl">
          {places(GROK, [])}
        </Specimen>
        <Specimen name="PlacesRow" note="grok.com connected" className="w-full max-w-xl">
          {places(GROK, [GROK_COM])}
        </Specimen>
        <Specimen name="PlacesRow" note="All three connected" className="w-full max-w-xl">
          {places(GROK, [GROK_COM, GROK_DESKTOP, GROK_CLOUD])}
        </Specimen>
        <Specimen name="PlacesRow" note="ChatGPT and Codex connected" className="w-full max-w-xl">
          {places(CHATGPT, [CHATGPT_WEB, CODEX])}
        </Specimen>
      </Row>
      <ConnectDialog
        provider={connecting?.provider ?? null}
        place={connecting?.place}
        connected={connected}
        signIn={signIn}
        onOpenChange={(o) => !o && setConnecting(null)}
      />
      <ManageDialog
        tool={managing?.tool ?? null}
        place={managing?.place}
        revoke={sample ? async () => undefined : undefined}
        onOpenChange={(o) => !o && setManaging(null)}
        onDisconnected={() => {
          setTools((all) => all.filter((t) => t.client_id !== managing?.tool.client_id))
          setManaging(null)
        }}
      />
    </Group>
  )
}

// The card as Today shows it, with everything to confirm and with the first three only, then the
// panel's list, by session.
function ToolsCards() {
  const sessions = useCameIn()
  const n = sessions.reduce((all, s) => all + s.decisions.length, 0)
  if (!n)
    return (
      <p className="type-caption text-muted-foreground">
        Needs a decision of yours an AI tool logged since you last looked.
      </p>
    )
  return (
    <div className="flex max-w-3xl flex-col gap-10">
      {n > TOOLS_PREVIEW && (
        <Specimen name="NeedsFocus" note={`${n} came in: Review all`} className="block w-full">
          <ToolsCard sessions={sessions} />
        </Specimen>
      )}
      <Specimen
        name="NeedsFocus"
        note={`${Math.min(n, TOOLS_PREVIEW)} came in: Looks right, on the card`}
        className="block w-full"
      >
        <ToolsCard sessions={firstFew(sessions)} />
      </Specimen>
      <Specimen name="ToolsList" note="The panel’s list" className="block w-full max-w-xl">
        <ToolsList sessions={sessions} />
      </Specimen>
    </div>
  )
}

// The first three decisions, still under their sessions.
const firstFew = (sessions: ToolSession[]): ToolSession[] => {
  let left = TOOLS_PREVIEW
  return sessions.flatMap((s) => {
    const decisions = s.decisions.slice(0, left)
    left -= decisions.length
    return decisions.length ? [{ ...s, decisions }] : []
  })
}

function ToolsCard({ sessions }: { sessions: ToolSession[] }) {
  const row: NeedsRow = {
    kind: 'tools',
    id: TOOLS_CARD,
    project: sessions[0].decisions[0].project,
    sessions,
    parts: sessions.flatMap((s) => s.decisions.map((d) => `d-${d.id}`))
  }
  const queue = useNeedsQueue(useNeedsItems([row]))
  return <NeedsFocus queue={queue} onOpen={nothing} />
}
