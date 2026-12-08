import { useEffect, useState, type ReactNode } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { CircleUserRound, Eye, ListChecks, PenLine } from 'lucide-react'
import { Rare } from '@/app/rare-states'
import { Pair } from '@/components/app/tool-pair'
import { LoadingRibbon, ThinkingLoop } from '@/components/brand/ribbons'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import {
  answerToolRequest,
  myAccount,
  noteToolAddress,
  replaceToolConnections,
  signOut,
  toolRequest,
  type ToolRequest
} from '@/lib/data'
import {
  KNOWN_TOOLS_TEXT,
  UNNAMED_TOOL,
  addressOf,
  leadsTo,
  providerOf,
  whoIsAsking,
  type Asking
} from '@/lib/tools'
import { cn } from '@/lib/utils'
import { initials } from '@/lib/workspace'
import { SignInForm } from '@/screens/auth'

// The allow page: where Claude or ChatGPT sends someone who is adding Whyspace to it. They sign in
// on it if they aren't yet (SignInToConnect, which App.tsx shows), see who is asking and what it
// will be able to do, and allow it or not. Then the tool takes them back. It starts from the
// prototype's page (connect-flow.tsx, Authorize), with what the real connector offers. Every step
// keeps the two marks and the title in one place, so after signing in only the words change.
//
// Supabase's sign-in server does the rest: it sends the browser here with ?authorization_id=…
// (Authentication › OAuth Server, Authorization Path /oauth/consent), and this page answers with
// supabase.auth.oauth. Only the web app has this address (vercel.json sends it to the app), and
// lib/tools.ts reads the request out of it.

type Known = Exclude<Asking, { from: 'elsewhere' }>

type Step =
  | { at: 'loading' }
  // `client` is the tool's client in Supabase's sign-in server (ToolRequest).
  | { at: 'asking'; asking: Known; client: string }
  // A tool that would take the person somewhere Whyspace doesn't know.
  | { at: 'refused'; where: string }
  // The request was used, has expired or belongs to another account.
  | { at: 'gone' }
  // Supabase didn't answer.
  | { at: 'failed' }

// One question to Supabase per person and request, however often the page draws. Asking twice
// could spend a request that the first answer already used.
const asked = new Map<string, Promise<ToolRequest | { goTo: string }>>()

const openWhyspace = () => window.location.assign('/')

const useAllowTitle = () =>
  useEffect(() => {
    document.title = 'Allow access · Whyspace'
  }, [])

