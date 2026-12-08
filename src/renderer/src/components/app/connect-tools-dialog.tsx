import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'
import { ToolLogo } from '@/components/app/tool-logo'
import { Illo } from '@/components/brand/illo/pieces'
import { connectedTools, toolSignIn, type ConnectedTool, type ToolSignIn } from '@/lib/data'
import { PROVIDERS, providerOf, type Place, type Provider } from '@/lib/tools'
import { pressedConnect } from '@/app/onboarding'
import { ConnectDialog } from '@/screens/account'

// Connect your AI tools (Keller, Dec 8): creating your first project opens this over its Home, as part of onboarding.
// The app's own Connect your AI tools picture, then a list in Settings › Connectors' look, a row per company, whose
// Connect opens the same Connect as Settings does (a company whose apps sign in apart opens its first: chatgpt.com,
// grok.com). A tool you've connected reads Connected. Not now or the X puts it away, and Start here's Connect your AI
// tools step is still there. It shows once per person (onboarding's 'connect'), and Reset onboarding shows it again.

let shown = false
const watchers = new Set<() => void>()
const tell = (): void => watchers.forEach((w) => w())
const subscribe = (w: () => void): (() => void) => {
  watchers.add(w)
  return () => watchers.delete(w)
}
/** Opens Connect your AI tools over the page. */
export function openConnectTools(): void {
  shown = true
  tell()
}
const putAway = (): void => {
  shown = false
  tell()
}

export function ConnectToolsDialog() {
  const open = useSyncExternalStore(subscribe, () => shown)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && putAway()}>
      <DialogContent className="gap-6 p-8 sm:max-w-xl">{open && <ConnectTools />}</DialogContent>
    </Dialog>
  )
}

type Connecting = { provider: Provider; place?: Place }

// What the pop-up holds while it's open: it reads which tools you've connected, again when you come back to the
// window, and every few seconds while Connect is open, since the tool connects in another window.
function ConnectTools() {
  const [tools, setTools] = useState<ConnectedTool[] | null>(null)
  const [signIn, setSignIn] = useState<ToolSignIn>('unknown')
  const [connecting, setConnecting] = useState<Connecting | null>(null)
  // The connections so far, to say so when a new one comes in.
  const known = useRef<Set<string> | null>(null)
  const look = useCallback(() => {
    connectedTools().then(
      (found) => {
        const fresh = known.current ? found.filter((t) => !known.current!.has(t.client_id)) : []
        known.current = new Set(found.map((t) => t.client_id))
        setTools(found)
        for (const t of fresh) toast(`${t.name} connected`)
      },
      // Can't tell: every row keeps its Connect.
      () => undefined
    )
  }, [])
  useEffect(() => {
    look()
    void toolSignIn().then(setSignIn)
    const back = (): void => {
      if (document.visibilityState === 'visible') look()
    }
    window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [look])
  useEffect(() => {
    if (!connecting) return
    const every = window.setInterval(look, 4000)
    return () => window.clearInterval(every)
  }, [connecting, look])

  const connectedTo = (provider: Provider, place?: Place): boolean =>
    !!tools?.some((t) => providerOf(t.name) === provider && (!place || place.has(t)))
  return (
    <>
      <ConnectToolsView
        isConnected={(provider) => connectedTo(provider)}
        onConnect={(provider) => {
          pressedConnect()
          setConnecting({ provider, place: provider.places?.[0] })
        }}
      />
      <ConnectDialog
        provider={connecting?.provider ?? null}
        place={connecting?.place}
        connected={!!connecting && connectedTo(connecting.provider, connecting.place)}
        signIn={signIn}
        onOpenChange={(o) => !o && setConnecting(null)}
      />
    </>
  )
}

/** The pop-up's words and list, from what it's given, so the Components page can show it. */
export function ConnectToolsView({
  isConnected,
  onConnect
}: {
  isConnected: (provider: Provider) => boolean
  onConnect: (provider: Provider) => void
}) {
  return (
    <>
      <DialogHeader className="items-center gap-4 pt-2 text-center sm:text-center">
        <Illo name="connect-tools" className="mx-auto h-28" />
        <div className="flex flex-col gap-1.5">
          <DialogTitle className="type-heading">Connect your AI tools</DialogTitle>
          <DialogDescription>
            They read what you decided and log what you decide next.
          </DialogDescription>
        </div>
      </DialogHeader>
      <ItemGroup className="gap-2">
        {PROVIDERS.map((provider) => (
          <Item key={provider.name} variant="outline" size="sm">
            <ItemMedia variant="icon">
              <ToolLogo tool={provider.name} className="size-4" />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{provider.name}</ItemTitle>
            </ItemContent>
            <ItemActions>
              {isConnected(provider) ? (
                <span className="text-sm text-muted-foreground">Connected</span>
              ) : (
                <Button size="sm" onClick={() => onConnect(provider)}>
                  Connect
                </Button>
              )}
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" className="text-muted-foreground" />}>
          Not now
        </DialogClose>
      </DialogFooter>
    </>
  )
}
