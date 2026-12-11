import { toast } from 'sonner'
import {
  errorText,
  finishDrive,
  finishGitHub,
  finishGranola,
  signOut,
  startGitHub
} from '@/lib/data'
import { describeGitHub, nextOf } from '@/lib/github-return'
import { describeGranola } from '@/lib/granola-return'
import { askToSignIn } from '@/lib/links'
import { platform } from '@/lib/platform'
import { navigate } from '@/lib/router'
import { supabase } from '@/lib/supabase'
import { WORKSPACE } from '@/lib/workspace'
import { GITHUB_FINISHED, forgetLinkAfterGitHub, reloadGitHub } from './github-model'
import { reloadGranola } from './granola-model'
import { describeDrive, noteDriveFinished, pickDone, reloadDrive } from './drive-model'

// The desktop app's end of a whyspace:// link (src/main/app-links.ts). Some things the desktop app
// starts can only finish in the browser, which comes back to the web app. The web app sees they
// started here and hands them back (screens/open-in-app.tsx):
//
// - whyspace://github?code&state…: what GitHub sent after signing in there (Settings › Connectors)
//   or adding Whyspace's GitHub App (Project settings › GitHub). It finishes here, as the person
//   signed in here, which the github Edge Function checks against who started it.
// - whyspace://granola?code&state: what Granola sent after signing in there (Settings › Connectors).
//   It finishes here the same way, as the person signed in here.
// - whyspace://drive?code&state: what Google sent after allowing Whyspace to open Drive files (Settings ›
//   Connectors), the same way. whyspace://drive-picked?code: Google's picker in the browser is done
//   (screens/drive-pick.tsx), so this app shows what it added (app/drive-model.ts).
// - whyspace://auth?kind&state&code&flow_id: a link from an account email asked for here (confirm
//   your email, reset your password, change your email). The code only signs in together with the
//   secret this app kept when it asked (PKCE, lib/supabase.ts).

// The page a GitHub sign-in or install started from, to come back to. Only this app knows it: the
// note GitHub carries just says the desktop app.
let githubStartedOn = '/settings/connectors'
export function rememberGitHubStart(path: string): void {
  githubStartedOn = path
}

// Off to GitHub: to sign in, or to add Whyspace's GitHub App to an account, which signs you in on
// the way. The web app goes in the same tab and comes back to app.whyspace.app/github; the desktop
// app opens the browser and waits, and the browser hands it back when it's done (app/app-links.ts).
// Says whether the desktop app is now waiting.
export async function goToGitHub(
  kind: 'connect' | 'install',
  back: string,
  targetId?: number | null
): Promise<boolean> {
  const url = await startGitHub({
    kind,
    workspaceId: WORKSPACE.id || null,
    back: platform.kind === 'web' ? back : 'desktop',
    targetId: targetId ?? null
  })
  if (platform.kind === 'web') {
    window.location.assign(url)
    return false
  }
  rememberGitHubStart(back)
  platform.openExternal(url)
  return true
}

// When GitHub last finished here, so Settings › Connectors doesn't say "GitHub connected" twice.
let githubFinishedAt = 0
export const githubJustFinished = (): boolean => Date.now() - githubFinishedAt < 15_000

const GONE = 'That link doesn’t work anymore. It may be used or expired.'

async function finishGitHubHere(q: URLSearchParams): Promise<void> {
  const code = q.get('code')
  const state = q.get('state')
  if (q.get('cancelled') || !code || !state) {
    forgetLinkAfterGitHub()
    toast('GitHub wasn’t connected')
    return
  }
  try {
    const finish = await finishGitHub({
      code,
      state,
      installationId: q.get('installation_id'),
      setupAction: q.get('setup_action')
    })
    githubFinishedAt = Date.now()
    await reloadGitHub()
    // Signed in: on to adding Whyspace to their own account, in the browser again.
    const next = nextOf(finish)
    if (next) {
      platform.openExternal(next)
      toast('Now add Whyspace to your account', { description: 'Finish in your browser.' })
      return
    }
    navigate(githubStartedOn)
    window.dispatchEvent(new Event(GITHUB_FINISHED))
    const { title, text, done } = describeGitHub(finish)
    if (done) toast(title)
    else toast(title, text ? { description: text } : undefined)
  } catch (e) {
    forgetLinkAfterGitHub()
    toast.error('GitHub wasn’t connected', { description: errorText(e) })
  }
}

