// What an error report may say (lib/errors.ts). On their own here so `npm test` can check them.

const IDS = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const EMAILS = /[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi

// Ids and email addresses come out: an error's words sometimes carry the row it was about.
export function plain(text: string): string {
  return text.replace(IDS, ':id').replace(EMAILS, ':email')
}

// The page's link (#/ is where the app opens) without ids and without what's after a ? (an invite's or an account email's code). Anything
// that isn't a page's link says nothing: a sign-in coming back puts its tokens where the link goes.
export function routeOf(hash: string): string {
  if (!hash) return '#/'
  if (!hash.startsWith('#/')) return ''
  return plain(hash.split(/[?&=]/)[0]).slice(0, 200)
}

// What something thrown says about itself: an Error's name and message, a string as it is, and from anything
// else only its message and code, never the whole thing, which could hold what someone wrote.
export function wordsOf(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return { message: `${error.name}: ${error.message}`, stack: error.stack }
  }
  if (typeof error === 'string') return { message: error }
  if (error && typeof error === 'object') {
    const { message, code } = error as { message?: unknown; code?: unknown }
    const said = typeof message === 'string' ? message : 'Something that isn’t an error was thrown.'
    return { message: typeof code === 'string' ? `${code}: ${said}` : said }
  }
  return { message: `Thrown: ${typeof error}` }
}