export function AllowTool({
  id,
  userId,
  email,
  tool
}: {
  id: string | null
  userId: string
  email: string
  // The tool that sent the browser here, when it could tell (allowRequest in lib/tools.ts): its
  // mark stays while the request loads.
  tool?: string
}) {
  const [step, setStep] = useState<Step>(id ? { at: 'loading' } : { at: 'gone' })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState<'allow' | 'refuse' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [me, setMe] = useState<{ name: string; photo?: string } | null>(null)

  useAllowTitle()

  // Coming back with the browser's Back button shows this page as it was left. Load it again, so
  // it says what's true now.
  useEffect(() => {
    const again = (e: PageTransitionEvent) => e.persisted && window.location.reload()
    window.addEventListener('pageshow', again)
    return () => window.removeEventListener('pageshow', again)
  }, [])

  // Their name and photo are a nicety: without them the card shows the email alone.
  useEffect(() => {
    let live = true
    myAccount(userId).then(
      (found) => live && setMe(found),
      () => undefined
    )
    return () => {
      live = false
    }
  }, [userId])

  useEffect(() => {
    if (!id) return
    let live = true
    const key = `${userId} ${id}`
    let asking = asked.get(key)
    if (!asking) asked.set(key, (asking = toolRequest(id)))
    asking.then(
      (found) => {
        if (!live) return
        if ('goTo' in found) {
          // They allowed this tool before, so Supabase said yes again. Go back to it, unless that
          // is no longer one of the places Whyspace knows.
          const there = whoIsAsking(found.goTo)
          if (there.from === 'elsewhere') return setStep({ at: 'refused', where: there.where })
          return window.location.assign(found.goTo)
        }
        const who = whoIsAsking(found.backTo, found.name)
        if (who.from === 'elsewhere') {
          // Nothing on this page can allow it, so the request ends here.
          void answerToolRequest(id, 'refuse').catch(() => undefined)
          return setStep({ at: 'refused', where: who.where })
        }
        setStep({ at: 'asking', asking: who, client: found.clientId })
      },
      (e) => {
        asked.delete(key)
        if (live) setStep(isAuthRetryableFetchError(e) ? { at: 'failed' } : { at: 'gone' })
      }
    )
    return () => {
      live = false
    }
  }, [id, userId, attempt])

  async function answer(kind: 'allow' | 'refuse') {
    if (!id || step.at !== 'asking' || busy) return
    setBusy(kind)
    setProblem(null)
    try {
      const goTo = await answerToolRequest(id, kind)
      // Supabase names the address. It is checked once more before the browser goes there.
      if (!leadsTo(goTo, step.asking)) {
        const there = whoIsAsking(goTo)
        return setStep({ at: 'refused', where: there.from === 'elsewhere' ? there.where : goTo })
      }
      // Allowing notes where the tool comes back to, for Settings to say which app it's in, then
      // allowing a tool its maker vouches for again replaces your earlier connection to it. Where a
      // company's apps sign in apart (Grok and Grok Build, ChatGPT and Codex), it replaces only the
      // one that came back to the same address. The tool is waiting, so this gets a few seconds at
      // most, and the tool is connected either way.
      if (kind === 'allow') {
        const asking = step.asking
        const settle = async (): Promise<void> => {
          await noteToolAddress(id).catch(() => undefined)
          if (asking.from !== 'maker') return
          const provider = providerOf(asking.name)
          const names = provider ? [provider.name, ...(provider.alsoNamed ?? [])] : [asking.name]
          const at = provider?.places ? { address: addressOf(goTo), name: asking.name } : undefined
          await replaceToolConnections(names, step.client, at).catch(() => undefined)
        }
        await Promise.race([settle(), new Promise((done) => window.setTimeout(done, REPLACE_MS))])
      }
      window.location.assign(goTo)
    } catch (e) {
      setBusy(null)
      if (isAuthRetryableFetchError(e)) setProblem(NOT_ANSWERING)
      else setStep({ at: 'gone' })
    }
  }

  if (step.at === 'loading') return <LoadingRequest tool={tool} />
  if (step.at === 'asking')
    return (
      <AllowRequest
        asking={step.asking}
        account={{ email, name: me?.name, photo: me?.photo }}
        busy={busy}
        problem={problem}
        onAllow={() => void answer('allow')}
        onCancel={() => void answer('refuse')}
        // Signing out shows sign-in on this same address. Supabase ties a request to the first
        // account that opens it, so another account is asked to connect again from the tool.
        onSwitch={() => void signOut().catch(() => undefined)}
      />
    )
  return (
    <div className="flex h-svh bg-background">
      {step.at === 'refused' ? (
        <Rare
          art="no-access"
          title="Whyspace can’t connect this tool"
          description={`It would take you to ${step.where}. Whyspace connects ${KNOWN_TOOLS_TEXT} for now.`}
          action={<Button onClick={openWhyspace}>Open Whyspace</Button>}
        />
      ) : step.at === 'failed' ? (
        <Rare
          art="lost-connection"
          title="Whyspace couldn’t load this request"
          description={NOT_ANSWERING}
          action={
            <Button
              onClick={() => {
                setStep({ at: 'loading' })
                setAttempt((n) => n + 1)
              }}
            >
              Try again
            </Button>
          }
        />
      ) : (
        <Rare
          art="went-wrong"
          title="That request doesn’t work anymore"
          description="It may be used or expired. Go back to your AI tool and connect Whyspace again."
          action={<Button onClick={openWhyspace}>Open Whyspace</Button>}
        />
      )}
    </div>
  )
}

const NOT_ANSWERING = 'Whyspace isn’t answering. Check your internet connection, then try again.'
// The longest Allow waits to note the tool's address and end earlier connections before going
// back to the tool.
const REPLACE_MS = 4000

// What a connected tool can do, in the order the page lists it. It matches the connector's tools
// (connector/src/server.ts), so a new kind of tool there gets its words here: it reads projects,
// threads, decisions, docs and tasks, logs decisions, saves and changes docs, adds and changes
// tasks, adds and archives threads and projects, and shows what it's working on. A tool also
// learns the name and email of whoever connects it.
const CAN = [
  [CircleUserRound, 'See your name and email'],
  [Eye, 'Read your projects, decisions, docs and tasks'],
  [PenLine, 'Log decisions and save docs as you work'],
  [ListChecks, 'Add and change tasks, threads and projects']
] as const

// The words that change with who is asking.
function wordsFor(asking: Known) {
  const named = asking.name !== UNNAMED_TOOL
  const It = named ? asking.name : 'This AI tool'
  const it = named ? asking.name : 'this AI tool'
  return {
    title: `${It} wants to use your Whyspace`,
    can: `${It} will be able to`,
    note:
      asking.from === 'maker'
        ? `What ${it} reads in Whyspace is sent to ${asking.maker}. Only allow this if you added Whyspace in ${it} yourself.`
        : `${It} is an app on this computer, and Whyspace can’t check who makes it. What it reads in Whyspace is sent to its maker. Only allow this if you added Whyspace in ${it} yourself.`
  }
}

