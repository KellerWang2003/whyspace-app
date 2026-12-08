import { plain, routeOf, wordsOf } from '@/lib/error-words'
import { platform } from '@/lib/platform'
import { supabase } from '@/lib/supabase'

// What went wrong on someone's screen, told to Whyspace's own database (report_error, Keller, Dec 8), so a
// broken screen is known about before anyone writes in. Only the built apps tell: never `npm run dev`. It says
// what broke, the page's link with every id taken out, and which app and browser; never what was on the page.
// The same error is told once, and at most five in one sitting. The database keeps its own limits too.

type Kind = 'screen' | 'window' | 'promise'

const MOST = 5
const told = new Set<string>()

export function reportError(kind: Kind, error: unknown, more?: string): void {
  if (!import.meta.env.PROD) return
  const { message, stack } = wordsOf(error)
  const said = plain(message).trim().slice(0, 500)
  if (!said || told.has(said) || told.size >= MOST) return
  told.add(said)
  const trace = [stack, more].filter(Boolean).join('\n')
  // Telling must never break anything itself: a failure here is dropped.
  void Promise.resolve(
    supabase.rpc('report_error', {
      p_kind: kind,
      p_message: said,
      p_stack: trace ? plain(trace).slice(0, 4000) : undefined,
      p_route: routeOf(window.location.hash),
      p_app: `${platform.kind} · ${navigator.userAgent}`.slice(0, 300)
    })
  ).catch(() => undefined)
}

// Listens for what nothing else caught, while the app is open. A picture or script that fails to load also
// fires `error`, with no error in it: those are left alone.
export function watchErrors(): () => void {
  const thrown = (event: ErrorEvent) => {
    if (event.error) reportError('window', event.error)
  }
  const dropped = (event: PromiseRejectionEvent) => reportError('promise', event.reason)
  window.addEventListener('error', thrown)
  window.addEventListener('unhandledrejection', dropped)
  return () => {
    window.removeEventListener('error', thrown)
    window.removeEventListener('unhandledrejection', dropped)
  }
}
