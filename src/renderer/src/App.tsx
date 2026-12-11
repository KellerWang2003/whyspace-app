import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ShellHost } from '@/components/app/app-shell'
import { ErrorBoundary } from '@/components/app/error-boundary'
import { TitleBar } from '@/components/app/title-bar'
import { GlobalDialogs } from '@/components/app/global-dialogs'
import { DecisionSheetHost } from '@/components/decisions/decision-sheet'
import { ArtifactOverlayHost } from '@/app/artifact-overlay'
import { ChatsPage } from '@/app/chats'
import { listenToChats, loadChats, resetChats } from '@/app/chats-model'
import { DuetListener, DuetPage } from '@/app/duet-page'
import { OnboardingListener } from '@/app/onboarding-tips'
import { loadDuetChats, resetDuetChats } from '@/app/duet-state'
import { loadFaces, resetFaces } from '@/app/duet-face'
import { ProjectPage } from '@/app/project'
import { coverUp, dropCover, liftCover, useCover } from '@/app/opening'
import { CouldNotLoad, NoAccess, NotSetUp, Opening, WentWrong } from '@/app/rare-states'
import { Today } from '@/app/today'
import { CalendarPage } from '@/app/calendar-page'
import { useWorkHere } from '@/app/work-here'
import { checkSavedDecisions } from '@/lib/clash-check'
import { followContextDocs } from '@/app/context-docs'
import { followDocChecks } from '@/app/doc-checks'
import { startMeetingLooks } from '@/app/granola-model'
import { resetDrive, useDriveLooks } from '@/app/drive-model'
import { startClashEmails } from '@/app/clash-emails'
import { errorText, signOut } from '@/lib/data'
import { watchErrors } from '@/lib/errors'
import { OPENED, onAskToSignIn } from '@/lib/links'
import { platform } from '@/lib/platform'
import { navigate, useRoute } from '@/lib/router'
import { StoreProvider } from '@/lib/store'
import { cn } from '@/lib/utils'
import { configProblem, supabase } from '@/lib/supabase'
import { githubAppLink, githubReturn } from '@/lib/github-return'
import { granolaAppLink, granolaReturn } from '@/lib/granola-return'
import { driveAppLink, driveReturn } from '@/lib/drive-return'
import { followAppLinks } from '@/app/app-links'
import { allowRequest } from '@/lib/tools'
import { useWorkspaceNews } from '@/lib/use-workspace-news'
import {
  ME,
  WORKSPACE,
  hearChanges,
  isLoaded,
  loadWorkspace,
  warmPictures,
  subscribeData,
  switchWorkspace,
  useDataVersion,
  workspaceOfProject
} from '@/lib/workspace'
import { AllowTool, SignInToConnect } from '@/screens/allow-tool'
import { GitHubReturn } from '@/screens/github-return'
import { GranolaReturn } from '@/screens/granola-return'
import { DriveReturn } from '@/screens/drive-return'
import { OpenInApp } from '@/screens/open-in-app'
import { Join, NewPassword, PasswordChanged, ResetPassword, SignIn, SignUp } from '@/screens/auth'
import { OverlayPage } from '@/screens/desktop-overlay'
import { resetOverlay } from '@/screens/overlay-model'
import { OverlayWindow } from '@/screens/overlay-window'
import { Projects } from '@/screens/projects'
import { SettingsDialog } from '@/screens/settings-dialog'
import { AcceptInvite, CreateWorkspaceStep } from '@/screens/welcome'
import { noteForSite } from '@/lib/site-note'

// Only in `npm run dev`: the Components screen, the testing page and the debug tab that opens them.
// A build leaves the first two out. The web app's preview links (*.vercel.app) have the debug tab too, for trying
// things like Reset onboarding before they ship (Keller, Dec 6); app.whyspace.app and the desktop app don't.
const Components = import.meta.env.DEV ? lazy(() => import('@/screens/components')) : null
const Testing = import.meta.env.DEV ? lazy(() => import('@/screens/testing')) : null
const preview = platform.kind === 'web' && window.location.hostname.endsWith('.vercel.app')
const DebugTab =
  import.meta.env.DEV || preview ? lazy(() => import('@/components/app/debug-tab')) : null

// An AI tool sent this browser to the allow page (screens/allow-tool.tsx). Read once: the address
// doesn't change while the page is open.
const allowing = allowRequest()

