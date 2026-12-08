import type { Session } from '@supabase/supabase-js'
import { signOut } from './data'
import { supabase } from './supabase'

// whyspace.app shows Open Whyspace and your picture instead of Sign in once you're signed in to the
// web app (Keller, Dec 6). The site is another address, so it can't see this sign-in. The web app
// leaves it a note instead: a cookie every whyspace.app address can read, holding only your name,
// your email and a link to your picture, for the menu under your picture there (Keller, Dec 8). It
// opens nothing, and signing out deletes it. The desktop app isn't on whyspace.app, so it leaves no
// note.
const NAME = 'whyspace_signed_in'
const DAY = 86400
const KEEP_S = 30 * DAY
// The picture's link is made to last as long as the note. It's made again at most once a day.
const FRESH_MS = DAY * 1000

const onSite = (): boolean =>
  typeof location !== 'undefined' &&
  location.protocol === 'https:' &&
  (location.hostname === 'whyspace.app' || location.hostname.endsWith('.whyspace.app'))

// n is your first name, f your whole name, e your email (notes from before Dec 8 have only n).
type Note = { u: string; n: string; f?: string; e?: string; p?: string; at: number }

function read(): Note | null {
  const raw = document.cookie.split('; ').find((c) => c.startsWith(`${NAME}=`))
  if (!raw) return null
  try {
    return JSON.parse(decodeURIComponent(raw.slice(NAME.length + 1))) as Note
  } catch {
    return null
  }
}

function write(value: string, maxAge: number): void {
  document.cookie = `${NAME}=${value}; Domain=whyspace.app; Path=/; Max-Age=${maxAge}; Secure; SameSite=Lax`
}

async function leave(userId: string, email: string | undefined): Promise<void> {
  const kept = read()
  // A note from before the menu (no email in it) is made again at once.
  if (kept?.u === userId && kept.e === email && Date.now() - kept.at < FRESH_MS) return
  const { data } = await supabase
    .from('profiles')
    .select('name, avatar_path')
    .eq('user_id', userId)
    .limit(1)
  const me = data?.[0]
  if (!me) return
  const photo = me.avatar_path
    ? (await supabase.storage.from('avatars').createSignedUrl(me.avatar_path, KEEP_S)).data
        ?.signedUrl
    : undefined
  const note: Note = {
    u: userId,
    n: me.name.trim().split(/\s+/)[0] ?? '',
    f: me.name.trim().replace(/\s+/g, ' '),
    e: email,
    p: photo,
    at: Date.now()
  }
  write(encodeURIComponent(JSON.stringify(note)), KEEP_S)
}

// Called whenever the sign-in changes. Supabase calls back while it holds its lock, so the query
// waits until it's done.
export function noteForSite(session: Session | null): void {
  if (!onSite()) return
  if (!session) {
    if (read()) write('', 0)
    return
  }
  const userId = session.user.id
  const email = session.user.email
  setTimeout(() => void leave(userId, email).catch(() => {}), 0)
}

// Sign out on whyspace.app opens app.whyspace.app/sign-out (Keller, Dec 8): the site can't end the
// web app's sign-in itself. This signs out of this browser only, like Log out in the account menu,
// deletes the note and goes back to the site, which then shows Sign in again. It always goes back
// to the site's home page, never to an address someone put in the link.
const SITE = 'https://www.whyspace.app/'

export async function signOutForSite(): Promise<void> {
  await signOut().catch(() => {})
  if (onSite()) write('', 0)
  location.replace(SITE)
}
