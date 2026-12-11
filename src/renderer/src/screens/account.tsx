import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  ExternalLink,
  Globe,
  Monitor,
  SquareTerminal
} from 'lucide-react'
import { toast } from 'sonner'
import { changeLater } from '@/app/undo'
import { GitHubConnector } from '@/app/github-connector'
import { DriveConnector } from '@/app/drive-connector'
import { GranolaConnector } from '@/app/granola-connector'
import { PersonAvatar } from '@/components/app/person'
import { StandingInstructions, StandingLine } from '@/components/app/standing-instructions'
import { ToolLogo } from '@/components/app/tool-logo'
import { Pair, ProviderTile } from '@/components/app/tool-pair'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'
import { Switch } from '@/components/ui/switch'
import { accountProblem, type Problem } from '@/lib/account-problems'
import {
  changeEmail,
  connectedTools,
  disconnectTool,
  errorText,
  pictureProblem,
  pictureTypes,
  removePhoto,
  saveSettings,
  sendResetLink,
  toolSignIn,
  updateProfile,
  uploadPhoto,
  type ConnectedTool,
  type SettingsPatch,
  type ToolSignIn
} from '@/lib/data'
import { formatDate } from '@/lib/format'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'
import {
  CONNECTOR_URL,
  PROVIDERS,
  atPlace,
  providerOf,
  type Place,
  type Provider
} from '@/lib/tools'
import {
  ACCOUNT_EMAIL,
  ME,
  NEW_EMAIL,
  PEOPLE,
  SETTINGS,
  change,
  previewRows,
  loadWorkspace,
  useDataVersion
} from '@/lib/workspace'
import { Illo } from '@/components/brand/illo/pieces'
import { Bloom } from '@/components/brand/bloom'
import { Skeleton } from '@/components/ui/skeleton'

// Your own settings: Profile, Connectors and Notifications (Duet's are in app/duet-settings.tsx).

// Your name, photo, the email you sign in with and your password. A new email only counts once
// you open the link we send there, so until then the field goes back to the one that still works.
// A new password goes the same way as a forgotten one: a link in your email, to choose it.
export function Profile() {
  useDataVersion()
  const [name, setName] = useState(ME.name)
  const [typed, setTyped] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)
  const email = typed ?? ACCOUNT_EMAIL
  const newName = name.trim()
  const newEmail = email.trim()
  const nameChanged = newName !== ME.name
  const emailChanged = newEmail.toLowerCase() !== ACCOUNT_EMAIL.toLowerCase()
  const save = async () => {
    setProblem(null)
    setBusy(true)
    try {
      if (nameChanged) await updateProfile(ME.id, { name: newName })
    } catch (e) {
      toast.error(errorText(e))
      setBusy(false)
      return
    }
    let sent = false
    try {
      if (emailChanged) await changeEmail(newEmail)
      sent = emailChanged
    } catch (e) {
      setProblem(accountProblem(e))
    }
    await loadWorkspace().catch(() => undefined)
    if (sent) {
      setTyped(null)
      toast(`We sent a link to ${newEmail}. Open it to finish.`)
    } else if (nameChanged && !emailChanged) toast('Saved')
    setBusy(false)
  }
  const [sending, setSending] = useState(false)
  const sendLink = async () => {
    setSending(true)
    try {
      await sendResetLink(ACCOUNT_EMAIL)
      toast(`We sent a link to ${ACCOUNT_EMAIL}. Open it to choose a new password.`)
    } catch (e) {
      toast.error(accountProblem(e).text)
    }
    setSending(false)
  }
  return (
    <FieldSet className="max-w-xl">
      <FieldGroup>
        <PhotoField />
        <Field>
          <FieldLabel htmlFor="pf-name">Full name</FieldLabel>
          <Input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field data-invalid={!!problem || undefined}>
          <FieldLabel htmlFor="pf-email">Email</FieldLabel>
          <Input
            id="pf-email"
            type="email"
            autoComplete="email"
            value={email}
            aria-invalid={!!problem || undefined}
            onChange={(e) => {
              setTyped(e.target.value)
              setProblem(null)
            }}
          />
          {problem ? (
            <FieldError>{problem.text}</FieldError>
          ) : (
            <FieldDescription>
              {NEW_EMAIL
                ? `We sent a link to ${NEW_EMAIL}. Your email changes when you open it.`
                : 'You sign in with this email.'}
            </FieldDescription>
          )}
        </Field>
        <Field>
          <FieldLabel>Password</FieldLabel>
          {/* A field stretches what's in it, and a button keeps its own width. */}
          <div>
            <Button variant="outline" size="sm" disabled={sending} onClick={() => void sendLink()}>
              {sending ? 'Sending…' : 'Email me a link to change it'}
            </Button>
          </div>
        </Field>
        <Field orientation="horizontal">
          <Button
            onClick={() => void save()}
            disabled={busy || !newName || !newEmail || (!nameChanged && !emailChanged)}
          >
            {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </Field>
      </FieldGroup>
    </FieldSet>
  )
}