// GitHub sent this browser back after signing in there or adding Whyspace's GitHub App
// (screens/github-return.tsx). Signed out, they sign in first, then it finishes.
const returning = githubReturn()
// Granola sent this browser back after signing in there (screens/granola-return.tsx).
const granolaBack = granolaReturn()
// Google sent this browser back after allowing Whyspace to open Drive files (screens/drive-return.tsx).
const driveBack = driveReturn()

// Started in the desktop app, GitHub's answer or an account email's link goes back there instead,
// with nobody signing in here (screens/open-in-app.tsx). Read once, as the page opens.
const handingOver = returning
  ? githubAppLink(returning)
  : granolaBack
    ? granolaAppLink(granolaBack)
    : driveBack
      ? driveAppLink(driveBack)
      : (OPENED.handoff?.appLink ?? null)

// Every page has a link you can paste (lib/router.ts). Today is the page after signing in.
// Settings has a link too, but opens over the page instead (SettingsDialog, below).
function Screen(): React.JSX.Element {
  const [first, second, third] = useRoute()
  if (first === 'dev' && Components)
    return (
      <Suspense fallback={null}>
        <Components />
      </Suspense>
    )
  if (first === 'test' && Testing)
    return (
      <Suspense fallback={null}>
        <Testing />
      </Suspense>
    )
  if (first === 'calendar') return <CalendarPage />
  if (first === 'projects') return <Projects />
  if (first === 'duet') return <DuetPage view={second} />
  if (first === 'chats') return <ChatsPage id={second} item={third} />
  if (first === 'overlay') return <OverlayPage project={second} part={third} />
  if (first === 'p') return <ProjectPage />
  if (first === 'no-access') return <NoAccess />
  if (first === 'went-wrong') return <WentWrong />
  return <Today />
}

// The desktop app's second window, the overlay over other apps, loads this same page at #/overlay-window
// (src/main/overlay/, screens/overlay-window.tsx).
const overlayWindow = platform.isOverlayWindow

export default function App(): React.JSX.Element {
  // What nothing else caught is told to Whyspace (lib/errors.ts), in the overlay's window too.
  useEffect(() => watchErrors(), [])
  // A notification or the overlay opens a page in this window. What made it open (a teammate's new decision)
  // can be newer than what this window loaded, so it loads again first and the page finds it.
  // The desktop app finishes what came back from the browser (app/app-links.ts).
  useEffect(() => {
    if (overlayWindow) return
    return followAppLinks()
  }, [])
  useEffect(() => {
    if (overlayWindow) return
    return platform.overlay.onNavigate((path) => {
      if (!isLoaded()) return navigate(path)
      loadWorkspace()
        .catch(() => undefined)
        .finally(() => navigate(path))
    })
  }, [])
  // The opening cover (app/opening.tsx) is only for opening the workspace.
  useLayoutEffect(() => {
    if (configProblem || overlayWindow) dropCover()
  }, [])
  if (configProblem) return overlayWindow ? <></> : <NotSetUp problem={configProblem} />
  if (overlayWindow) return <OverlayWindow />
  return (
    <TooltipProvider>
      <TitleBar />
      {/* Anything that breaks outside a page (the nav, signing in) shows "Something went wrong", never a blank window. */}
      <ErrorBoundary fullWindow>
        <SessionGate />
      </ErrorBoundary>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  )
}

// The link in an invite email, as the page it opens (#/invite/<code>). It's the only link
// someone is sent that lets them in.
function sentLink(route: string[]): { code: string } | null {
  const [kind, code] = route
  return kind === 'invite' && code ? { code } : null
}

// What a link from an account email came to, said once. Signed out, it's a note on sign in.
// Signed in, it's a toast. A new password or a new email always signs in again with it (Keller,
// Dec 9): the link signs out of this browser, and sign in says why.
const GONE = 'That link doesn’t work anymore. It may be used or expired.'
const HALF = 'Almost done. Open the link we sent to your other email too.'
const PASSWORD_CHANGED = 'Password changed. Sign in with your new password.'
const EMAIL_CHANGED = 'Your email changed. Sign in with your new email.'
const EMAIL_GONE =
  'That link doesn’t work anymore. If your email already changed, sign in with the new one.'
