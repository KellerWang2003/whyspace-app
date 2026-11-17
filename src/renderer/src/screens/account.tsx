import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { PersonAvatar } from '@/components/app/person'
import { StandingInstructions } from '@/components/app/standing-instructions'
import { ToolLogo } from '@/components/app/tool-logo'
import { Pair, ProviderTile } from '@/components/app/tool-pair'
import { Button } from '@/components/ui/button'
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
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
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
import { CONNECTOR_URL, PROVIDERS, type Provider } from '@/lib/tools'
import {
  ACCOUNT_EMAIL,
  ME,
  NEW_EMAIL,
  PEOPLE,
  SETTINGS,
  change,
  loadWorkspace,
  useDataVersion
} from '@/lib/workspace'
import { Illo } from '@/components/brand/illo/pieces'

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
  const remove = async () => {
    setBusy('removing')
    await change(() => removePhoto(ME.id), 'Photo removed')
    setBusy(null)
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
const COMING_SOON = ['Slack', 'Cursor', 'Figma']
// A row of the list: a tool you connected, or one of the first tools, still to connect.
type ToolRow = { key: string; name: string; provider?: Provider; tool?: ConnectedTool }

// Connectors: the AI tools you connected to Whyspace. Connectors are yours, so they reach every
// project you're in. A new account has nothing connected yet: the tools strung on one ribbon sit above
// the list. The list ends with the connectors that are coming soon. Under it, the standing
// instructions to paste into each tool.
export function AiTools() {
  const [tools, setTools] = useState<ConnectedTool[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connecting, setConnecting] = useState<Provider | null>(null)
  const [managing, setManaging] = useState<ConnectedTool | null>(null)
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
    if (fresh.length) setConnecting(null)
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

  if (error)
    return <p className="text-sm text-muted-foreground">Your connectors didn’t load. {error}</p>
  if (!tools)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading…
      </p>
    )
  // The tools Whyspace connects first, then anything else you connected. A tool goes by the name
  // the database checked, so nothing else can sit in Claude’s or ChatGPT’s row.
  const rows: ToolRow[] = [
    ...PROVIDERS.flatMap((provider): ToolRow[] => {
      const mine = tools.filter((t) => t.name === provider.name)
      return mine.length
        ? mine.map((tool) => ({ key: tool.client_id, name: provider.name, tool }))
        : [{ key: provider.name, name: provider.name, provider }]
    }),
    ...tools
      .filter((t) => !PROVIDERS.some((p) => p.name === t.name))
      .map((tool) => ({ key: tool.client_id, name: tool.name, tool }))
  ]
  return (
    <div className="max-w-2xl space-y-4">
      {tools.length === 0 && <Illo name="connect-tools" className="mx-auto my-4 h-24" />}
      <ItemGroup className="gap-3">
        {rows.map((r) => (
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
                <Button size="sm" variant="outline" onClick={() => setManaging(r.tool!)}>
                  Manage
                </Button>
              ) : (
                r.provider && (
                  <Button size="sm" onClick={() => setConnecting(r.provider!)}>
                    Connect
                  </Button>
                )
              )}
            </ItemActions>
          </Item>
        ))}
        <ComingSoon except={rows.map((r) => r.name)} />
      </ItemGroup>
      <StandingInstructions className="pt-4" />
      <ConnectDialog
        provider={connecting}
        signIn={signIn}
        onOpenChange={(o) => !o && setConnecting(null)}
      />
      <ManageDialog
        tool={managing}
        onOpenChange={(o) => !o && setManaging(null)}
        onDisconnected={() => {
          setManaging(null)
          again()
        }}
      />
    </div>
  )
}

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

