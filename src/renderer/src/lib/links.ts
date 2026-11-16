import { platform } from './platform'

// What the address asked for when the app opened, besides the page itself (lib/router.ts reads
// the page). Only the web app opens from a link: every email Whyspace sends opens
// app.whyspace.app, so the desktop app reads nothing here.
//
// - A link from an account email (reset your password, confirm your email, confirm your new
//   email) goes through Supabase and comes back with the result after the #: tokens that sign
//   you in when it worked, or an error when it was used or has expired. Supabase's error doesn't
//   say which email the link was from, so the confirm links say it themselves, with ?link=.
// - ?join=<code>: the join link someone created their account from, picked up again once they
//   have confirmed their email.
// - ?w=<workspace>: the workspace an email is about, so the app opens in it.

export type AccountLink = {
  kind: 'recovery' | 'confirm' | 'email'
  // open: it worked, and signed you in. expired: it was used or is too old. half: Supabase asks
  // both addresses to confirm a new email, and this was the first of the two links.
  state: 'open' | 'expired' | 'half'
}

type Opened = { link: AccountLink | null; join: string | null; workspace: string | null }

const JOIN_CODE = /^[a-z0-9]{8,40}$/
const INVITE_CODE = /^[A-Z0-9]{4}(-[A-Z0-9]{4}){1,5}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function read(): Opened {
  if (platform.kind !== 'web') return { link: null, join: null, workspace: null }
  const query = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const tag = query.get('link')
  const join = query.get('join')?.trim().toLowerCase() ?? ''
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
  if (spent || query.has('link') || query.has('join') || query.has('w')) {
    for (const key of ['link', 'join', 'w']) query.delete(key)
    const rest = query.toString()
    history.replaceState(
      history.state,
      '',
      window.location.pathname + (rest ? `?${rest}` : '') + (spent ? '' : window.location.hash)
    )
  }

  return {
    link,
    join: JOIN_CODE.test(join) ? join : null,
    workspace: UUID.test(workspace) ? workspace : null
  }
}

// Read once, as the app starts. `join` and `workspace` are used once and then emptied.
export const OPENED: Opened = read()

// The page a pasted link or code opens: a join link (or just its code) asks to join, and the
// link from an invite email accepts the invite. Null when it's neither.
export function pathOfLink(pasted: string): string | null {
  const text = pasted.trim()
  const join = text.match(/\/join\/([a-z0-9]{8,40})(?![a-z0-9])/i)?.[1] ?? text
  if (JOIN_CODE.test(join.toLowerCase())) return `/join/${join.toLowerCase()}`
  const invite = text.match(/\/invite\/([a-z0-9-]{9,40})(?![a-z0-9-])/i)?.[1] ?? text
  if (INVITE_CODE.test(invite.toUpperCase())) return `/invite/${invite.toUpperCase()}`
  return null
}