const mail = OPENED.link
const emailChanged = mail?.kind === 'email' && mail.state === 'open'
const signInNote =
  mail?.kind === 'confirm' && mail.state === 'expired'
    ? 'That link doesn’t work anymore. If you already confirmed your email, sign in.'
    : emailChanged
      ? EMAIL_CHANGED
      : mail?.kind === 'email' && mail.state === 'expired'
        ? EMAIL_GONE
        : mail?.kind === 'email' && mail.state === 'half'
          ? HALF
          : undefined
let told = false
function tellAboutLink(): void {
  if (told || !mail) return
  told = true
  if (mail.kind === 'confirm' && mail.state === 'open') toast('Email confirmed')
  if (mail.kind === 'email' && mail.state === 'half') toast(HALF)
  if (mail.kind === 'email' && mail.state === 'expired') toast.error(EMAIL_GONE)
}

// The ways in, or the app, depending on whether someone is signed in.
function SessionGate(): React.JSX.Element {
  // undefined until the saved session has loaded, so sign-in never flashes.
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const route = useRoute()
  const link = sentLink(route)
  // "Your password changed" and "Your email changed" link here, to reset your password.
  const askedReset = route[0] === 'reset-password'
  // The way in that shows when no one is signed in. 'link' is the screen for the link in the
  // address, or signing in when there is none. A reset link that was used or has expired opens on
  // resetting your password, to send a new one. The email typed so far carries between them.
  const resetExpired = mail?.kind === 'recovery' && mail.state === 'expired'
  const [door, setDoor] = useState<'link' | 'sign-in' | 'sign-up' | 'reset'>(
    resetExpired || askedReset ? 'reset' : signInNote ? 'sign-in' : 'link'
  )
  // Another link in the address (pasted over this one) shows its own screen.
  const linkKey = link?.code ?? ''
  const [shownLink, setShownLink] = useState(linkKey)
  if (linkKey !== shownLink) {
    setShownLink(linkKey)
    if (linkKey) setDoor('link')
  }
  const [email, setEmail] = useState(mail?.email ?? '')
  const [linkExpired, setLinkExpired] = useState(resetExpired)
  const [note, setNote] = useState(signInNote)
  // The reset email's one-time key: Choose a new password shows, and saving spends it.
  const [reset, setReset] = useState(OPENED.reset)
  // A reset link from before the key (or one handed to the desktop app) signs in to choose a new
  // password. Supabase also says so with PASSWORD_RECOVERY, and it tells the app's other tabs too.
  const [choosing, setChoosing] = useState(mail?.kind === 'recovery' && mail.state === 'open')
  // A new password chosen in the browser for the desktop app: signing in happens there.
  const [changedForApp, setChangedForApp] = useState(false)
  // A confirmed new email signs out of this browser first, so nothing flashes before sign in.
  const [leaving, setLeaving] = useState(emailChanged)
  // Handing over to the desktop app, until they choose the web app instead.
  const [handing, setHanding] = useState(handingOver)

  useEffect(() => {
    if (!emailChanged) return
    signOut()
      .catch(() => undefined)
      .finally(() => setLeaving(false))
  }, [])

  // The desktop app finishes its email links in app/app-links.ts, and asks for signing in again.
  useEffect(
    () =>
      onAskToSignIn((ask) => {
        setEmail(ask.email ?? '')
        setNote(ask.note)
        setLinkExpired(false)
        setDoor('sign-in')
      }),
    []
  )

  // The new password is saved and this browser or app signed out: sign in again with it, or in the
  // desktop app when it asked for the link.
  const passwordSaved = (savedEmail?: string): void => {
    const forApp = !!reset?.fromDesktop
    setReset(null)
    setChoosing(false)
    if (savedEmail) setEmail(savedEmail)
    if (forApp) return setChangedForApp(true)
    setNote(PASSWORD_CHANGED)
    setDoor('sign-in')
  }
  // The key was used or has expired: send a new link.
  const resetSpent = (): void => {
    setReset(null)
    setChoosing(false)
    if (session) return void toast.error(GONE)
    setLinkExpired(true)
    setDoor('reset')
  }

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      noteForSite(next)
      // Signing out later lands on sign in, or on the link the address still holds.
      if (next) setDoor('link')
      if (event === 'PASSWORD_RECOVERY') setChoosing(true)
      // Saving the new password, here or in another tab, or signing out ends choosing one.
      if (event === 'USER_UPDATED' || !next) setChoosing(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const signedIn = !!session
  useEffect(() => {
    if (signedIn) tellAboutLink()
  }, [signedIn])

  const go = (to: typeof door) => (typed?: string) => {
    if (typed !== undefined) setEmail(typed)
    setLinkExpired(false)
    setNote(undefined)
    setDoor(to)
  }

  // Anything but the workspace, like signing in, takes the opening cover down (app/opening.tsx).
  const workspace =
    !!session &&
    !choosing &&
    !reset &&
    !changedForApp &&
    !leaving &&
    !allowing &&
    !returning &&
    !granolaBack &&
    !driveBack &&
    !askedReset &&
    !handing
  useLayoutEffect(() => {
    if (handing || (session !== undefined && !workspace)) dropCover()
  }, [session, workspace, handing])

  if (handing)
    return (
      <OpenInApp
        appLink={handing}
        github={!!returning}
        granola={!!granolaBack}
        drive={!!driveBack}
        onWeb={() => setHanding(null)}
      />
    )
  if (changedForApp)
    return (
      <PasswordChanged
        onWeb={() => {
          setChangedForApp(false)
          setNote(PASSWORD_CHANGED)
          setDoor('sign-in')
        }}
      />
    )
  if (reset || (session && choosing))
    return (
      <NewPassword
        email={session?.user.email}
        resetKey={reset?.tokenHash}
        onDone={passwordSaved}
        onExpired={resetSpent}
      />
    )
  if (session === undefined || leaving) return <div className="h-svh bg-sidebar" aria-busy="true" />
  // Someone adding Whyspace to an AI tool gets the allow page instead of the app. Signed out, they
  // sign in on it first (below).
  if (session && allowing)
    return (
      <AllowTool
        key={session.user.id}
        id={allowing.id}
        userId={session.user.id}
        email={session.user.email ?? ''}
        tool={allowing.tool}
      />
    )
  if (session && returning) return <GitHubReturn key={session.user.id} returned={returning} />
  if (session && granolaBack) return <GranolaReturn key={session.user.id} returned={granolaBack} />
  if (session && driveBack) return <DriveReturn key={session.user.id} returned={driveBack} />
  if (session && askedReset)
    return (
      <ResetPassword
        email={session.user.email ?? ''}
        signedIn
        onSignIn={() => navigate('/today')}
      />
    )
  if (session) return <Workspace key={session.user.id} />
  if (door === 'reset')
    return (
      <ResetPassword
        email={email}
        expired={linkExpired}
        onSignIn={(typed) => {
          // Leave the reset page's address, so signing in opens the app.
          if (askedReset) navigate('/today')
          go('sign-in')(typed)
        }}
      />
    )
  if (door === 'sign-up') return <SignUp email={email} onSignIn={go('sign-in')} />
  if (door === 'link' && link)
    return <Join key={link.code} code={link.code} onSignIn={go('sign-in')} onForgot={go('reset')} />
  // Signed out on the allow page, signing in happens there, under the tool's name.
  if (allowing) return <SignInToConnect tool={allowing.tool} email={email} onForgot={go('reset')} />
  return (
    <SignIn
      key={note ?? ''}
      email={email}
      note={note}
      onSignUp={go('sign-up')}
      onForgot={go('reset')}
    />
  )
}

// Opening: everything you can see, then the photos the first page shows, so they arrive with it.
const openWorkspace = (): Promise<void> => loadWorkspace().then(() => warmPictures())

// How long the app trusts what it loaded before coming back to the window reloads it.
const STALE_MS = 30_000

// Loads everything the signed-in person can see, then shows the app: a link they were sent
// first, then naming a workspace when they're in none, then the workspace they're in.
function Workspace(): React.JSX.Element {
  const [state, setState] = useState<'loading' | 'ready' | { error: string }>('loading')
  // Redraws when the workspace changes: one was created, joined, left or switched to.
  useDataVersion()
  const route = useRoute()
  const link = sentLink(route)

  const load = useCallback(() => {
    setState('loading')
    coverUp()
    openWorkspace().then(
      () => setState('ready'),
      (e) => setState({ error: errorText(e) })
    )
  }, [])

  // The first load starts as 'loading' already, so it only sets the result. The opening cover is up already when
  // Whyspace has just started (main.tsx), and goes up now after signing in.
  useLayoutEffect(() => {
    coverUp()
    return dropCover
  }, [])
  useEffect(() => {
    let live = true
    openWorkspace().then(
      () => live && setState('ready'),
      (e) => live && setState({ error: errorText(e) })
    )
    return () => {
      live = false
    }
  }, [])

  // What a workspace's owner or a teammate did about you meanwhile, said in a toast.
  useWorkspaceNews(state === 'ready')

  // Chats load beside the workspace, each time it loads or another of your workspaces shows: a
  // decision you decide or save can put a message in a chat. In between, what teammates say
  // arrives live. Your chats with your Duet change only when you write in them, so they load once.
  // Both hold every workspace you're in, and the screens show the chats of the one that's showing.
  // Both are dropped when someone else signs in, with what the overlay saved.
  // From here on, Whyspace checks each decision you save for clashes, in the background, writes the context docs
  // of the workspace that's showing again once the work in them changes (app/context-docs.ts), and reads changed
  // decisions against its docs (app/doc-checks.ts).
  // What you answer in the overlay's window (desktop app) loads here too.
  useEffect(() => {
    checkSavedDecisions()
    const unfollow = followContextDocs()
    const unread = overlayWindow ? () => undefined : followDocChecks()
    const stop = subscribeData(() => {
      void loadChats()
      void loadFaces(ME.id)
    })
    const deaf = listenToChats()
    // Your Bobbin reads your new Granola meetings while Whyspace is open (app/granola-model.ts).
    const unlook = overlayWindow ? () => undefined : startMeetingLooks()
    // Clash emails, kept off for now: asks whether one is due in your projects (app/clash-emails.ts).
    const unmail = overlayWindow ? () => undefined : startClashEmails()
    const unhear = hearChanges()
    void loadDuetChats()
    return () => {
      unfollow()
      unread()
      stop()
      deaf()
      unlook()
      unmail()
      unhear()
      resetChats()
      resetDuetChats()
      resetFaces()
      resetDrive()
      resetOverlay()
    }
  }, [])

  // Teammates change things too. Coming back to Whyspace after a while picks up their changes.
  useEffect(() => {
    let last = Date.now()
    const refresh = (): void => {
      if (document.visibilityState !== 'visible' || Date.now() - last < STALE_MS) return
      last = Date.now()
      loadWorkspace().catch(() => undefined)
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  // Opening: the page you're opening as a painted skeleton (app/opening.tsx). Once loaded, its wash lifts off while
  // the page settles in under it (Keller, Dec 2); when it can't load, it goes at once.
  useLayoutEffect(() => {
    if (state === 'ready') liftCover()
    else if (state !== 'loading') dropCover()
  }, [state])
  const lifting = useCover() === 'lifting'
  return (
    <>
      {state === 'loading' ? null : state !== 'ready' ? (
        <CouldNotLoad reason={state.error} onRetry={load} />
      ) : (
        <Ready link={link?.code} route={route} settling={lifting} />
      )}
    </>
  )
}

// The app once your workspace has loaded: a link they were sent first, then naming a workspace when they're in
// none, then the workspace they're in.
function Ready({
  link,
  route,
  settling
}: {
  link?: string
  route: string[]
  settling: boolean
}): React.JSX.Element {
  // Working in a project here makes it active for you for 2 hours (Keller, Dec 5).
  useWorkHere(route)
  // Drive files in the project read again when they changed in Drive (Keller, Dec 11, app/drive-model.ts).
  useDriveLooks(route)
  if (link) return <AcceptInvite key={link} code={link} />
  if (!WORKSPACE.id) return <CreateWorkspaceStep />
  // A link to a project in another of your workspaces opens that workspace.
  const elsewhere = route[0] === 'p' && route[1] ? workspaceOfProject(route[1]) : undefined
  if (elsewhere && elsewhere !== WORKSPACE.id) return <SwitchTo workspace={elsewhere} />
  // Everything inside starts over in another workspace, so nothing shows the last one's.
  return (
    <StoreProvider key={WORKSPACE.id}>
      <div className={cn('flex h-svh w-full overflow-hidden', settling && 'bloom-settle')}>
        <div className="min-w-0 flex-1">
          <ShellHost>
            <Screen />
          </ShellHost>
        </div>
      </div>
      <DecisionSheetHost />
      <ArtifactOverlayHost />
      <SettingsDialog />
      <GlobalDialogs />
      <DuetListener />
      <OnboardingListener />
      {DebugTab && (
        <Suspense fallback={null}>
          <DebugTab />
        </Suspense>
      )}
    </StoreProvider>
  )
}

function SwitchTo({ workspace }: { workspace: string }): React.JSX.Element {
  useEffect(() => switchWorkspace(workspace), [workspace])
  return <Opening />
}