// Connect: add Whyspace in the tool as a custom connector, then allow it on Whyspace's allow page
// (screens/allow-tool.tsx). The tool opens that page by itself. While Whyspace's sign-in for AI
// tools is switched off, the tool can't get that far, so the dialog says so. It still shows the
// way, because the app only knows what Supabase's own page told it a moment ago.
export function ConnectDialog({
  provider: p,
  signIn = 'unknown',
  onOpenChange
}: {
  provider: Provider | null
  signIn?: ToolSignIn
  onOpenChange: (open: boolean) => void
}) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard?.writeText(CONNECTOR_URL).then(
      () => setCopied(true),
      () => toast.error('Copying didn’t work. Select the address and copy it yourself.')
    )
  }
  return (
    <Dialog
      open={!!p}
      onOpenChange={(o) => {
        if (!o) setCopied(false)
        onOpenChange(o)
      }}
    >
      <DialogContent className="sm:max-w-sm">
        {p && (
          <>
            <DialogHeader className="items-center gap-5 pt-2 text-center sm:text-center">
              <Pair name={p.name} />
              <DialogTitle className="type-heading">Connect {p.name}</DialogTitle>
              <DialogDescription>
                Paste this address in {p.name} under {p.where}. {p.name} then asks you to sign in to
                Whyspace and allow it.
              </DialogDescription>
            </DialogHeader>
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
              Continue in {p.name}
            </Button>
            {(signIn === 'off' || signIn === 'no-registration') && (
              <FieldError className="text-center">
                Connecting isn’t switched on for Whyspace yet, so {p.name} can’t finish.
              </FieldError>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

// Manage, once connected: whose account, since when, and Disconnect. Disconnecting ends the tool's
// sign-in at once, so it has to be allowed again before it reads or logs anything.
export function ManageDialog({
  tool,
  onOpenChange,
  onDisconnected
}: {
  tool: ConnectedTool | null
  onOpenChange: (open: boolean) => void
  onDisconnected: () => void
}) {
  const [busy, setBusy] = useState(false)
  const disconnect = async (connected: ConnectedTool) => {
    setBusy(true)
    try {
      await disconnectTool(connected.client_id)
      toast(`${connected.name} disconnected`)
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
              <ProviderTile name={tool.name} />
              <DialogTitle className="type-heading">{tool.name}</DialogTitle>
              <DialogDescription className="sr-only">
                Your connection to {tool.name}.
              </DialogDescription>
            </DialogHeader>
            <dl className="divide-y rounded-lg border text-sm">
              <Row label="Account">{ME.email}</Row>
              <Row label="Connected">{formatDate(tool.connected_at)}</Row>
            </dl>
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

type EmailKey = keyof Omit<SettingsPatch, 'duet_level'>
const EMAILS: [EmailKey, string, string][] = [
  ['email_decisions_to_confirm', 'Decisions to confirm', 'Your AI tool logged one'],
  ['email_updates_to_make', 'Updates to make', 'A decision changed your work'],
  ['email_clashes', 'Clashes', 'A decision clashes with yours'],
  ['email_meeting_invites', 'Meeting invites', 'Someone invites you'],
  ['email_mentions', 'Mentions', 'Someone mentions you']
]
// What a new member gets before they change anything (the database's defaults).
const EMAIL_DEFAULT: Record<EmailKey, boolean> = {
  email_decisions_to_confirm: true,
  email_updates_to_make: true,
  email_clashes: true,
  email_meeting_invites: true,
  email_mentions: false
}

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
    <FieldSet className="max-w-2xl">
      <FieldLegend>Email me about</FieldLegend>
      <FieldGroup>
        {EMAILS.map(([key, label, desc], i) => (
          <div key={key} className="space-y-6">
            {i > 0 && <FieldSeparator />}
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={`n-${key}`}>{label}</FieldLabel>
                <FieldDescription>{desc}</FieldDescription>
              </FieldContent>
              <Switch
                id={`n-${key}`}
                checked={valueOf(key)}
                onCheckedChange={(on) => flip(key, on)}
              />
            </Field>
          </div>
        ))}
      </FieldGroup>
    </FieldSet>
  )
}