/** The request itself: who is asking, as whom, and what it will be able to do. */
export function AllowRequest({
  asking,
  account,
  busy = null,
  problem,
  onAllow,
  onCancel,
  onSwitch,
  className
}: {
  asking: Known
  account: { email: string; name?: string; photo?: string }
  busy?: 'allow' | 'refuse' | null
  problem?: string | null
  onAllow: () => void
  onCancel: () => void
  onSwitch: () => void
  // The Components screen shows the request inside its page, not as a page of its own.
  className?: string
}) {
  const words = wordsFor(asking)
  // A photo that doesn't load gives way to initials.
  const [broken, setBroken] = useState<string>()
  const photo = account.photo !== broken ? account.photo : undefined
  return (
    <AllowFrame className={className}>
      {/* Only a tool at its maker's own address gets its maker's mark. */}
      <Pair name={asking.from === 'maker' ? asking.name : ''} className="justify-center" />
      <h1 className="mt-6 text-center type-title">{words.title}</h1>

      <div className="mt-8 flex items-center gap-3 rounded-xl border px-3 py-2.5">
        <Avatar className="size-8 bg-muted">
          {photo ? (
            <img
              src={photo}
              alt=""
              draggable={false}
              className="size-full object-cover"
              onError={() => setBroken(photo)}
            />
          ) : (
            <AvatarFallback className="text-xs" aria-hidden>
              {initials(account.name ?? account.email).toUpperCase()}
            </AvatarFallback>
          )}
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="truncate type-label">{account.name ?? account.email}</div>
          {account.name && (
            <div className="truncate type-caption text-muted-foreground">{account.email}</div>
          )}
        </div>
        <button
          type="button"
          onClick={onSwitch}
          disabled={!!busy}
          className="type-caption text-muted-foreground underline-offset-2 hover:underline"
        >
          Switch
        </button>
      </div>

      <h2 className="mt-8 type-label">{words.can}</h2>
      <ul className="mt-3 space-y-3">
        {CAN.map(([Icon, text]) => (
          <li key={text} className="flex items-center gap-3 type-body">
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            {text}
          </li>
        ))}
      </ul>
      <p className="mt-6 type-caption text-muted-foreground">{words.note}</p>

      <div className="mt-10 flex gap-3">
        <Button variant="outline" className="flex-1" onClick={onCancel} disabled={!!busy}>
          Cancel
        </Button>
        <Button className="flex-1" onClick={onAllow} disabled={!!busy}>
          {busy === 'allow' && (
            <ThinkingLoop color="currentColor" className="-my-1 h-4 w-7 shrink-0" />
          )}
          Allow
        </Button>
      </div>
      <FieldError className="mt-4 text-center">{problem}</FieldError>
    </AllowFrame>
  )
}

/** Signing in on the allow page, for someone an AI tool sent here who isn't signed in yet. `tool`
 *  is Claude or ChatGPT when the browser came from its website (allowRequest in lib/tools.ts);
 *  otherwise it says "your AI tool". Once they're in, the request takes its place (AllowTool). */
export function SignInToConnect({
  tool,
  email,
  onForgot,
  className
}: {
  tool?: string
  email?: string
  onForgot: (email: string) => void
  // The Components screen shows it inside its page, not as a page of its own.
  className?: string
}) {
  useAllowTitle()
  return (
    <AllowFrame className={className}>
      <SignInForm
        className="flex flex-col gap-8"
        email={email}
        onForgot={onForgot}
        heading={
          <div>
            <Pair name={tool ?? ''} className="justify-center" />
            <h1 className="mt-6 text-center type-title">
              Sign in to connect {tool ?? 'your AI tool'}
            </h1>
          </div>
        }
      />
    </AllowFrame>
  )
}

/** The allow page while the request loads: the marks stay where they are, and the ribbon runs
 *  where the words will be. */
export function LoadingRequest({ tool, className }: { tool?: string; className?: string }) {
  return (
    <AllowFrame className={className}>
      <Pair name={tool ?? ''} className="justify-center" />
      <div role="status" aria-label="Loading the request" className="mt-10 flex justify-center">
        <LoadingRibbon className="w-40" />
      </div>
    </AllowFrame>
  )
}

// One centered column, at the top of the page, for every step of the allow page.
function AllowFrame({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex min-h-svh items-start justify-center bg-background px-6 py-16 text-foreground',
        className
      )}
    >
      <main className="w-full max-w-[400px]">{children}</main>
    </div>
  )
}