// Your photo, as the people you work with see it: your initials until you add one. A photo saves
// as soon as it's picked, and "Remove photo" brings the initials back.
export function PhotoField() {
  useDataVersion()
  const hasPhoto = !!PEOPLE[ME.id]?.photo
  const [busy, setBusy] = useState<'uploading' | 'removing' | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const upload = async (picked: File | undefined) => {
    if (!picked) return
    const problem = pictureProblem('avatars', picked)
    if (problem) return void toast.error(problem)
    setBusy('uploading')
    await change(() => uploadPhoto(ME.id, picked), 'Photo changed')
    setBusy(null)
  }
  // Back to your initials at once, with Undo: the photo is deleted only once the toast has gone.
  const remove = async () => {
    await changeLater('Photo removed', () => removePhoto(ME.id), {
      preview: previewRows('profiles', (ps) =>
        ps.map((p) => (p.id === ME.id ? { ...p, avatar_path: null } : p))
      ),
      failed: 'Couldn’t remove your photo. Try again.'
    })
  }
  return (
    <div className="flex items-center gap-4">
      <PersonAvatar id={ME.id} className="size-14 [&_[data-slot=avatar-fallback]]:text-base" />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={!!busy} onClick={() => file.current?.click()}>
          {busy === 'uploading' ? 'Uploading…' : hasPhoto ? 'Change photo' : 'Upload a photo'}
        </Button>
        {hasPhoto && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            disabled={!!busy}
            onClick={() => void remove()}
          >
            {busy === 'removing' ? 'Removing…' : 'Remove photo'}
          </Button>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept={pictureTypes('avatars')}
        aria-label="Your photo"
        className="hidden"
        onChange={(e) => {
          void upload(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}

// Connectors on the way. They sit under the list, grayed out, so people see what's coming;
// none of them connects yet.
const COMING_SOON = ['Slack', 'Figma']
// A row of Connectors: a tool you connected, one you can connect, or a company with apps that sign
// in apart (`places`: its connections, in every app).
type ToolRow = {
  key: string
  name: string
  provider?: Provider
  tool?: ConnectedTool
  places?: ConnectedTool[]
}
// What Connect and Manage are open on: a tool, and the app when it has places.
type Connecting = { provider: Provider; place?: Place }
type Managing = { tool: ConnectedTool; place?: Place; also?: ConnectedTool[] }

// Connectors: the AI tools you connected to Whyspace. Connectors are yours, so they reach every
// project you're in. A new account has nothing connected yet: the tools strung on one ribbon sit above
// the list. The list ends with the connectors that are coming soon. Under it, once a tool is
// connected, the standing line to paste into its instructions.
export function AiTools() {
  const [tools, setTools] = useState<ConnectedTool[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connecting, setConnecting] = useState<Connecting | null>(null)
  const [managing, setManaging] = useState<Managing | null>(null)
  // Whether tools can sign people in at all, for the Connect dialog to say when they can't yet.
  const [signIn, setSignIn] = useState<ToolSignIn>('unknown')
  // The connections on the list so far, to tell when a new one comes in.
  const known = useRef<Set<string> | null>(null)

  // Shows the list as it is now, and says so when a tool was connected since the last look.
  const show = useCallback((found: ConnectedTool[]) => {
    const fresh = known.current ? found.filter((t) => !known.current!.has(t.client_id)) : []
    known.current = new Set(found.map((t) => t.client_id))
    setTools(found)
    setError(null)
    for (const t of fresh) toast(`${t.name} connected`)
  }, [])
  // Reads the list again and keeps what's on the page when that doesn't work.
  const again = useCallback(() => {
    connectedTools().then(show, () => undefined)
    void toolSignIn().then(setSignIn)
  }, [show])
  useEffect(() => {
    connectedTools().then(show, (e) => setError(errorText(e)))
    void toolSignIn().then(setSignIn)
  }, [show])
  // Connecting happens in the AI tool and on Whyspace's allow page, so coming back to this
  // window reads the list again.
  useEffect(() => {
    const back = (): void => {
      if (document.visibilityState === 'visible') again()
    }
    window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [again])
  // While Connect is open, the tool connects in another window or on the phone, so the list is read
  // every few seconds too. The dialog then stays open on its second step.
  useEffect(() => {
    if (!connecting) return
    const every = window.setInterval(again, 4000)
    return () => window.clearInterval(every)
  }, [connecting, again])

  if (error)
    return <p className="text-sm text-muted-foreground">Your connectors didn’t load. {error}</p>
  if (!tools)
    return (
      <Bloom role="status" aria-label="Loading connectors" className="max-w-2xl">
        <ItemGroup className="gap-3">
          {['w-14', 'w-16'].map((w) => (
            <Item key={w} variant="outline">
              <ItemMedia variant="icon">
                <Skeleton className="size-4 rounded-sm" />
              </ItemMedia>
              <ItemContent>
                <Skeleton className={cn('h-2.5 rounded-full', w)} />
              </ItemContent>
              <ItemActions>
                <Skeleton className="h-8 w-20 rounded-lg" />
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      </Bloom>
    )
  // The tools Whyspace connects first, then anything else you connected. A tool goes by the name
  // the database checked, so nothing else can sit in Claude’s or ChatGPT’s row.
  const rows: ToolRow[] = [
    ...PROVIDERS.flatMap((provider): ToolRow[] => {
      const mine = tools.filter((t) => providerOf(t.name) === provider)
      if (provider.places)
        return [{ key: provider.name, name: provider.name, provider, places: mine }]
      // A connection that came in under another name of the tool's (`alsoNamed`) goes by the tool's.
      return mine.length
        ? mine.map((tool) => ({
            key: tool.client_id,
            name: provider.name,
            tool: { ...tool, name: provider.name }
          }))
        : [{ key: provider.name, name: provider.name, provider }]
    }),
    ...tools
      .filter((t) => !providerOf(t.name))
      .map((tool) => ({ key: tool.client_id, name: tool.name, tool }))
  ]
  return (
    <div className="max-w-2xl space-y-4">
      {tools.length === 0 && <Illo name="connect-tools" className="mx-auto my-4 h-24" />}
      <ItemGroup className="gap-3">
        {rows.map((r) =>
          r.places && r.provider ? (
            <PlacesRow
              key={r.key}
              provider={r.provider}
              tools={r.places}
              onConnect={(place) => setConnecting({ provider: r.provider!, place })}
              onManage={(place, tool, also) => setManaging({ tool, place, also })}
            />
          ) : (
            <Item key={r.key} variant="outline">
              <ItemMedia variant="icon">
                <ToolLogo tool={r.name} className="size-4" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{r.name}</ItemTitle>
                {r.tool && (
                  <ItemDescription>Connected {formatDate(r.tool.connected_at)}</ItemDescription>
                )}
              </ItemContent>
              <ItemActions>
                {r.tool ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setManaging({ tool: r.tool! })}
                  >
                    Manage
                  </Button>
                ) : (
                  r.provider && (
                    <Button size="sm" onClick={() => setConnecting({ provider: r.provider! })}>
                      Connect
                    </Button>
                  )
                )}
              </ItemActions>
            </Item>
          )
        )}
        <GitHubConnector />
        <GranolaConnector />
        <DriveConnector />
        <ComingSoon except={rows.map((r) => r.name)} />
      </ItemGroup>
      {tools.length > 0 && <StandingInstructions className="pt-4" />}
      <ConnectDialog
        provider={connecting?.provider ?? null}
        place={connecting?.place}
        connected={
          !!connecting &&
          tools.some(
            (t) =>
              providerOf(t.name) === connecting.provider &&
              (!connecting.place || connecting.place.has(t))
          )
        }
        signIn={signIn}
        onOpenChange={(o) => !o && setConnecting(null)}
      />
      <ManageDialog
        tool={managing?.tool ?? null}
        place={managing?.place}
        also={managing?.also}
        onOpenChange={(o) => !o && setManaging(null)}
        onDisconnected={() => {
          setManaging(null)
          again()
        }}
      />
    </div>
  )
}

// A company whose apps sign in apart (ChatGPT and Codex, Grok and Grok Build): one row that opens up
// into its apps, each with its own Connect or Manage (Keller picked this, Dec 5). Folded, it says
// which are connected. It starts open while none is, so Connect is in sight. An app's Manage acts on
// all its connections: an app on two of your computers is two.
export function PlacesRow({
  provider,
  tools,
  onConnect,
  onManage
}: {
  provider: Provider
  tools: ConnectedTool[]
  onConnect: (place: Place) => void
  onManage: (place: Place, tool: ConnectedTool, also: ConnectedTool[]) => void
}) {
  const places = provider.places ?? []
  // Oldest first, as the database lists them, so the newest is last.
  const at = (place: Place) => tools.filter((t) => place.has(t))
  const on = places.filter((place) => at(place).length > 0)
  const [open, setOpen] = useState(on.length === 0)
  const said = on.map((place) => place.label)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border">
      <Item>
        <ItemMedia variant="icon">
          <ToolLogo tool={provider.name} className="size-4" />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>{provider.name}</ItemTitle>
          {said.length > 0 && (
            <ItemDescription>
              {said.length > 1
                ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}`
                : said[0]}{' '}
              connected
            </ItemDescription>
          )}
        </ItemContent>
        <ItemActions>
          <CollapsibleTrigger
            render={
              <Button size="icon-sm" variant="ghost" aria-label={`${provider.name}’s apps`} />
            }
          >
            {open ? <ChevronUp /> : <ChevronDown />}
          </CollapsibleTrigger>
        </ItemActions>
      </Item>
      <CollapsibleContent className="border-t">
        {places.map((place) => {
          const mine = at(place)
          const newest = mine[mine.length - 1]
          const Icon = PLACE_ICONS[place.id]
          return (
            <Item key={place.id} size="sm" className="pl-16">
              <ItemMedia>
                <Icon className="size-4 text-muted-foreground" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{place.label}</ItemTitle>
                {newest && (
                  <ItemDescription>Connected {formatDate(newest.connected_at)}</ItemDescription>
                )}
              </ItemContent>
              <ItemActions>
                {newest ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onManage(place, newest, mine.slice(0, -1))}
                  >
                    Manage
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => onConnect(place)}>
                    Connect
                  </Button>
                )}
              </ItemActions>
            </Item>
          )
        })}
      </CollapsibleContent>
    </Collapsible>
  )
}

// Where each app runs, for its line under the company.
const PLACE_ICONS = { web: Globe, computer: Monitor, cloud: Cloud, terminal: SquareTerminal }

// The connectors that are on the way: the same rows, grayed out, with "Coming soon" where Connect
// goes. One that's already in the list above (`except`) isn't shown twice.
export function ComingSoon({ except = [] }: { except?: string[] }) {
  return (
    <>
      {COMING_SOON.filter((name) => !except.includes(name)).map((name) => (
        <Item key={name} variant="outline">
          <ItemMedia variant="icon" className="opacity-60 grayscale">
            <ToolLogo tool={name} className="size-4" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="text-muted-foreground">{name}</ItemTitle>
          </ItemContent>
          <ItemActions>
            <span className="text-sm text-muted-foreground">Coming soon</span>
          </ItemActions>
        </Item>
      ))}
    </>
  )
}

// Connect, in two steps, one open at a time (Keller, Dec 8). 1: add Whyspace in the tool as a custom connector, in one
// click where the tool has an install link (`adds`) and by pasting the address where it doesn't, then allow it on
// Whyspace's allow page (screens/allow-tool.tsx), which the tool opens by itself. While Whyspace's sign-in for AI
// tools is switched off, the tool can't get that far, so the dialog says so. It still shows the way, because the app
// only knows what Supabase's own page told it a moment ago. 2: a prompt to say to the tool, which has it add the
// standing line to its own instructions, so it uses Whyspace in every chat. Step 2 stays folded to its title until the
// tool is connected (`connected`); then step 1 gets a tick and folds ("Added in ChatGPT"), and step 2 opens. Either
// folded step opens with its chevron. There's no step to test it.
export function ConnectDialog({
  provider,
  place,
  connected = false,
  signIn = 'unknown',
  onOpenChange
}: {
  provider: Provider | null
  // One of the tool's places (PlacesRow): Connect shows that place's page and way there.
  place?: Place
  connected?: boolean
  signIn?: ToolSignIn
  onOpenChange: (open: boolean) => void
}) {
  const [copied, setCopied] = useState(false)
  // A folded step opened with its chevron: step 1 once it's done, step 2 before it's time.
  const [openDone, setOpenDone] = useState(false)
  const [openNext, setOpenNext] = useState(false)
  const p = provider && place ? atPlace(provider, place) : provider
  // The app it adds Whyspace in: VS Code for GitHub Copilot, the tool itself for the rest.
  const app = p?.app ?? p?.name
  // What the dialog is about: one of the company's apps (`place`), or the tool.
  const named = place?.title ?? p?.name
  // Who step 2's prompt is said to: GitHub Copilot in VS Code, Grok Build in its app.
  const talkTo = place?.app ?? p?.name
  // An app added from a terminal (Codex) runs a command where the others open a page.
  const command = place?.command
  const copy = () => {
    if (command) {
      navigator.clipboard?.writeText(command).then(
        () => setCopied(true),
        () => toast.error('Copying didn’t work. Select the command and copy it yourself.')
      )
      return
    }
    navigator.clipboard?.writeText(CONNECTOR_URL).then(
      () => {
        setCopied(true)
        // One click adds it, so the way to paste it only shows once someone copies it.
        if (p?.adds) toast(`Copied. Paste it in ${app} under ${p.where}.`)
      },
      () =>
        toast.error(
          p?.adds
            ? `Copying didn’t work. Add ${CONNECTOR_URL} in ${app} under ${p.where}.`
            : 'Copying didn’t work. Select the address and copy it yourself.'
        )
    )
  }
  const signInOff = p && (signIn === 'off' || signIn === 'no-registration') && (
    <FieldError className="text-center">
      Connecting isn’t switched on for Whyspace yet, so {named} can’t finish.
    </FieldError>
  )
  // Step 1's title and what it holds, for while it's to do and, once it's done, for its unfolding.
  const addTitle = !p
    ? ''
    : command
      ? `Run this in ${p.where}`
      : p.adds
        ? `Add Whyspace to ${app}`
        : `Paste this address in ${app} under ${p.where}`
  const addIt = !p ? null : command ? (
    // Codex adds Whyspace from a terminal, then opens the allow page to sign in.
    <>
      <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 py-1 pr-1 pl-3">
        <code className="min-w-0 flex-1 font-mono text-xs break-all select-all">{command}</code>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 shrink-0"
          aria-label="Copy command"
          onClick={copy}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        </Button>
      </div>
      {signInOff}
    </>
  ) : p.adds ? (
    // One click adds Whyspace, with its address filled in. The address waits behind "Copy the address instead", for
    // anyone who'd rather paste it (Keller picked this, Dec 5).
    <>
      <Button className="w-full" onClick={() => platform.openExternal(p.page)}>
        Add to {app}
        <ExternalLink className="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="justify-self-center text-muted-foreground"
        onClick={copy}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? 'Address copied' : 'Copy the address instead'}
      </Button>
      {signInOff}
    </>
  ) : (
    <>
      <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 py-1 pr-1 pl-3">
        <code className="min-w-0 flex-1 truncate font-mono text-xs select-all">
          {CONNECTOR_URL}
        </code>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="Copy address"
          onClick={copy}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        </Button>
      </div>
      <Button className="w-full" onClick={() => platform.openExternal(p.page)}>
        Continue in {app}
      </Button>
      {signInOff}
    </>
  )
  return (
    <Dialog
      open={!!p}
      onOpenChange={(o) => {
        if (!o) {
          setCopied(false)
          setOpenDone(false)
          setOpenNext(false)
        }
        onOpenChange(o)
      }}
    >
      <DialogContent className="sm:max-w-sm">
        {p && (
          <>
            <DialogHeader className="items-center gap-5 pt-2 text-center sm:text-center">
              <Pair name={place?.app ?? p.name} />
              <DialogTitle className="type-heading">Connect {named}</DialogTitle>
              <DialogDescription className="sr-only">
                Add Whyspace in {app}, then say a line to {talkTo}.
              </DialogDescription>
            </DialogHeader>
            <ol className="grid gap-5">
              {connected ? (
                <Step
                  mark="done"
                  title={`Added in ${app}`}
                  fold={{ open: openDone, onOpenChange: setOpenDone }}
                >
                  {addIt}
                </Step>
              ) : (
                <Step mark="1" title={addTitle}>
                  {addIt}
                </Step>
              )}
              <Step
                mark="2"
                title={`Say this to ${talkTo}`}
                muted={!connected}
                fold={connected ? undefined : { open: openNext, onOpenChange: setOpenNext }}
              >
                <StandingLine say />
              </Step>
            </ol>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

// A step of Connect: its number in a ring, or a check on Forest once it's done, then its title and
// what it holds. A step that's done or still to come is folded to its title, muted, and opens with
// its chevron (`fold`).
function Step({
  mark,
  title,
  muted = false,
  fold,
  children
}: {
  mark: string
  title: string
  muted?: boolean
  fold?: { open: boolean; onOpenChange: (open: boolean) => void }
  children?: ReactNode
}) {
  const done = mark === 'done'
  const quiet = muted || done
  const ring = (
    <span
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium',
        done && 'border-primary bg-primary text-primary-foreground',
        muted && !done && 'text-muted-foreground'
      )}
    >
      {done ? <Check className="size-3.5" aria-label="Done" /> : mark}
    </span>
  )
  if (fold)
    return (
      <li>
        <Collapsible open={fold.open} onOpenChange={fold.onOpenChange} className="flex gap-3">
          {ring}
          <div className="grid min-w-0 flex-1 gap-3 pt-0.5">
            <CollapsibleTrigger className="group flex items-center gap-2 rounded-sm text-left outline-none focus-ring">
              <span
                className={cn(
                  'min-w-0 flex-1 text-sm',
                  quiet ? 'text-muted-foreground' : 'font-medium'
                )}
              >
                {title}
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent className="grid gap-3">{children}</CollapsibleContent>
          </div>
        </Collapsible>
      </li>
    )
  return (
    <li className="flex gap-3">
      {ring}
      <div className="grid min-w-0 flex-1 gap-3 pt-0.5">
        <p className={cn('text-sm', quiet ? 'text-muted-foreground' : 'font-medium')}>{title}</p>
        {children}
      </div>
    </li>
  )
}

// Manage, once connected: whose account, since when, the standing line to paste in its
// instructions, and Disconnect. Disconnecting ends the tool's sign-in at once, so it has to be
// allowed again before it reads or logs anything. `revoke` is how it disconnects, for #/dev to
// show the dialog without a real connection.
export function ManageDialog({
  tool,
  place,
  also = [],
  onOpenChange,
  onDisconnected,
  revoke = disconnectTool
}: {
  tool: ConnectedTool | null
  // The place it's in, for a tool with places (PlacesRow), and its other connections there, which
  // Disconnect ends too.
  place?: Place
  also?: ConnectedTool[]
  onOpenChange: (open: boolean) => void
  onDisconnected: () => void
  revoke?: (clientId: string) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  // Where the tool keeps its instructions: the app's own way there, or the company's. Another
  // tool's way there isn't known.
  const where = tool && (place?.instructions ?? providerOf(tool.name)?.instructions)
  // What the dialog is about: one of a company's apps (`place`), or the tool.
  const named = tool && (place?.title ?? tool.name)
  const disconnect = async (connected: ConnectedTool) => {
    setBusy(true)
    try {
      await Promise.all([connected, ...also].map((t) => revoke(t.client_id)))
      toast(`${named} disconnected`)
      onDisconnected()
    } catch (e) {
      toast.error(errorText(e))
    }
    setBusy(false)
  }
  return (
    <Dialog open={!!tool} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        {tool && (
          <>
            <DialogHeader className="flex-row items-center gap-3 text-left">
              <ProviderTile name={place?.app ?? tool.name} />
              <DialogTitle className="type-heading">{named}</DialogTitle>
              <DialogDescription className="sr-only">Your connection to {named}.</DialogDescription>
            </DialogHeader>
            <dl className="divide-y rounded-lg border text-sm">
              <Row label="Account">{ME.email}</Row>
              <Row label="Connected">{formatDate(tool.connected_at)}</Row>
            </dl>
            <div className="grid gap-2">
              <p className="text-sm font-medium">
                {where ? `Paste this in ${where}` : 'Paste this in its instructions'}
              </p>
              <StandingLine />
            </div>
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => void disconnect(tool)}>
                {busy ? 'Disconnecting…' : 'Disconnect'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate">{children}</dd>
    </div>
  )
}

type EmailKey = keyof Omit<SettingsPatch, 'duet_level' | 'duet_asks_to_log'>
const EMAILS: [EmailKey, string][] = [
  // The column keeps its old name: since Nov 25 nothing waits to be confirmed, so it's what your AI tools log.
  ['email_decisions_to_confirm', 'What your AI tools log'],
  ['email_updates_to_make', 'Updates to make'],
  ['email_clashes', 'Clashes'],
  ['email_meeting_invites', 'Meeting invites'],
  ['email_mentions', 'Mentions']
]
// What a new member gets before they change anything (the database's defaults).
const EMAIL_DEFAULT: Record<EmailKey, boolean> = {
  email_decisions_to_confirm: true,
  email_updates_to_make: true,
  email_clashes: true,
  email_meeting_invites: true,
  email_mentions: false
}

// The emails you get, one switch each, in a list split by even lines (Keller picked the list look,
// Nov 18). Each name says it all, so nothing sits under it.
export function Notifications() {
  useDataVersion()
  const [patch, setPatch] = useState<Partial<Record<EmailKey, boolean>>>({})
  const valueOf = (k: EmailKey) => patch[k] ?? SETTINGS?.[k] ?? EMAIL_DEFAULT[k]
  const flip = (k: EmailKey, on: boolean) => {
    setPatch((p) => ({ ...p, [k]: on }))
    void change(() => saveSettings(ME.id, { [k]: on })).then(() =>
      setPatch((p) => {
        const next = { ...p }
        delete next[k]
        return next
      })
    )
  }
  return (
    <FieldSet>
      <legend className="pb-2 type-label text-muted-foreground">Email me about</legend>
      <FieldGroup className="gap-0 divide-y divide-(--hifi-hairline) border-y border-(--hifi-hairline)">
        {EMAILS.map(([key, label]) => (
          <Field key={key} orientation="horizontal" className="h-13">
            <FieldLabel htmlFor={`n-${key}`} className="type-body">
              {label}
            </FieldLabel>
            <Switch
              id={`n-${key}`}
              checked={valueOf(key)}
              onCheckedChange={(on) => flip(key, on)}
            />
          </Field>
        ))}
      </FieldGroup>
    </FieldSet>
  )
}