// When Granola last finished here, so Settings › Connectors doesn't say "Granola connected" twice.
let granolaFinishedAt = 0
export const granolaJustFinished = (): boolean => Date.now() - granolaFinishedAt < 15_000

async function finishGranolaHere(q: URLSearchParams): Promise<void> {
  const code = q.get('code')
  const state = q.get('state')
  if (q.get('cancelled') || !code || !state) {
    toast('Granola wasn’t connected')
    return
  }
  try {
    const finish = await finishGranola({ code, state })
    granolaFinishedAt = Date.now()
    await reloadGranola()
    navigate('/settings/connectors')
    const { title, text, done } = describeGranola(finish.result)
    if (done) toast(title)
    else toast(title, text ? { description: text } : undefined)
  } catch (e) {
    toast.error('Granola wasn’t connected', { description: errorText(e) })
  }
}

async function finishDriveHere(q: URLSearchParams): Promise<void> {
  const code = q.get('code')
  const state = q.get('state')
  if (q.get('cancelled') || !code || !state) {
    toast('Google Drive wasn’t connected')
    return
  }
  try {
    const finish = await finishDrive({ code, state })
    noteDriveFinished()
    await reloadDrive()
    navigate('/settings/connectors')
    const { title, text, done } = describeDrive(finish.result)
    if (done) toast(title)
    else toast(title, text ? { description: text } : undefined)
  } catch (e) {
    toast.error('Google Drive wasn’t connected', { description: errorText(e) })
  }
}

async function finishEmailLink(q: URLSearchParams): Promise<void> {
  const kind = q.get('kind')
  const state = q.get('state')
  const code = q.get('code')
  if (state === 'half') {
    toast('Almost done. Open the link we sent to your other email too.')
    return
  }
  // A new email that's confirmed signs in again with it (Keller, Dec 9). Supabase changed it when
  // the link was opened, so the code isn't needed, and a link a mail scanner opened first still
  // changed it.
  if (kind === 'email') {
    if (state !== 'open' || !code) {
      toast.error(
        'That link doesn’t work anymore. If your email already changed, sign in with the new one.'
      )
      return
    }
    await signOut().catch(() => undefined)
    askToSignIn({ note: 'Your email changed. Sign in with your new email.' })
    return
  }
  if (state !== 'open' || !code) {
    toast.error(
      kind === 'confirm'
        ? 'That link doesn’t work anymore. If you already confirmed your email, sign in.'
        : GONE
    )
    return
  }
  const { error } = await supabase.auth.exchangeCodeForSession(code, {
    flowId: q.get('flow_id') ?? undefined
  })
  // Supabase only sends the code once the email checked out, so a confirmed email stays confirmed
  // even when the code can't sign in here (it was asked for from another computer, or came too late).
  if (error) {
    if (kind === 'confirm') toast('Email confirmed. Sign in to continue.')
    else toast.error(GONE)
    return
  }
  // A reset link from before the reset email's key (lib/links.ts) signs in to choose a new
  // password: Supabase says PASSWORD_RECOVERY and App.tsx shows the page for it. Today's reset
  // links finish in the browser, and never come here.
  if (kind === 'confirm') toast('Email confirmed')
}

// Each code works once, so the same link coming twice (macOS can send it again) is followed once.
const followed = new Set<string>()

function follow(url: string): void {
  if (followed.has(url)) return
  followed.add(url)
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return
  }
  if (parsed.protocol !== 'whyspace:') return
  // whyspace://github?… reads as host github; some systems pass whyspace:github.
  const what = parsed.host || parsed.pathname.replace(/^\/+/, '')
  if (what === 'github') void finishGitHubHere(parsed.searchParams)
  else if (what === 'granola') void finishGranolaHere(parsed.searchParams)
  else if (what === 'drive') void finishDriveHere(parsed.searchParams)
  else if (what === 'drive-picked') {
    const code = parsed.searchParams.get('code')
    if (code) void pickDone(code, parsed.searchParams.has('cancelled'))
  } else if (what === 'auth') void finishEmailLink(parsed.searchParams)
}

// Starts listening. Gives back the way to stop. The web app gets no links, so it does nothing.
export function followAppLinks(): () => void {
  return platform.onAppLink(follow)
}
