import { useCallback, useSyncExternalStore } from 'react'
import { Analytics, type BeforeSendEvent } from '@vercel/analytics/react'

// Vercel Web Analytics for the web app at app.whyspace.app (the whyspace-app project's Analytics
// tab on Vercel). main.tsx shows it only in the built web app: the desktop app has no Vercel
// server behind it, and `npm run dev:web` would load Vercel's debug script from another site,
// which the page's Content-Security-Policy blocks.
//
// Pages live in the hash (#/p/<project>/t/<thread>), which Vercel doesn't read, so this counts
// each page itself. It sends only the page's shape, like /p/[id]/t/[id]: ids, invite codes and
// the tokens Supabase puts in sign-in links never leave the app.

const WORD = /^[a-z][a-z-]{0,23}$/

function shapeOf(parts: string[]): string[] {
  return parts.map((part, i) => (WORD.test(part) && parts[i - 1] !== 'invite' ? part : '[id]'))
}

function getPage(): string {
  const path = location.pathname.split('/').filter(Boolean)
  const hash = location.hash.replace(/^#/, '')
  // A hash that isn't a page (Supabase's #access_token=… on a sign-in link) counts as no page.
  const page = hash.startsWith('/') ? hash.split('?')[0].split('/').filter(Boolean) : []
  return '/' + shapeOf([...path, ...page]).join('/')
}

function subscribe(cb: () => void): () => void {
  window.addEventListener('hashchange', cb)
  window.addEventListener('popstate', cb)
  return () => {
    window.removeEventListener('hashchange', cb)
    window.removeEventListener('popstate', cb)
  }
}

export function WebAnalytics(): React.JSX.Element {
  const page = useSyncExternalStore(subscribe, getPage)
  // Every event's address becomes the page's shape too, without the query or the hash.
  const beforeSend = useCallback(
    (event: BeforeSendEvent): BeforeSendEvent => ({ ...event, url: location.origin + getPage() }),
    []
  )
  return <Analytics route={page} path={page} beforeSend={beforeSend} />
}
