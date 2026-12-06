import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

// whyspace.app shows Open Whyspace and your picture instead of Sign in once you're signed in to the
// web app (Keller, Dec 6). The site is another address, so it can't see this sign-in. The web app
// leaves it a note instead: a cookie every whyspace.app address can read, holding only your first
// name and a link to your picture. It opens nothing, and signing out deletes it. The desktop app
// isn't on whyspace.app, so it leaves no note.
const NAME = 'whyspace_signed_in'
const DAY = 86400
const KEEP_S = 30 * DAY
// The picture's link is made to last as long as the note. It's made again at most once a day.
const FRESH_MS = DAY * 1000

const onSite = (): boolean =>
  typeof location !== 'undefined' &&
  location.protocol === 'https:' &&
  (location.hostname === 'whyspace.app' || location.hostname.endsWith('.whyspace.app'))

type Note = { u: string; n: string; p?: string; at: number }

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

async function leave(userId: string): Promise<void> {
  const kept = read()
  if (kept?.u === userId && Date.now() - kept.at < FRESH_MS) return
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
  setTimeout(() => void leave(userId).catch(() => {}), 0)
}
