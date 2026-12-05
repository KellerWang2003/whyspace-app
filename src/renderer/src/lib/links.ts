import { platform } from './platform'

// What the address asked for when the app opened, besides the page itself (lib/router.ts reads
// the page). Only the web app opens from a link: every email Whyspace sends opens
// app.whyspace.app, so the desktop app reads nothing here.
//
// - A link from an account email (reset your password, confirm your email, confirm your new
//   email) goes through Supabase and comes back with the result after the #: tokens that sign
//   you in when it worked, or an error when it was used or has expired. Supabase's error doesn't
//   say which email the link was from, so the confirm links say it themselves, with ?link=.
// - ?w=<workspace>: the workspace an email is about, so the app opens in it.
// - ?app=desktop: the link was asked for from the desktop app, so this page hands it over to the
//   app (screens/open-in-app.tsx) instead of signing in here. The desktop app asks Supabase for
//   links that carry a one-time code only it can use (PKCE, lib/supabase.ts), and this page passes
//   the code on with a whyspace:// link (app/app-links.ts).

export type AccountLink = {
  kind: 'recovery' | 'confirm' | 'email'
  // open: it worked, and signed you in. expired: it was used or is too old. half: Supabase asks
  // both addresses to confirm a new email, and this was the first of the two links.
  state: 'open' | 'expired' | 'half'
}

// A link from an account email to hand over to the desktop app, as the whyspace:// link that does.
export type Handoff = { kind: AccountLink['kind']; appLink: string }

type Opened = { link: AccountLink | null; workspace: string | null; handoff: Handoff | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SAFE = /^[A-Za-z0-9._~-]{1,200}$/

// What a link the desktop app asked for came back with: a code when it worked, an error when it
// was used or has expired. Supabase puts its answer after the ? or the #, depending on the case.
function handoffFrom(query: URLSearchParams, hash: URLSearchParams): Handoff {
  const tag = query.get('link')
  const kind: AccountLink['kind'] =
    tag === 'confirm' ? 'confirm' : tag === 'email' ? 'email' : 'recovery'
  const code = query.get('code') ?? hash.get('code')
  const flowId = query.get('flow_id')
  const failed =
    query.get('error_code') ||
    query.get('error_description') ||
    hash.get('error_code') ||
    hash.get('error_description')
  const out = new URLSearchParams({ kind })
  if (code && SAFE.test(code) && !failed) {
    out.set('state', 'open')
    out.set('code', code)
    if (flowId && SAFE.test(flowId)) out.set('flow_id', flowId)
  } else if (kind === 'email' && hash.get('message')) {
    out.set('state', 'half')
  } else {
    out.set('state', 'expired')
  }
  return { kind, appLink: `whyspace://auth?${out}` }
}

function read(): Opened {
  if (platform.kind !== 'web') return { link: null, workspace: null, handoff: null }
  const query = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const tag = query.get('link')

  // Asked for from the desktop app: nothing signs in here. The code comes out of the address
  // before the Supabase client (lib/supabase.ts) reads it.
  if (query.get('app') === 'desktop') {
    const handoff = handoffFrom(query, hash)
    history.replaceState(history.state, '', '/')
    return { link: null, workspace: null, handoff }
  }
  const workspace = query.get('w')?.trim() ?? ''

  let link: AccountLink | null = null
  // An error or a note after the # isn't a page, so it comes out of the address.
  let spent = false
  if (hash.get('access_token')) {
    const type = hash.get('type')
    if (type === 'recovery') link = { kind: 'recovery', state: 'open' }
    else if (type === 'email_change' || tag === 'email') link = { kind: 'email', state: 'open' }
    else if (type === 'signup' || tag === 'confirm') link = { kind: 'confirm', state: 'open' }
  } else if (hash.get('error_code') || hash.get('error_description')) {
    link = {
      kind: tag === 'confirm' ? 'confirm' : tag === 'email' ? 'email' : 'recovery',
      state: 'expired'
    }
    spent = true
  } else if (tag === 'email' && hash.get('message')) {
    link = { kind: 'email', state: 'half' }
    spent = true
  }

  // Takes what was read out of the address, and leaves the tokens for the Supabase client
  // (lib/supabase.ts), which reads them next.
  if (spent || query.has('link') || query.has('w')) {
    for (const key of ['link', 'w']) query.delete(key)
    const rest = query.toString()
    history.replaceState(
      history.state,
      '',
      window.location.pathname + (rest ? `?${rest}` : '') + (spent ? '' : window.location.hash)
    )
  }

  return { link, workspace: UUID.test(workspace) ? workspace : null, handoff: null }
}

// Read once, as the app starts. `workspace` is used once and then emptied.
export const OPENED: Opened = read()
