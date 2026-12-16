import { supabase } from './supabase'

// The demo account (Keller, Dec 16), for showing Whyspace to people. Every time it signs in, and every time the app
// opens with it signed in, it starts over: like someone with no workspace, Create your workspace shows, and
// onboarding starts from the beginning. The workspace it makes then works like any other until it starts over again,
// which deletes it, with everything made in it. The first workspace the account joined holds the demo story
// (Keller's workspace on live, set up by hand); it waits in the workspace menu until there's another workspace beside
// it, so the account never opens on it alone. Whatever a demo changed in the story goes back too, and the story moves
// up to now (`demo_starts_over` in the database, which only the demo account can call).
const DEMO_EMAILS = ['demo@whyspace.app']

/** Whether this email is the demo account's. */
export const isDemo = (email: string | null | undefined): boolean =>
  !!email && DEMO_EMAILS.includes(email.trim().toLowerCase())

let settling: Promise<void> = Promise.resolve()
let round = 0
let opened = false
let storyWorkspace: string | null = null
/** Waits while the demo account's sign-in is clearing what the last demo made (lib/workspace.ts loads after it). */
export const demoSettled = (): Promise<void> => settling
/** Goes up each time the demo starts over, so onboarding reads itself again (app/onboarding.ts). */
export const demoRound = (): number => round
/** The demo story's workspace, once the demo account has started over: no tips or walkthroughs show there (Keller,
 * Dec 16), since the demo goes through onboarding in the workspace it makes first (app/onboarding.ts). */
export const demoStory = (): string | null => storyWorkspace

/** Starts the demo over once the demo account has signed in (`signedIn` settles when signing in is over). */
export function startDemo(signedIn: Promise<void>): void {
  opened = true
  settling = signedIn
    .then(clearLastDemo)
    .catch((error) => console.error('starting the demo over failed', error))
}

/** Starts the demo over the first time this page loads the workspace, when the demo account is already signed in
 * (reopening the app or reloading the window). The overlay's windows leave it to the main window. */
export function startDemoOnOpen(): void {
  if (opened) return
  opened = true
  if (window.location.hash.startsWith('#/overlay-window')) return
  settling = supabase.auth
    .getSession()
    .then(({ data }) => (isDemo(data.session?.user.email) ? clearLastDemo() : undefined))
    .catch((error) => console.error('starting the demo over failed', error))
}

async function clearLastDemo(): Promise<void> {
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user || !isDemo(auth.user.email)) return
  const { data: me, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('user_id', auth.user.id)
    .single()
  if (error || !me) throw error ?? new Error('No profile for the demo account.')

  // Every workspace the account owns but the one it joined first goes, as the owner deletes one, without the
  // emails Settings' Delete workspace sends.
  const { data: joined, error: joinedError } = await supabase
    .from('workspace_members')
    .select('workspace_id, joined_at')
    .eq('profile_id', me.id)
    .is('left_at', null)
    .order('joined_at')
  if (joinedError) throw joinedError
  storyWorkspace = joined?.[0]?.workspace_id ?? null
  const later = (joined ?? []).slice(1).map((j) => j.workspace_id)
  if (later.length) {
    const { error: gone } = await supabase
      .from('workspaces')
      .delete()
      .in('id', later)
      .eq('owner_id', me.id)
    if (gone) throw gone
  }

  // The demo story as it was set, moved up to now.
  const { error: story } = await supabase.rpc('demo_starts_over')
  if (story) throw story

  // Onboarding from the beginning, and the next load opens on no workspace.
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('whyspace.onboarding') && key.endsWith(me.id)) localStorage.removeItem(key)
    }
    localStorage.removeItem('whyspace.workspace')
  } catch {
    // Storage blocked: onboarding stays as it was.
  }
  round += 1
}
